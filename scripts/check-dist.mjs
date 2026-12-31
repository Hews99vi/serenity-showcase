import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { extname, basename } from "node:path";
import { publicEnv } from "./public-env.mjs";
import { servedVideos } from "./videos.mjs";
import { blockPath, blockSize, checkVideoBlocks, firstBlockSize } from "./video-assets.mjs";

const { url, key } = publicEnv();
const prepare = process.argv.includes("--prepare");
const apache = process.env.KEEP_APACHE_CONFIG === "1" && !process.env.CF_PAGES;
assert(lstatSync("dist").isDirectory(), "Expected a real dist directory");

const productionHeaders = readFileSync("public/_headers", "utf8").replaceAll("\r\n", "\n");
const rules = productionHeaders.trimEnd().split("\n\n");
const globalRule = rules.findIndex(rule => rule.startsWith("/*\n"));
const adminRule = rules.findIndex(rule => rule.startsWith("/admin*\n"));
const noIndex = "  X-Robots-Tag: noindex, nofollow";
assert.equal(rules.filter(rule => rule.startsWith("/*\n")).length, 1, "Expected one global Pages header rule");
assert(adminRule >= 0 && rules[adminRule].split("\n").includes(noIndex), "Missing admin noindex rule");
const stagingHeaders = rules.map((rule, index) => {
  if (index === globalRule) return rule + "\n" + noIndex;
  if (index === adminRule) return rule.split("\n").filter(line => line !== noIndex).join("\n");
  return rule;
}).join("\n\n") + "\n";

const staging = prepare || process.env.PAGES_STAGING !== undefined
  ? process.env.PAGES_STAGING === "1"
  : readFileSync("dist/_headers", "utf8") === stagingHeaders;
const expectedHeaders = staging ? stagingHeaders : productionHeaders;
const workerHeaders = Object.fromEntries([
  ...rules[globalRule].split("\n").slice(1),
  ...rules.find(rule => rule.startsWith("/videos/*\n")).split("\n").slice(1),
  ...(staging ? [noIndex] : []),
].map(line => {
  const separator = line.indexOf(":");
  return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
}));
const pagesFiles = {
  "_worker.js": [
    readFileSync(new URL("./pages-video.mjs", import.meta.url), "utf8"),
    `const blockPath = ${blockPath.toString()};`,
    `export default videoWorker(${JSON.stringify({ videos: servedVideos, headers: workerHeaders, firstBlockSize, blockSize })});`,
    "",
  ].join("\n"),
  "_routes.json": JSON.stringify({ version: 1, include: Object.keys(servedVideos), exclude: [] }, null, 2) + "\n",
};

if (prepare) {
  if (!apache) rmSync("dist/.htaccess", { force: true });
  rmSync("dist/FAVICON-SETUP.md", { force: true });
  writeFileSync("dist/_headers", expectedHeaders);
  if (!apache) {
    for (const [name, content] of Object.entries(pagesFiles)) writeFileSync("dist/" + name, content);
  }
}

const approved = new Set([".html", ".js", ".css", ".ttf", ".ico", ".jpg", ".png", ".svg", ".mp4", ".txt", ".webmanifest"]);
const stubs = new Set(["_headers", "index.html", "robots.txt", "site.webmanifest", "og-image.jpg", "favicon.ico"]);
assert.equal(readFileSync("dist/_headers", "utf8"), expectedHeaders, "Unexpected Pages headers or staging policy in dist");
const blocks = new Set(apache ? [] : checkVideoBlocks(prepare));
if (!apache) for (const name of Object.keys(pagesFiles)) stubs.add(name);
const privileged = /sb_secret_|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{25,}|AKIA[A-Z0-9]{16}|(?:postgres(?:ql)?|ftp):\/\/[^\s/]+:[^\s/]+@/;
const found = new Set();
let fileCount = 0;
let largest = 0;
for (const name of readdirSync("dist", { recursive: true })) {
  const file = "dist/" + name;
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) continue; // macOS can unlink metadata together with the associated file.
  assert(!stat.isSymbolicLink(), "Unexpected symlink in dist");
  if (prepare && !stat.isDirectory() && (basename(name) === ".DS_Store" ||
      (basename(name).startsWith("._") && readFileSync(file).readUInt32BE(0) === 0x00051607))) {
    rmSync(file);
    continue;
  }
  if (apache && name === ".htaccess") continue;
  assert(!/(^|\/)(\.|node_modules\/|src\/|tests?\/|scripts?\/|\.env)/i.test(name), "Unexpected hidden or development path in dist");
  if (stat.isDirectory()) continue;
  const isBlock = blocks.has(name);
  assert(stat.isFile() && (isBlock || stubs.has(name) || /^(assets|fonts|videos)\//.test(name) ||
    /^(?:favicon|apple-touch-icon|web-app-manifest|placeholder)[\w.-]*$/.test(name)), "Unexpected dist path");
  assert(isBlock || name === "_headers" || name === "_routes.json" || approved.has(extname(name)), "Unexpected file type in dist");
  assert(stat.size > 0 && stat.size <= 25 * 1024 * 1024, "Invalid asset size");
  largest = Math.max(largest, stat.size);
  fileCount++;
  stubs.delete(name);
  const data = readFileSync(file);
  const body = data.toString("latin1");
  assert(!privileged.test(body), "Possible private credential in dist");
  for (const [token, payload] of body.matchAll(/eyJ[\w-]+\.([\w-]+)\.[\w-]+/g)) {
    const claims = Buffer.from(payload, "base64url").toString();
    if (claims.includes('"role"')) assert(token === key, "Unapproved token in dist");
  }
  if (name.startsWith("assets/")) {
    assert(/-[\w-]{8}\.[a-z0-9]+$/.test(name), "Immutable assets must have Vite hashes");
  }
  if (name.endsWith(".js")) {
    for (const value of [url, key]) if (body.includes(value)) found.add(value);
  }
}
assert.equal(stubs.size, 0, "Required Pages files missing");
assert.equal(found.size, 2, "Both public settings must be bundled");
assert(fileCount <= 20000, "Free plan file count exceeded");
assert(!lstatSync("dist/404.html", { throwIfNoEntry: false }), "Root 404.html disables Pages SPA fallback");
if (!apache) {
  for (const [name, content] of Object.entries(pagesFiles)) {
    assert.equal(readFileSync("dist/" + name, "utf8"), content, "Unexpected Pages " + name);
  }
}
console.log(fileCount, "files verified, largest bytes:", largest);
for (const [path, { sha256, size }] of Object.entries(servedVideos)) {
  for (const directory of ["public", "dist"]) {
    const data = readFileSync(directory + path);
    const digest = createHash("sha256").update(data).digest("hex");
    assert.equal(data.length, size, "Video size changed: " + directory + path);
    assert.equal(digest, sha256, "Video changed: " + directory + path);
    console.log(directory + path, data.length, digest);
  }
}
