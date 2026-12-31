import assert from "node:assert/strict";
import { chromium, devices } from "playwright-core";
import { preview } from "vite";
import { publicRoutes, adminRoutes, missingRoute } from "./routes.mjs";
import { publicEnv } from "./public-env.mjs";

const url = new URL(publicEnv().url).origin;
const remote = process.argv[2];
const emulator = process.argv.includes("--emulator") && /^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(remote);
if (remote) assert(emulator || /^https:\/\/[a-z0-9.-]+\.pages\.dev\/?$/.test(remote), "Expected a Pages HTTPS origin");
const browser = await chromium.launch({ channel: "chrome" });
let server;
const origin = remote ? new URL(remote).origin : "http://localhost:4196";

async function checkVideo(page, path) {
  const movie = page.locator("video").first();
  await movie.waitFor();
  const source = path === "/" ? "hero-background" : "portfolio-hero";
  await page.locator(`img[src="/videos/${source}-poster.jpg"]`).evaluate(image => image.decode());
  await page.waitForFunction(() => {
    const video = document.querySelector("video");
    return video && video.currentTime > 0 && !video.paused && video.videoWidth > 0;
  });
  const result = await movie.evaluate(async video => {
    const time = await new Promise(resolve => {
      video.addEventListener("seeked", () => resolve(video.currentTime), { once: true });
      video.currentTime = video.duration * 0.55;
      setTimeout(() => resolve(-1), 8000);
    });
    return {
      source: new URL(video.currentSrc).pathname,
      inline: video.playsInline, autoplay: video.autoplay, muted: video.muted, loop: video.loop,
      seek: Math.abs(time / video.duration - 0.55) < 0.05,
      fit: getComputedStyle(video).objectFit,
      width: video.videoWidth, height: video.videoHeight,
    };
  });
  console.log(path, result.source, result.width, result.height, "seek:", result.seek);
  assert.equal(result.source, `/videos/${source}-faststart.mp4`);
  assert(result.inline && result.autoplay && result.muted && result.loop && result.fit === "cover", path + " video attributes");
  assert(result.seek, path + " video did not seek to the requested time");
  await movie.evaluate(video => { video.currentTime = video.duration - 0.5; });
  await page.waitForFunction(() => {
    const video = document.querySelector("video");
    return video && !video.seeking && !video.paused && video.currentTime < 3;
  });
}

