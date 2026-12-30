import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { publicEnv } from "./public-env.mjs";
import { videos } from "./videos.mjs";

const { url, key } = publicEnv();
const headers = { apikey: key };
if (!key.startsWith("sb_publishable_")) headers.Authorization = "Bearer " + key;

async function read(table, columns, filter) {
  const endpoint = new URL("/rest/v1/" + table, url);
  endpoint.search = new URLSearchParams({ select: columns, ...filter });
  const response = await fetch(endpoint, { headers, redirect: "error", signal: AbortSignal.timeout(15000) });
  assert(response.ok, table + " read failed, HTTP " + response.status);
  const rows = await response.json();
  assert(Array.isArray(rows), "Expected rows from " + table);
  console.log(table, rows.length);
  return rows;
}

const [sections, categories, films, testimonials, settings, meta, admins] = await Promise.all([
  read("site_sections", "section_key,content", { is_enabled: "eq.true" }),
  read("portfolio_categories", "image_url", { is_active: "eq.true" }),
  read("portfolio_items", "youtube_id", { is_published: "eq.true" }),
  read("testimonials", "youtube_id", { is_published: "eq.true" }),
  read("site_settings", "default_og_image_url"),
  read("page_meta", "og_image_url"),
  read("admin_users", "is_active", { limit: "1" }),
]);
assert.equal(admins.length, 0, "Public access to admin records detected");
assert(categories.length && films.length && testimonials.length, "Expected existing public CMS collections");
assert([...films, ...testimonials].every(row => /^[\w-]{11}$/.test(row.youtube_id)), "Review YouTube IDs");

const content = new Map(sections.map(row => [row.section_key, row.content]));
for (const [section, field, path] of [
  ["home.hero", "backgroundVideoPath", "/videos/hero-background.mp4"],
  ["portfolio.hero", "heroVideoPath", "/videos/portfolio-hero.mp4"],
]) {
  const source = content.get(section)?.[field] ?? path;
  assert(source === path && Object.hasOwn(videos, path), "Review CMS background override for " + section);
}
const sources = new Set();
function inspect(value, field) {
  if (value && typeof value === "object") {
    for (const [name, nested] of Object.entries(value)) inspect(nested, name);
  } else if (typeof value === "string" && /image|logo|poster|thumb|video|photo|background/i.test(field) && /^(\/|https?:)/.test(value)) {
    const asset = new URL(value, "https://local.invalid");
    const firstParty = ["local.invalid", "serenityweddingfilms.com", "www.serenityweddingfilms.com"].includes(asset.hostname);
    if (firstParty) {
      assert(existsSync("dist" + asset.pathname), "Site-hosted CMS asset missing from dist");
    }
    sources.add(firstParty ? "bundled" : asset.hostname);
  }
}
inspect([sections, categories, settings, meta]);
console.log("Public CMS media sources:", [...sources].sort().join(", "));
