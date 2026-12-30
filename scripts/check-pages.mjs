import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { videos } from "./videos.mjs";
import { publicRoutes, adminRoutes, missingRoute } from "./routes.mjs";

const site = new URL(process.argv[2]);
const local = process.argv.includes("--emulator") && /^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/.test(site.href);
assert(local || /^https:\/\/[a-z0-9.-]+\.pages\.dev\/$/.test(site.href), "Expected an HTTPS Pages origin");
const staging = !process.argv.includes("--production");
const hash = data => createHash("sha256").update(data).digest("hex");
const problems = new Set();

async function request(path, headers = {}) {
  const response = await fetch(new URL(path, site), {
    headers, signal: AbortSignal.timeout(60000), redirect: "error",
  });
  assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin", path);
  if (response.headers.get("x-frame-options") !== "SAMEORIGIN") problems.add("Missing SAMEORIGIN");
  for (const feature of ["camera", "microphone", "geolocation"]) {
    if (!response.headers.get("permissions-policy")?.includes(feature + "=()")) problems.add("Missing permissions policy for " + feature);
  }
  if (staging || path.startsWith("/admin")) {
    assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/i, path);
  } else {
    assert.doesNotMatch(response.headers.get("x-robots-tag") ?? "", /noindex/i, path);
  }
  return response;
}

const localIndex = readFileSync("dist/index.html", "utf8");
for (const path of [...publicRoutes, ...adminRoutes, missingRoute]) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("content-type"), /^text\/html/, path);
  assert((await response.text()).includes(localIndex.match(/\/assets\/index-[\w-]+\.js/)[0]), "Unexpected release at " + path);
  if (path.startsWith("/admin")) assert.match(response.headers.get("cache-control") ?? "", /no-store/);
}
console.log("Pages document routing and entry revision passed");

for (const asset of ["/og-image.jpg", "/fonts/montage.ttf", localIndex.match(/\/assets\/index-[\w-]+\.js/)[0]]) {
  const response = await request(asset);
  assert.equal(response.status, 200);
  assert.doesNotMatch(response.headers.get("content-type") ?? "", /html/i);
  if (asset.startsWith("/assets/")) assert.match(response.headers.get("cache-control") ?? "", /immutable/);
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(readFileSync("dist" + asset)), asset);
}

for (const [path, digest] of Object.entries(videos)) {
  const size = readFileSync("public" + path).length;
  const full = await request(path);
  assert.equal(full.status, 200);
  assert.match(full.headers.get("cache-control") ?? "", /must-revalidate/);
  assert.match(full.headers.get("content-type"), /^video\/mp4/);
  if (Number(full.headers.get("content-length")) !== size) problems.add(path + " missing or invalid length");
  assert.equal(hash(Buffer.from(await full.arrayBuffer())), digest);
  console.log(path, "full MP4 content and SHA-256 passed");
  const partial = await request(path, { Range: "bytes=0-1023" });
  if (partial.status !== 206) {
    problems.add(path + " byte range returned HTTP " + partial.status);
    await partial.body?.cancel();
    continue;
  }
  assert.match(partial.headers.get("content-type"), /^video\/mp4/);
  assert.equal(partial.headers.get("content-range"), "bytes 0-1023/" + size);
  assert(Buffer.from(await partial.arrayBuffer()).equals(readFileSync("public" + path).subarray(0, 1024)));
  console.log(path, "MP4, SHA-256, length and range verified");
}
assert.equal(problems.size, 0, [...problems].join(", "));
console.log("Pages security and video delivery passed");
