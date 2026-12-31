import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:http2";
import { Readable } from "node:stream";
import { fastStartVideos, servedVideos, videos } from "./videos.mjs";
import { firstBlockSize } from "./video-assets.mjs";
import { publicRoutes, adminRoutes, missingRoute } from "./routes.mjs";

const site = new URL(process.argv[2]);
const local = process.argv.includes("--emulator") && /^https?:\/\/(localhost|127\.0\.0\.1):\d+\/$/.test(site.href);
assert(local || /^https:\/\/[a-z0-9.-]+\.pages\.dev\/$/.test(site.href), "Expected an HTTPS Pages origin");
const staging = !process.argv.includes("--production");
const previewHost = !local && site.hostname.split(".").length > 3;
const hash = data => createHash("sha256").update(data).digest("hex");
const problems = new Set();

async function request(path, { method = "GET", headers } = {}) {
  const response = await fetch(new URL(path, site), {
    method, headers: { "Accept-Encoding": "identity", ...headers },
    signal: AbortSignal.timeout(60000), redirect: "error",
  });
  assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin", path);
  if (response.headers.get("x-frame-options") !== "SAMEORIGIN") problems.add("Missing SAMEORIGIN");
  if (response.headers.get("permissions-policy") !== "camera=(), microphone=(), geolocation=()")
    problems.add("Missing or incorrect Permissions-Policy");
  const robots = response.headers.get("x-robots-tag") ?? "";
  if (staging || path.startsWith("/admin")) {
    if (previewHost) {
      // Pages can add its own noindex directive on hashed deployment URLs.
      const directives = robots.split(",").map(value => value.trim());
      assert(directives.includes("noindex") && directives.includes("nofollow"), path);
    } else {
      assert.equal(robots, "noindex, nofollow", path);
    }
  } else {
    assert.doesNotMatch(robots, /noindex/i, path);
  }
  return response;
}

const localIndex = readFileSync("dist/index.html", "utf8");
const entry = localIndex.match(/\/assets\/index-[\w-]+\.js/)[0];
for (const path of [...publicRoutes, ...adminRoutes, missingRoute]) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("content-type"), /^text\/html/, path);
  assert((await response.text()).includes(entry), "Unexpected release at " + path);
  assert.equal(response.headers.get("cache-control"), path.startsWith("/admin")
    ? "no-store" : "public, max-age=0, must-revalidate", path);
}
for (const path of ["/", "/admin/login"]) {
  const response = await request(path, { method: "HEAD" });
  assert.equal(response.status, 200, path);
  assert.equal(await response.text(), "", path);
}
console.log("Pages document routing and entry revision passed");

for (const asset of ["/og-image.jpg", "/fonts/montage.ttf", "/videos/hero-background-poster.jpg", "/videos/portfolio-hero-poster.jpg", entry]) {
  const response = await request(asset);
  assert.equal(response.status, 200);
  assert.doesNotMatch(response.headers.get("content-type") ?? "", /html/i);
  if (asset === entry) assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
  if (asset.startsWith("/fonts/")) assert.equal(response.headers.get("cache-control"), "public, max-age=86400, must-revalidate");
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(readFileSync("dist" + asset)), asset);
}

const videoCache = "public, max-age=3600, must-revalidate";

async function verifyRange(send, path, original, [range, start, end, validator]) {
  const options = validator ? { Range: range, "If-Range": validator } : { Range: range };
  const partial = await send(path, { headers: options });
  assert.equal(partial.status, 206, path + " " + range);
  assert.equal(partial.headers.get("content-type"), "video/mp4", range);
  assert.equal(partial.headers.get("accept-ranges"), "bytes", range);
  assert.equal(partial.headers.get("content-range"), `bytes ${start}-${end}/${original.length}`, range);
  assert.equal(Number(partial.headers.get("content-length")), end - start + 1, range);
  assert.equal(partial.headers.get("cache-control"), videoCache, range);
  assert(Buffer.from(await partial.arrayBuffer()).equals(original.subarray(start, end + 1)), path + " " + range);
}

// Browser ranges can reset independently on a single HTTP/2 connection. Require complete bodies.
const session = site.protocol === "https:" ? connect(site.origin) : null;
session?.on("error", error => console.error("HTTP/2 media connection:", error.code ?? error.name));
const requestRange = !session ? request : (path, { headers }) => new Promise((resolve, reject) => {
  const stream = session.request({
    ":path": path, ":method": "GET", range: headers.Range, "accept-encoding": "identity",
  });
  stream.setTimeout(60000, () => stream.destroy(new Error("HTTP/2 range timed out")));
  stream.on("error", reject);
  stream.once("response", values => {
    if (values[":status"] !== 206) {
      stream.resume();
      reject(new Error(path + " HTTP/2 range returned " + values[":status"]));
      return;
    }
    const headers = Object.entries(values).filter(([name]) => !name.startsWith(":"));
    resolve(new Response(Readable.toWeb(stream), { status: values[":status"], headers }));
  });
  stream.end();
});

