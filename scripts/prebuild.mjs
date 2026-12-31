import { execFileSync } from "node:child_process";

// When Pages skips dependency installation, use the committed npm lockfile.
if (process.env.CF_PAGES === "1" && process.env.SKIP_DEPENDENCY_INSTALL === "1") {
  execFileSync("npm", ["ci", "--include=dev", "--strict-peer-deps", "--no-audit", "--no-fund"], { stdio: "inherit" });
}

if (process.env.CF_PAGES_COMMIT_SHA) {
  const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (process.env.CF_PAGES_COMMIT_SHA !== revision) throw new Error("Pages checked out an unexpected revision");
  console.log("Pages revision", revision);
}

const { publicEnv } = await import("./public-env.mjs");
publicEnv();
