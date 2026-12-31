import assert from "node:assert/strict";
import { chromium, devices } from "playwright-core";

const target = new URL(process.argv[2]);
assert(
  /^https:\/\/[a-z0-9.-]+\.pages\.dev\/$/.test(target.href) ||
  /^http:\/\/(?:localhost|127\.0\.0\.1):\d+\/$/.test(target.href),
  "Expected a Pages or loopback origin",
);
const runs = Number(process.env.VIDEO_MEASURE_RUNS || 1);
assert(Number.isInteger(runs) && runs > 0 && runs <= 5, "Set VIDEO_MEASURE_RUNS between 1 and 5");
const throttled = process.argv.includes("--throttle");
const browser = await chromium.launch({ channel: "chrome", args: ["--disable-quic"] });

try {
  for (const [device, options] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["mobile", devices["Pixel 7"]]]) {
    for (const path of ["/", "/portfolio"]) {
      for (let run = 1; run <= runs; run++) {
        const context = await browser.newContext(options);
        try {
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send("Network.enable");
          await cdp.send("Network.setBlockedURLs", { urls: ["*://*.youtube.com/*", "*://*.youtube-nocookie.com/*", "*://*.googlevideo.com/*"] });
          if (throttled) {
            await cdp.send("Network.emulateNetworkConditions", {
              offline: false, latency: 90, downloadThroughput: 750_000, uploadThroughput: 250_000,
            });
          }
          let media = new Map();
          let navigationStart;
          cdp.on("Network.requestWillBeSent", event => {
            if (event.type === "Document" && event.request.url === target.origin + path) navigationStart = event.timestamp;
            const url = new URL(event.request.url);
            if (url.origin !== target.origin || !/^\/videos\/[^/]+\.mp4$/.test(url.pathname)) return;
            const range = Object.entries(event.request.headers).find(([name]) => name.toLowerCase() === "range")?.[1];
            media.set(event.requestId, {
              path: url.pathname, range, requestedMs: Math.round((event.timestamp - navigationStart) * 1000), bytes: 0,
            });
          });
          cdp.on("Network.responseReceived", ({ requestId, response }) => {
            const entry = media.get(requestId);
            if (entry) Object.assign(entry, { status: response.status, protocol: response.protocol, diskCache: response.fromDiskCache });
          });
          cdp.on("Network.dataReceived", ({ requestId, dataLength }) => {
            const entry = media.get(requestId);
            if (entry) entry.bytes += dataLength;
          });
          cdp.on("Network.loadingFailed", ({ requestId, errorText, canceled }) => {
            const entry = media.get(requestId);
            if (entry) Object.assign(entry, { error: errorText, canceled });
          });
          cdp.on("Network.loadingFinished", ({ requestId, timestamp }) => {
            const entry = media.get(requestId);
            if (entry) entry.completedMs = Math.round((timestamp - navigationStart) * 1000);
          });
          await page.addInitScript(() => {
            const marks = {};
            window.__videoMeasurement = marks;
            for (const event of ["loadeddata", "playing", "waiting", "stalled", "error"]) {
              document.addEventListener(event, ({ target }) => {
                if (!(target instanceof HTMLVideoElement)) return;
                if (event === "loadeddata" && !marks.readyMs) {
                  marks.readyMs = Math.round(performance.now());
                  target.requestVideoFrameCallback?.(() => { marks.firstFrameMs ??= Math.round(performance.now()); });
                }
                if (event === "playing") marks.playingMs ??= Math.round(performance.now());
                if (event === "waiting" || event === "stalled") marks[event] = (marks[event] ?? 0) + 1;
                if (event === "error") marks.mediaError = target.error?.code;
              }, true);
            }
          });

          for (const visit of ["cold", "warm"]) {
            media = new Map();
            navigationStart = undefined;
            await page.goto(target.origin + path, { waitUntil: "domcontentloaded" });
            await page.waitForFunction(() => window.__videoMeasurement?.firstFrameMs && document.querySelector("video")?.currentTime > 0.1,
              undefined, { timeout: 18000 }).catch(() => {});
            const startupBytes = [...media.values()].reduce((sum, item) => sum + item.bytes, 0);
            const state = await page.evaluate(async () => {
              const video = document.querySelector("video");
              const marks = { ...window.__videoMeasurement };
              if (!video || !Number.isFinite(video.duration) || !marks.playingMs) return marks;
              const start = performance.now();
              const sought = await new Promise(resolve => {
                const timeout = setTimeout(() => resolve(false), 8000);
                video.addEventListener("seeked", () => {
                  clearTimeout(timeout);
                  resolve(Math.abs(video.currentTime - video.duration * 0.82) < 0.75);
                }, { once: true });
                video.currentTime = video.duration * 0.82;
              });
              return { ...marks, sought, seekMs: Math.round(performance.now() - start) };
            });
            console.log(JSON.stringify({ device, path, run, visit, throttled, startupBytes, ...state, requests: [...media.values()] }));
          }
        } finally {
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}
