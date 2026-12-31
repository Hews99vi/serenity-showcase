function parseRange(value, size) {
  if (!value || !/^bytes=/i.test(value) || value.includes(",")) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2])) return false;

  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return start <= end ? { start, end } : false;
}

function matchesIfRange(value, headers) {
  if (value === null) return true;
  // If-Range requires a strong ETag or an exact Last-Modified date.
  return value.startsWith('"')
    ? value === headers.get("etag")
    : value === headers.get("last-modified");
}

function sliceBody(body, start, end) {
  const reader = body.getReader();
  let offset = 0;

  // The binding supplies a full stream. Skip the prefix and cancel the unread tail.
  return new ReadableStream({
    async pull(controller) {
      while (offset <= end) {
        const { done, value } = await reader.read();
        if (done) throw new Error("Video ended before the requested range");
        const next = offset + value.byteLength;
        if (next > start) {
          controller.enqueue(value.subarray(Math.max(0, start - offset), end + 1 - offset));
        }
        offset = next;
        if (offset > end) {
          controller.close();
          await reader.cancel();
        }
        if (offset > start) return;
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

function videoWorker(sizes) {
  return {
    async fetch(request, env) {
      const size = sizes[new URL(request.url).pathname];
      if (!size || !["GET", "HEAD"].includes(request.method)) return env.ASSETS.fetch(request);

      const upstream = new Request(request);
      upstream.headers.delete("range");
      upstream.headers.delete("if-range");
      upstream.headers.set("Accept-Encoding", "identity");
      const asset = await env.ASSETS.fetch(upstream);
      if (asset.status !== 200) return asset;

      const headers = new Headers(asset.headers);
      if (headers.get("content-type")?.split(";")[0] !== "video/mp4" ||
          (headers.has("content-encoding") && headers.get("content-encoding") !== "identity") ||
          (headers.has("content-length") && Number(headers.get("content-length")) !== size)) {
        await asset.body?.cancel();
        return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
      headers.delete("content-length");
      headers.set("Accept-Ranges", "bytes");

      if (request.method === "HEAD") {
        headers.set("Content-Length", String(size));
        return new Response(null, { headers });
      }
      const range = matchesIfRange(request.headers.get("if-range"), headers)
        ? parseRange(request.headers.get("range"), size)
        : null;

      if (range === false) {
        await asset.body.cancel();
        headers.set("Content-Range", `bytes */${size}`);
        headers.set("Cache-Control", "no-store");
        return new Response(null, { status: 416, headers });
      }
      if (!range) {
        return new Response(asset.body.pipeThrough(new FixedLengthStream(size)), { headers });
      }

      const { start, end } = range;
      headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      const body = sliceBody(asset.body, start, end).pipeThrough(new FixedLengthStream(end + 1 - start));
      return new Response(body, { status: 206, headers });
    },
  };
}