try {
  for (const [path, { sha256, size }] of Object.entries(servedVideos)) {
    const original = readFileSync("public" + path);
    assert.equal(original.length, size, path);
    if (Object.hasOwn(fastStartVideos, path)) {
      await verifyRange(requestRange, path, original, ["bytes=0-", 0, size - 1]);
    } else {
      const full = await request(path);
      assert.equal(full.status, 200, path);
      assert.equal(full.headers.get("cache-control"), videoCache, path);
      assert.equal(full.headers.get("content-type"), "video/mp4", path);
      assert.equal(Number(full.headers.get("content-length")), size, path);
      assert.equal(hash(Buffer.from(await full.arrayBuffer())), sha256, path);
    }
    console.log(path, "full MP4 content and SHA-256 passed");

    const head = await request(path, { method: "HEAD", headers: { Range: "bytes=0-1" } });
    assert.equal(head.status, 200, path);
    assert.equal(head.headers.get("accept-ranges"), "bytes", path);
    assert.equal(head.headers.get("content-range"), null, path);
    // The transport can omit Content-Length for HEAD. A supplied length must match GET.
    if (head.headers.has("content-length")) assert.equal(Number(head.headers.get("content-length")), size, path);
    assert.equal((await head.arrayBuffer()).byteLength, 0, path);
    const etag = head.headers.get("etag");
    assert(etag?.startsWith('"'), path + " missing a strong video ETag");
    for (const [range, start, end, validator] of [
      ["bytes=0-1023", 0, 1023],
      ["bytes=0-1023", 0, 1023], // Repeat to catch a bad cache key or cached response.
      ["bytes=131071-132094", 131071, 132094, etag],
      [`bytes=${firstBlockSize - 512}-${firstBlockSize + 511}`, firstBlockSize - 512, firstBlockSize + 511],
      [`bytes=${size - 256}-`, size - 256, size - 1],
      ["bytes=-512", size - 512, size - 1],
      [`bytes=${size - 2}-${size + 100}`, size - 2, size - 1],
    ]) {
      await verifyRange(request, path, original, [range, start, end, validator]);
    }

    if (Object.hasOwn(videos, path)) {
      const tail = path.includes("hero-background")
        ? ["bytes=17268736-17304713", 17268736, 17304713]
        : ["bytes=18415616-", 18415616, 18435137];
      const opening = await requestRange(path, { headers: { Range: "bytes=0-" } });
      assert.equal(opening.status, 206, path);
      const reader = opening.body.getReader();
      const { value } = await reader.read();
      assert(value?.byteLength > 0 && Buffer.from(value).equals(original.subarray(0, value.byteLength)), path);
      await Promise.all([
        reader.cancel(),
        verifyRange(requestRange, path, original, tail),
        verifyRange(requestRange, path, original, tail),
        verifyRange(requestRange, path, original, ["bytes=0-262143", 0, 262143]),
      ]);
      await verifyRange(requestRange, path, original, tail);
    }

    for (const range of [`bytes=${size}-`, "bytes=10-5", "bytes=-0", "bytes=wrong"]) {
      const invalid = await request(path, { headers: { Range: range } });
      assert.equal(invalid.status, 416, range);
      assert.equal(invalid.headers.get("content-range"), "bytes */" + size, range);
      assert.equal((await invalid.arrayBuffer()).byteLength, 0, range);
    }
    for (const headers of [
      { Range: "bytes=0-1", "If-Range": '"stale"' },
      { Range: "bytes=0-1", "If-Range": "W/" + etag },
      { Range: "bytes=0-1,3-4" },
      { Range: "items=0-1" },
    ]) {
      const ignored = await request(path, { headers });
      assert.equal(ignored.status, 200, path);
      assert.equal(Number(ignored.headers.get("content-length")), size, path);
      assert.equal(ignored.headers.get("content-range"), null, path);
      await ignored.body?.cancel();
    }
    const cached = await request(path, { headers: { Range: "bytes=0-1", "If-None-Match": "W/" + etag } });
    assert.equal(cached.status, 304, path + " conditional GET takes precedence over Range");
    const ifMatch = await request(path, { headers: { Range: "bytes=0-1", "If-Match": "W/" + etag } });
    assert.equal(ifMatch.status, 412, path + " If-Match requires a strong ETag");
    console.log(path, "HEAD, ranges, invalid ranges and conditional requests passed");
  }
} finally {
  session?.destroy();
}
assert.equal(problems.size, 0, [...problems].join(", "));
console.log("Pages security and video delivery passed");
