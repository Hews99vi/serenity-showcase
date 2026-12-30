import { loadEnv } from "vite";
import { validPublicConfig } from "../src/lib/supabaseConfig.mjs";

export function publicEnv() {
  const env = loadEnv("production", process.cwd(), "VITE_");
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!validPublicConfig(url, key)) {
    throw new Error("Provide VITE_SUPABASE_URL and a matching browser anon or publishable VITE_SUPABASE_ANON_KEY.");
  }
  if (Object.keys(env).some(name => !["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"].includes(name))) {
    throw new Error("Unexpected VITE_ variable. Only the two public Supabase settings are approved.");
  }
  return { url, key };
}
