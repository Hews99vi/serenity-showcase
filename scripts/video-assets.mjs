import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { servedVideos } from "./videos.mjs";

export const firstBlockSize = 256 * 1024;
export const blockSize = 1024 * 1024;
export const blockPath = (digest, index) => `/video-chunks/${digest}/${index}.bin`;

export function checkVideoBlocks(prepare) {
  const paths = [];
  for (const [video, { size, sha256 }] of Object.entries(servedVideos)) {
    const data = readFileSync("public" + video);
    let offset = 0;
    let index = 0;
    while (offset < size) {
      const end = Math.min(size, offset + (index === 0 ? firstBlockSize : blockSize));
      const path = blockPath(sha256, index).slice(1);
      const file = "dist/" + path;
      const expected = data.subarray(offset, end);
      if (prepare) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, expected);
      }
      assert(readFileSync(file).equals(expected), "Incorrect video block: " + path);
      paths.push(path);
      offset = end;
      index++;
    }
    assert(index * 2 <= 50, "Video block retries exceed the Workers Free subrequest limit");
  }
  return paths;
}
