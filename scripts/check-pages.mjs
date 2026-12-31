import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { videos } from "./videos.mjs";
import { publicRoutes, adminRoutes, missingRoute } from "./routes.mjs";

const site = new URL(process.argv[2]);
const local = process.argv.includes("--emulator") && /^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/.test(site.href);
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

for (const asset of ["/og-image.jpg", "/fonts/montage.ttf", entry]) {
  const response = await request(asset);
  assert.equal(response.status, 200);
  assert.doesNotMatch(response.headers.get("content-type") ?? "", /html/i);
  if (asset === entry) assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
  if (asset.startsWith("/fonts/")) assert.equal(response.headers.get("cache-control"), "public, max-age=86400, must-revalidate");
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(readFileSync("dist" + asset)), asset);
}

for (const [path, { sha256, size }] of Object.entries(videos)) {
  const original = readFileSync("public" + path);
  assert.equal(original.length, size, path);
  const cache = "public, max-age=3600, must-revalidate";
  const full = await request(path);
  assert.equal(full.status, 200, path);
  assert.equal(full.headers.get("cache-control"), cache, path);
  assert.equal(full.headers.get("content-type"), "video/mp4", path);
  assert.equal(Number(full.headers.get("content-length")), size, path);
  assert.equal(hash(Buffer.from(await full.arrayBuffer())), sha256, path);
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
    [`bytes=${size - 256}-`, size - 256, size - 1],
    ["bytes=-512", size - 512, size - 1],
    [`bytes=${size - 2}-${size + 100}`, size - 2, size - 1],
  ]) {
    const headers = validator ? { Range: range, "If-Range": validator } : { Range: range };
    const partial = await request(path, { headers });
    assert.equal(partial.status, 206, path + " " + range);
    assert.equal(partial.headers.get("content-type"), "video/mp4", range);
    assert.equal(partial.headers.get("accept-ranges"), "bytes", range);
    assert.equal(partial.headers.get("content-range"), `bytes ${start}-${end}/${size}`, range);
    assert.equal(Number(partial.headers.get("content-length")), end - start + 1, range);
    assert.equal(partial.headers.get("cache-control"), cache, range);
    assert(Buffer.from(await partial.arrayBuffer()).equals(original.subarray(start, end + 1)), path + " " + range);
  }

  for (const range of [`bytes=${size}-`, "bytes=10-5", "bytes=-0", "bytes=wrong"]) {
    const invalid = await request(path, { headers: { Range: range } });
    assert.equal(invalid.status, 416, range);
    assert.equal(invalid.headers.get("content-range"), "bytes */" + size, range);
    assert.equal((await invalid.arrayBuffer()).byteLength, 0, range);
  }
  for (const headers of [
    { Range: "bytes=0-1", "If-Range": '"stale"' },
    { Range: "bytes=0-1,3-4" },
    { Range: "items=0-1" },
  ]) {
    const ignored = await request(path, { headers });
    assert.equal(ignored.status, 200, path);
    assert.equal(Number(ignored.headers.get("content-length")), size, path);
    assert.equal(ignored.headers.get("content-range"), null, path);
    await ignored.body?.cancel();
  }
  const cached = await request(path, { headers: { Range: "bytes=0-1", "If-None-Match": etag } });
  assert.equal(cached.status, 304, path + " conditional GET takes precedence over Range");
  console.log(path, "HEAD, ranges, invalid ranges and conditional requests passed");
}
assert.equal(problems.size, 0, [...problems].join(", "));
console.log("Pages security and video delivery passed");
