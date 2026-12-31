function parseRange(value, size) {
  if (!value || !/^bytes=/i.test(value) || value.includes(",")) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2])) return false;

  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : false;
}

function matchesETag(value, etag, weak = false) {
  return value === "*" || value.split(",").some(tag => {
    const candidate = tag.trim();
    return (weak ? candidate.replace(/^W\//, "") : candidate) === etag;
  });
}

async function readBlock(assets, url, size, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await assets.fetch(new Request(url, {
        headers: { "Accept-Encoding": "identity" }, signal,
      }));
      if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("application/octet-stream")) {
        await response.body?.cancel();
        throw new Error("Video block unavailable");
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength !== size) throw new Error("Incomplete video block");
      return bytes;
    } catch (error) {
      if (signal.aborted || attempt === 1) throw error;
    }
  }
}

function videoWorker({ videos, headers: videoHeaders, firstBlockSize, blockSize }) {
  const blockIndex = offset => offset < firstBlockSize ? 0 : 1 + Math.floor((offset - firstBlockSize) / blockSize);

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const video = videos[url.pathname];
      if (!video || !["GET", "HEAD"].includes(request.method)) return env.ASSETS.fetch(request);

      const { size, sha256 } = video;
      const etag = `"sha256-${sha256}"`;
      const headers = new Headers({
        ...videoHeaders,
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "video/mp4",
        ETag: etag,
      });
      const ifMatch = request.headers.get("if-match");
      if (ifMatch && !matchesETag(ifMatch, etag)) {
        return new Response(null, { status: 412, headers });
      }
      const ifNoneMatch = request.headers.get("if-none-match");
      if (ifNoneMatch && matchesETag(ifNoneMatch, etag, true)) {
        return new Response(null, { status: 304, headers });
      }
      if (request.method === "HEAD") {
        headers.set("Content-Length", String(size));
        return new Response(null, { headers });
      }

      // The versioned representation emits a strong ETag and no Last-Modified date.
      const ifRange = request.headers.get("if-range");
      const range = ifRange === null || ifRange === etag ? parseRange(request.headers.get("range"), size) : null;
      if (range === false) {
        headers.set("Content-Range", `bytes */${size}`);
        headers.set("Cache-Control", "no-store");
        return new Response(null, { status: 416, headers });
      }

      const { start, end } = range || { start: 0, end: size - 1 };
      const first = blockIndex(start);
      const last = blockIndex(end);
      const abort = new AbortController();
      const signal = AbortSignal.any([request.signal, abort.signal]);
      async function getPart(index) {
        const offset = index === 0 ? 0 : firstBlockSize + (index - 1) * blockSize;
        const length = Math.min(size - offset, index === 0 ? firstBlockSize : blockSize);
        const bytes = await readBlock(env.ASSETS, new URL(blockPath(sha256, index), url), length, signal);
        return bytes.subarray(Math.max(0, start - offset), Math.min(length, end + 1 - offset));
      }

      // Validate the first block before committing a success status. Later blocks are read
      // with backpressure and retried independently, without reading the skipped prefix.
      let initial;
      try {
        initial = await getPart(first);
      } catch {
        headers.set("Cache-Control", "no-store");
        headers.delete("Accept-Ranges");
        return new Response(null, { status: 502, headers });
      }
      const status = range ? 206 : 200;
      if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      if (first === last) return new Response(initial, { status, headers });

      let index = first + 1;
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(initial);
          initial = undefined;
        },
        async pull(controller) {
          const bytes = await getPart(index++);
          if (signal.aborted) return;
          controller.enqueue(bytes);
          if (index > last) controller.close();
        },
        cancel(reason) {
          abort.abort(reason);
        },
      }, { highWaterMark: 0 });
      return new Response(body.pipeThrough(new FixedLengthStream(end + 1 - start)), { status, headers });
    },
  };
}
