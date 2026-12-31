import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import worker from "../dist/_worker.js";

const origin = "https://local.invalid";
const path = "/videos/portfolio-hero.mp4";
const original = readFileSync("public" + path);
const tail = "bytes=18415616-";

// The emulator checks the actual Cloudflare stream. These tests inject faults into ASSETS.
globalThis.FixedLengthStream = class extends TransformStream {
  constructor() {
    super();
  }
};

function assets(change = response => response) {
  const requests = [];
  return {
    requests,
    ASSETS: {
      async fetch(request) {
        requests.push(request);
        const chunk = readFileSync("dist" + new URL(request.url).pathname);
        const response = new Response(chunk, { headers: { "Content-Type": "application/octet-stream" } });
        return change(response, requests.length, request);
      },
    },
  };
}

test("a browser tail request reads only the block containing the tail", async () => {
  const env = assets();
  const response = await worker.fetch(new Request(origin + path, { headers: { Range: tail } }), env);
  assert.equal(response.status, 206);
  assert.equal(env.requests.length, 1);
  assert.match(new URL(env.requests[0].url).pathname, /\/18\.bin$/);
  assert(Buffer.from(await response.arrayBuffer()).equals(original.subarray(18415616)));
});

test("truncated blocks are retried before any short data is sent", async () => {
  const env = assets((response, attempt) => attempt === 1
    ? new Response(Uint8Array.of(0), { headers: response.headers })
    : response);
  const response = await worker.fetch(new Request(origin + path, { headers: { Range: tail } }), env);
  assert.equal(response.status, 206);
  assert.equal(env.requests.length, 2);
  assert(Buffer.from(await response.arrayBuffer()).equals(original.subarray(18415616)));
});

test("exhausting the first block retry returns 502 before partial success", async () => {
  const env = assets(() => new Response(null, { status: 503 }));
  const response = await worker.fetch(new Request(origin + path, { headers: { Range: tail } }), env);
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(env.requests.length, 2);
});

test("a later block retry neither repeats nor omits bytes already sent", async () => {
  const env = assets((response, attempt) => attempt === 2
    ? new Response(null, { status: 503 })
    : response);
  const response = await worker.fetch(new Request(origin + path, {
    headers: { Range: "bytes=262140-262147" },
  }), env);
  assert.equal(response.status, 206);
  assert(Buffer.from(await response.arrayBuffer()).equals(original.subarray(262140, 262148)));
  assert.equal(env.requests.length, 3);
  assert.equal(env.requests[1].url, env.requests[2].url);
});

test("client cancellation leaves later blocks unfetched", async () => {
  const env = assets();
  const response = await worker.fetch(new Request(origin + path, { headers: { Range: "bytes=0-" } }), env);
  const reader = response.body.getReader();
  assert((await reader.read()).value.length > 0);
  await reader.cancel();
  // The stream is allowed to have one read in flight, never the remaining file.
  assert(env.requests.length <= 2);
});