async function checkLayout(mobile) {
  const context = await browser.newContext(mobile ? devices["Pixel 7"] : { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  const tables = new Set();
  let testingOutage = false;
  page.on("requestfailed", request => {
    const resource = new URL(request.url());
    if (!testingOutage && resource.origin === url && request.failure()?.errorText !== "net::ERR_ABORTED") {
      console.warn("CMS read", resource.pathname.split("/").pop(), request.failure()?.errorText);
    }
  });
  page.on("pageerror", error => {
    const message = error.message.replace(/https?:\S+|[\w.-]{20,}/g, "[redacted]").slice(0, 95);
    errors.push(new URL(page.url()).pathname + " " + error.name + " " + message);
  });
  page.on("response", response => {
    const resource = new URL(response.url());
    if (resource.origin === origin && response.status() >= 400) errors.push("local resource failure");
    if (resource.origin === url && resource.pathname.startsWith("/rest/v1/")) {
      if (!response.ok()) errors.push("CMS read failure");
      tables.add(resource.pathname.split("/").pop());
    }
  });
  // Fresh anonymous sessions only. No auth submissions, third-party trackers or writes.
  await context.route("**/*", route => {
    const request = route.request();
    const target = new URL(request.url());
    const allowed = target.origin === origin || (target.origin === url && target.pathname.startsWith("/rest/v1/")) ||
      ["fonts.googleapis.com", "fonts.gstatic.com", "img.youtube.com", "i.ytimg.com"].includes(target.hostname);
    if (allowed && ["GET", "HEAD", "OPTIONS"].includes(request.method())) return route.continue();
    return route.abort();
  });
  for (const path of publicRoutes) {
    const collection = {
      "/": "site_sections",
      "/portfolio": "portfolio_items",
      "/services": "service_items",
      "/testimonials": "testimonials",
      "/contact": "site_settings",
    }[path];
    const content = page.waitForResponse(response => {
      const source = new URL(response.url());
      return source.origin === url && source.pathname === "/rest/v1/" + collection && response.request().method() === "GET";
    });
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    const read = await content;
    assert(read.ok(), collection + " failed");
    if (collection !== "site_settings") assert((await read.json()).length > 0, "Missing public " + collection);
    await page.locator("nav").first().waitFor();
    await page.locator("nav img").first().evaluate(image => image.decode());
    await page.waitForFunction(path => {
      const canonical = document.querySelector('link[rel="canonical"][data-rh]')?.href;
      return canonical && new URL(canonical).pathname === path &&
        document.querySelector('meta[name="description"][data-rh]')?.content &&
        document.querySelector('meta[property="og:title"][data-rh]')?.content;
    }, path);
    if (path === "/" || path === "/portfolio") await checkVideo(page, path);
    if (path === "/portfolio") {
      const categories = page.locator('img[src*="/assets/category-"]');
      await categories.first().evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForFunction(() => {
        const images = [...document.querySelectorAll('img[src*="/assets/category-"]')];
        return images.length === 3 && images.every(image => image.naturalWidth > 0);
      });
    }
    if (path === "/contact") await page.locator('a[href^="mailto:"]').first().waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      const bundled = [...document.fonts].filter(face => /felix|montage/i.test(face.family));
      if (bundled.length !== 2) throw new Error("Missing local font definitions");
      await Promise.all(bundled.map(font => font.load()));
    });
    assert.equal(await page.locator('link[rel="canonical"]').count(), 1);
    assert.equal(await page.locator('meta[name="description"]').count(), 1);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Overflow on " + path);
    console.log(mobile ? "mobile" : "desktop", path, "rendered");
  }
  if (mobile) await page.getByLabel("Toggle menu").click();
  await page.locator('a[href="/services"]:visible').first().click();
  await page.waitForURL(origin + "/services");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("nav").first().waitFor();
  await page.goto(origin + missingRoute);
  await page.getByRole("heading", { name: "404" }).waitFor();
  for (const path of adminRoutes) {
    await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    await page.locator("#admin-email").waitFor();
    assert.equal(new URL(page.url()).pathname, "/admin/login");
    assert.equal(await page.locator("#admin-password").getAttribute("type"), "password");
  }
  for (const table of ["site_sections", "portfolio_items", "testimonials", "page_meta", "service_items"]) {
    assert(tables.has(table), "Expected public read from " + table);
  }
  assert.deepEqual(errors, []);
  if (!mobile) {
    // Simulate a read outage inside the browser. Leave the real database alone.
    testingOutage = true;
    await page.route(url + "/rest/v1/**", route => route.abort());
    await page.goto(origin + "/portfolio", { waitUntil: "domcontentloaded" });
    await page.locator("video").first().waitFor();
    await page.locator('img[src*="/assets/category-"]').first().waitFor();
    await page.goto(origin + "/admin/site");
    await page.locator("#admin-email").waitFor();
    console.log("Isolated CMS read failure: default portfolio and protected admin verified");

    await page.route("**/videos/portfolio-hero-faststart.mp4", route => route.abort());
    await page.route(/\/vi\/[^/]+\/(?:maxresdefault|hqdefault)\.jpg$/, route => route.fulfill({ status: 404 }));
    await page.goto(origin + "/portfolio", { waitUntil: "domcontentloaded" });
    const poster = page.locator('img[src="/videos/portfolio-hero-poster.jpg"]');
    await poster.evaluate(image => image.decode());
    await page.waitForFunction(() => document.querySelector("video")?.error?.code);
    assert.equal(await page.locator("video").first().evaluate(video => getComputedStyle(video).opacity), "0");
    const thumbnail = page.getByAltText("Wedding film thumbnail")
      .or(page.getByRole("img", { name: "Wedding film thumbnail unavailable" })).first();
    await thumbnail.scrollIntoViewIfNeeded();
    await page.getByRole("img", { name: "Wedding film thumbnail unavailable" }).first().waitFor();
    console.log("Video failure retains poster; missing YouTube images reach the fallback");
  }
  await context.close();
  console.log("Navigation, refresh, 404, admin protection and public reads passed");
}

try {
  if (!remote) server = await preview({ preview: { host: "localhost", port: 4196, strictPort: true } });
  await checkLayout(false);
  await checkLayout(true);
} finally {
  await browser.close();
  if (server) await server.close();
}
