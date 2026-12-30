import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { validPublicConfig } from "../src/lib/supabaseConfig.mjs";
import { publicEnv } from "./public-env.mjs";

const { url, key } = publicEnv();
assert(validPublicConfig(url, key));
const cases = [
  { VITE_SUPABASE_URL: "" },
  { VITE_SUPABASE_ANON_KEY: "" },
  { VITE_SUPABASE_URL: "https://invalid.example.org" },
  { VITE_SUPABASE_ANON_KEY: "invalid" },
  { VITE_EXTRA: "forbidden" },
];
for (const change of cases) {
  const result = spawnSync(process.execPath, ["scripts/prebuild.mjs"], {
    env: { ...process.env, ...change, CF_PAGES: "0", CF_PAGES_COMMIT_SHA: "" },
    encoding: "utf8",
  });
  assert.equal(result.status, 1, "Invalid public setting accepted");
  assert.match(result.stderr, /Error: (Provide VITE_SUPABASE_URL|Unexpected VITE_)/);
  assert(!result.stderr.includes(key) && !result.stdout.includes(key), "Sensitive diagnostic");
}

// Exercise the browser guard with invalid claims. No tokens are sent to Supabase.
const parts = key.split(".");
if (parts.length === 3) {
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  for (const change of [{ role: "service_role" }, { ref: "" }, { exp: 1 }]) {
    const payload = Buffer.from(JSON.stringify({ ...claims, ...change })).toString("base64url");
    assert.equal(validPublicConfig(url, [parts[0], payload, parts[2]].join(".")), false);
  }
}
console.log("Public configuration and rejection paths passed");
