# Serenity Wedding Films Cloudflare migration

## Playback reliability and cold-start follow-up

**Ready for an approved staging trial after local verification.** The live Pages project still serves `981b776`. This work is uncommitted. Neither the Cloudflare account, Supabase data, nor the production DNS was changed.

### Confirmed causes

- HTTP/2 reproduced the reported `206` followed by `INTERNAL_ERROR` in three rounds of parallel requests. In each round the original homepage range `17268736–17304713` returned zero of 35,978 advertised bytes, and the portfolio range starting at `18415616` returned zero of 19,522. The open-ended `0-` requests also terminated early. HTTP/1.1 reproduced the portfolio truncation with curl error 18, so HTTP/2's error reflects an incomplete body. A 1,024-byte opening slice and a 1 MiB portfolio prefix completed in separate probes.
- Four fresh Chromium contexts covered both paths on desktop and Pixel 7 emulation, with cold navigation and an immediate reload. The old release produced 151 non-canceled HTTP/2 video failures across the eight visits and no first frame within the 18-second playback window. The first request typically delivered an initial prefix, then the browser canceled it and repeatedly requested the tail. Those normal browser cancellations were counted separately.
- The deployed worker removed the upstream `Range`, read the complete asset, and discarded up to 18 MB to reach a small tail. It sent success before the body was available. Its `FixedLengthStream` could enforce the promised byte count, but could not repair an interrupted upstream transfer. The edge reset and full-prefix dependency are directly evidenced. Worker telemetry was unavailable to determine whether an invocation hit the CPU limit, a binding stream failed, or cancellation or backpressure contributed inside Cloudflare. [FixedLengthStream](https://developers.cloudflare.com/workers/runtime-apis/streams/transformstream/#fixedlengthstream) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- Both originals put their `moov` playback index after `mdat`. Both React hooks immediately expose default content while Supabase reads proceed in parallel. Current public CMS data uses the two default MP4 paths, so the observed retries were native range requests to the same URL. The portfolio route's lazy JavaScript and the homepage's intro splash add independent presentation time.

### Media and worker changes

| Track | Encoding and duration | Original `moov` byte offset | Fast-start |
| --- | --- | ---: | --- |
| Homepage | H.264 High, 4:2:0, 1920×1080, 25 fps, 5.04 Mb/s, 27.44 s | 17,294,923 | Offset 32, 17,304,002 bytes |
| Portfolio | H.264 High 4:2:2, 1920×1080, 25 fps, 5.50 Mb/s, 26.80 s | 18,425,518 | Offset 32, 18,434,442 bytes |

Each source has 17 keyframes separated by 1.04–2.20 seconds and contains no audio. The separate `*-faststart.mp4` files were made with FFmpeg 8.1 stream copy. FFprobe matched every encoded video packet's SHA-256, timestamps, duration, byte size and flags with its original. The two original SHA-256 values are still the pinned values below. Commands used for each source, from the repository root:

```sh
for source in public/videos/hero-background.mp4 public/videos/portfolio-hero.mp4
do
  stem=${source%.mp4}
  ffmpeg -n -i "$source" -map 0:v:0 -map_metadata 0 -c copy -movflags +faststart "$stem-faststart.mp4"
  ffmpeg -n -ss 0.56 -i "$source" -frames:v 1 -vf 'scale=1280:-2' -q:v 3 "$stem-poster.jpg"
done
```

The build verifies and generates immutable, digest-addressed blocks, starting with 256 KiB and then at most 1 MiB each. A 19,522-byte portfolio tail needs one block fetch and never reads the prefix. The worker validates actual block length, retries a failed block once, and returns 502 if it cannot obtain the first block before sending a success status. Single-block responses use their verified byte buffer directly. Larger responses read one block at a time with backpressure and use a fixed-length response. Client cancellation stops later fetches. A strong content ETag supplies consistent GET, HEAD, If-Range, If-Match, 304 and 416 behavior. The existing originals and their public URLs remain available. Only the four MP4 routes invoke Functions.

The biggest representation uses 19 asset reads, or up to 38 attempts if every block needs one retry, within the Workers Free limit of 50 subrequests per request. At most one block fetch is outstanding per invocation, and short tails avoid repeated prefix reads. The production edge still needs verification against the Free plan's 10 ms CPU and 128 MB isolate memory limits. There is no new service or billing dependency. An exhausted late block can still interrupt an already-started response. Pages validates the app header rules, keeps static blocks outside the Worker route, and the Apache build skips block generation. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/)

The two JPEG posters are extracted at 0.56 s and are 69,985 and 106,724 bytes. The active route preloads its poster, and the homepage's brief branded intro shows the same scene from the start. A poster stays in place until the video presents frames and returns if playback fails. The original layout, muted inline looping, and CMS overrides remain available. A narrow viewport delays the portfolio video until its frame enters view. The homepage featured YouTube preview also waits for visibility. Live thumbnail probes found HTTP 404 at both maxres and HQ for `gINkgjJelU4`, `fSSQLuejmzg`, and `TDn7u81K-jU`. The public cards try HQ once and then show an accessible film icon. This does not change the availability of those YouTube videos.

### Measurements and release checks

Controlled A/B uses the previous and current builds in Wrangler 4.177.0 over loopback, Chrome desktop and Pixel 7 emulation, two independent contexts per route and build, a first visit and an immediate reload in each context, 90 ms simulated latency, and 750 kB/s download throughput. Embeds were blocked for measurement. MP4 payload was sampled when playback advanced past 0.1 seconds and excludes the poster. The first-frame timestamp comes from the video frame callback. Seek is the measured jump to 82% of the video, performed after first playback. Each cell is the mean of two runs.

| Device and route | Cache | First frame, ms | Playing, ms | Startup MP4 payload, kB | Seek, ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Desktop home | Cold | 1,912 → 1,718 | 1,858 → 1,694 | 293 → 239 | 2,421 → 2,452 |
| Desktop home | Reload | 307 → 309 | 285 → 284 | 306 → 290 | 130 → 130 |
| Desktop portfolio | Cold | 5,716 → 3,853 | 5,669 → 3,809 | 1,913 → 608 | 415 → 400 |
| Desktop portfolio | Reload | 331 → 355 | 302 → 328 | 1,929 → 677 | 131 → 122 |
| Mobile home | Cold | 1,919 → 1,731 | 1,849 → 1,689 | 280 → 239 | 2,424 → 2,453 |
| Mobile home | Reload | 313 → 292 | 283 → 257 | 296 → 273 | 211 → 128 |
| Mobile portfolio | Cold | 5,487 → 3,873 | 5,440 → 3,828 | 1,917 → 609 | 417 → 403 |
| Mobile portfolio | Reload | 330 → 326 | 299 → 296 | 1,950 → 657 | 135 → 121 |

Both local builds had zero non-canceled video failures and successful seeks in all 16 measured visits per build. Neither recorded a stalled or waiting event in these runs. The cold candidate used two MP4 requests per visit including the test seek, versus four with the old build. The first fast-start attempt using native autoplay alone was slower on the homepage despite earlier decoded data. Starting muted playback on `loadeddata` removed that buffering delay in the final candidate. Warm timing moved little overall and desktop portfolio reload playback was 26 ms slower in this small sample. The local transfer improvements do not predict Cloudflare edge throughput.

The extended Pages check passed over local Wrangler HTTP/1.1 and over a loopback TLS HTTP/2 front end connected to Wrangler. It verified actual bytes on the exact legacy tail requests, concurrent same-connection requests, a canceled open-ended request followed by repeats, cross-block ranges, full original and fast-start integrity, and conditional responses. Fault-injection unit tests verified first-block recovery, exhaustion before success, and client cancellation. The Chrome smoke suite verified all five routes, anonymous CMS reads, admin redirects, autoplay, seek and loop on both videos, plus the poster and thumbnail failure states. Desktop Chrome and iPhone-emulated WebKit screenshots were reviewed. WebKit 27.2 played and sought both 1080p files with desktop and iPhone emulation. On a 360×600 Chrome viewport the portfolio requested no MP4 until its frame was scrolled into view. Safari WebDriver access was disabled on the host. Physical iOS Safari and the real Pages edge candidate remain unverified.

The staging release suite and anonymous CMS check passed. Both npm audits found zero vulnerabilities, TypeScript passed, and lint reported nine existing warnings. The production-mode Pages check passed for public indexing and admin noindex. The Apache build retained `.htaccess` and omitted the Pages Worker and block files. The Pages build has 133 files, with the largest at 18,435,138 bytes, and the Apache build has 57 files. Package manifests and Namecheap FTP configuration are unchanged. Both original files were rehashed after all builds.

Raw local measurement logs are under `.pages-check.local/video-reliability/`. The reproducible runner is `scripts/measure-video.mjs`. Use a fresh browser context for a cold measurement and treat immediate reloads as warmed visits, not a guarantee that a complete MP4 was cached.

### Next deployment and rollback

Use the existing Pages project and the `cloudflare-migration` branch. A push may start the Git-connected staging deployment before GitHub Actions completes. If the validation job must finish first, pause the existing automatic Pages builds before pushing and resume or retry the approved SHA after CI. The following commands require approval because they publish a new staging revision.

```sh
git branch --show-current
git status --short --branch
git add -- .github/workflows/validate-pages.yml CLOUDFLARE_MIGRATION_REPORT.md index.html public/_headers \
  public/videos/hero-background-faststart.mp4 public/videos/hero-background-poster.jpg \
  public/videos/portfolio-hero-faststart.mp4 public/videos/portfolio-hero-poster.jpg \
  scripts/check-dist.mjs scripts/check-pages.mjs scripts/measure-video.mjs scripts/pages-video.mjs \
  scripts/smoke.mjs scripts/test-video-worker.mjs scripts/video-assets.mjs scripts/videos.mjs \
  src/components/Portfolio.tsx src/components/SplashScreen.tsx src/components/Testimonials.tsx \
  src/components/home/FeaturedFilms.tsx src/components/home/HeroSection.tsx \
  src/components/ui/VideoBackground.tsx src/components/ui/YoutubeThumbnail.tsx \
  src/lib/hero-media.ts src/pages/TestimonialsPage.tsx
git diff --cached --check
git diff --cached --stat
git commit -m "fix(media): make hero ranges reliable and speed up startup"
git rev-parse HEAD
git push origin HEAD:refs/heads/cloudflare-migration
```

Keep Node from `.node-version`, `npm run build`, output `dist`, `SKIP_DEPENDENCY_INSTALL=1`, `PAGES_STAGING=1`, and the existing browser-safe Supabase environment. Match the Pages and GitHub Actions deployment SHA. Run the following from the same checkout and build configuration after the approved staging deployment.

```sh
PAGES_ORIGIN="https://DEPLOYMENT-HASH.serenity-wedding-films.pages.dev"
PAGES_STAGING=1 npm run build
npm run check:pages -- "$PAGES_ORIGIN"
npm run smoke -- "$PAGES_ORIGIN"
VIDEO_MEASURE_RUNS=2 node scripts/measure-video.mjs "$PAGES_ORIGIN"
curl --http2 -fSs -o /dev/null -w 'HTTP %{http_code}: %{size_download} bytes\n' \
  -H 'Range: bytes=18415616-' "$PAGES_ORIGIN/videos/portfolio-hero.mp4"
```

Also verify recent Cloudflare Function errors and CPU use, both routes in real incognito Safari/iOS on the staging HTTPS origin, initial poster rendering, and near-end seeking on a cold connection. Require complete ranges and no recurrent transport failures before promotion. The portfolio's existing 4:2:2 encoding may be unsupported on some devices. The poster fallback preserves the layout there, and wider codec support would require a separately approved re-encode. Playback can still buffer on connections that cannot sustain the original source bitrate.

If the approved staging release regresses, roll back using the previous production deployment in the Pages staging project. Revision `981b776` restores the previous security behavior and also restores the known incomplete video delivery. Recheck the affected routes after rollback. Production TLS, booking delivery, and the earlier cutover gates below still apply. [Pages rollback procedure](https://developers.cloudflare.com/pages/configuration/rollbacks/)

---

## Earlier Pages security and migration pass

**Production cutover is blocked.** This pass prepared and tested source fixes in the Serenity-Cloudflare worktree on `cloudflare-migration`, starting from the clean published revision `f77845868ad1149fdca51262c42bf33cc59c126f`. The [current Pages project](https://serenity-wedding-films.pages.dev/) still serves the previous build. The candidate requires an approved staging deployment, public release verification, and acceptance of the remaining gates below. There were no Git commits, pushes, deployments, account changes, DNS changes, uploads, or CMS writes.

## 1. Missing security headers

GET and HEAD on the public staging homepage returned HTTP 200 with `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Robots-Tag: noindex, nofollow`. Both omitted `X-Frame-Options` and `Permissions-Policy`. The public admin login also had `Cache-Control: no-store` and two copies of the robots directives. Its app entry matched the local baseline.

The original staging build appended a second `/*` block to `public/_headers` after Vite copied it to `dist`. In a controlled Wrangler 4.177.0 comparison, the original eight-rule file reproduced both omissions even though Wrangler parsed all eight rules as valid. With the same entry document and a single global block, both headers returned on the homepage, admin login, and static files. The admin response had exactly one robots header value. Cloudflare documents how matching rules combine header values. The experiment establishes the duplicate pattern as the local trigger and matches the live symptom. The exact internal Pages edge processing and dashboard overrides remain unverified until the candidate is deployed. [Pages header rules](https://developers.cloudflare.com/pages/configuration/headers/)

Build preparation now writes the full header file from source and validates the exact artifact. With `PAGES_STAGING=1`, the global block carries the four security headers plus `X-Robots-Tag: noindex, nofollow`. Production mode leaves global robots directives unset and applies `noindex, nofollow` to `/admin*`. The browser can still apply intentional CMS per-page robots metadata. Both builds keep admin `no-store`, entry HTML revalidation, immutable hashed assets, one-hour video caching with revalidation, and one-day font caching with revalidation. The root SPA fallback is retained. Unknown URLs still return the app shell with HTTP 200 and render the React 404 view.

## 2. MP4 range delivery

On the public Pages build, `GET Range: bytes=0-1023` returned HTTP 200 for both MP4s with no `Content-Range` or `Accept-Ranges`. The actual response bodies were 17,304,714 and 18,435,138 bytes. Their SHA-256 digests matched the source files. The baseline Pages emulator reproduced the complete response. The active React video components request these same two paths, and Vite preview supports seeking with the same files. The problem is the deployed static serving path ignoring `Range`, rather than invalid media or a player URL change. Cloudflare explicitly documents the equivalent limitation for Workers Static Assets and describes using a Worker to handle the ranges. The Pages conclusion comes from the measured edge and emulator behavior. [Workers Static Assets limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Pages asset serving](https://developers.cloudflare.com/pages/configuration/serving-pages/)

The build generates an advanced-mode `_worker.js` from `scripts/pages-video.mjs`. Generated `_routes.json` limits invocation to the two original MP4 URLs. The function fetches the original representation via `env.ASSETS`, streams the requested window, and returns HTTP 206 with `video/mp4`, `Accept-Ranges: bytes`, `Content-Range`, and the actual fixed response length. The function preserves asset headers and normal GET/cache revalidation. It supports bounded, open-ended, and suffix requests with clipped end offsets. Invalid or unsatisfiable single byte ranges return HTTP 416 with `Content-Range: bytes */size`. Unsupported units, multipart requests, and stale `If-Range` validators fall back to the normal full response. HEAD ignores Range and returns metadata with no response body. Other resources continue through Pages' static path. The Apache build omits the Cloudflare routing and Worker files. [Pages advanced mode](https://developers.cloudflare.com/pages/functions/advanced-mode/) · [Functions routing](https://developers.cloudflare.com/pages/functions/routing/) · [HTTP range semantics](https://www.rfc-editor.org/rfc/rfc9110.html#name-range-requests) · [FixedLengthStream](https://developers.cloudflare.com/workers/runtime-apis/streams/transformstream/#fixedlengthstream)

### Hosting and cost decision

| Option | Assessment |
| --- | --- |
| Pages plus the scoped Function | Recommended for the approved staging trial. Both unchanged videos fit the 25 MiB per-asset limit. Other files remain free static requests. Video GETs, HEADs and multiple ranges count toward the shared Workers Free allocation of 100,000 requests per UTC day, with 10 ms CPU per invocation. At 25,000 visits/day and four video requests per visit, those requests alone consume the full allowance. Deep seeks still read and discard the source prefix from the binding and may be slower. Measure edge CPU, latency and invocation volume before cutover. Prefer fail-closed for the two function routes if quota is exceeded, since fail-open falls back to static delivery without byte ranges. If paid Workers is separately approved, current Standard pricing starts at USD 5/month, includes 10 million requests and 30 million CPU-ms/month, then USD 0.30 per additional million requests and USD 0.02 per additional million CPU-ms. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Vidflow | The legacy source supports metadata and advertises byte ranges. Neither active background uses it. There is no verified account entitlement, cost, SLA or byte identity for these two exact MP4s. It would require explicit upload approval and full verification of each original. YouTube remains appropriate for existing embedded films and testimonials. |
| Workers Static Assets | Still needs worker-first range logic for the MP4s. Moving the rest of the site would add a separate deployment and SPA configuration without removing the range logic or invocation quota. [Static Assets limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) |
| R2 Standard plus a scoped Pages Function | Fallback if edge measurements show deep-seek latency or Worker CPU is too high, or if approved source files grow beyond Pages' size limit. An R2 binding can read the requested interval directly without scanning the prefix. Requests through the function still count toward Workers limits. R2 Standard includes 10 GB-month storage, 1 million Class A operations and 10 million Class B operations monthly, with no egress charge. These two files total 0.03574 GB. At 12 million origin Class B requests in a month, about USD 0.72 in Class B overage applies, separate from the Workers plan and other account usage. Overages are USD 4.50/million Class A and USD 0.36/million Class B. Standard storage for new subscriptions from 2027-01-01 is USD 0.0185/GB-month above the allowance. R2 subscription, resource creation, upload, and any public hostname change require explicit approval. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [R2 Worker API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) |

Confirm that the production plan covers the expected video traffic before attaching a domain. Cloudflare publishes separate terms for video or disproportionate large-file traffic through its general CDN. This candidate serves two site assets directly from the Developer Platform. The budget and tests do not establish account-specific entitlement. [Application Services terms](https://www.cloudflare.com/service-specific-terms-application-services/) · [Developer Platform terms](https://www.cloudflare.com/service-specific-terms-developer-platform/)

For an approved R2 fallback, provision a **private** Standard bucket, copy the two originals to versioned object keys with `video/mp4` metadata, and compare the stored bytes to the checksums below. Bind the bucket to staging and map only the existing two URLs to those keys. Get size and a strong ETag from object metadata, use the range offset and length with `bucket.get()` and a matching object validator, and stream its response with the same 200, 206, 304 and 416 behavior and headers. Resolve HEAD from the object metadata. Run the same HTTP and browser gates, record Class B and Worker usage, and keep the Pages-assets implementation available as the previous deployment for rollback. A separately approved R2 custom media hostname can be assessed if avoiding Function invocations becomes the priority. `r2.dev` is rate-limited and intended for development. [R2 public access](https://developers.cloudflare.com/r2/buckets/public-buckets/)

## 3. Original media and hosted dependencies

| File in `public/videos` | Exact size | SHA-256 shared by source, build, and current public Pages download |
| --- | ---: | --- |
| `hero-background.mp4` | 17,304,714 | `1a77da6d080d1da1c0b078888f54a7388187f34d426dfbbe6dcd5ca437de8ef3` |
| `portfolio-hero.mp4` | 18,435,138 | `06cdfdd34305e9efe4d02f8aa2e7b634a3e700a9d88d6196704f4725a68aae62` |

Both tracked files match the Git baseline and are H.264 1920×1080 with no audio stream. The build validates their sizes and hashes before accepting the artifact. Neither original was transcoded, resized, or replaced.

- Active `HeroSection` and portfolio use the two local MP4 routes. Read-only Supabase verification found three enabled sections, three active portfolio categories, 13 published films, eight published testimonials, zero visible site settings or page-meta rows, and zero visible admin rows. Public media fields checked by the script referenced YouTube and Imgur. Active MP4 paths matched the pinned local defaults, and film/testimonial IDs passed format checks.
- YouTube privacy-enhanced embeds are used in the homepage sections, portfolio, and testimonials. YouTube oEmbed metadata returned HTTP 200 for 18 of 21 published film and testimonial IDs and HTTP 403 for `gINkgjJelU4`, `TDn7u81K-jU`, and `fSSQLuejmzg`. Those three records need owner review. The metadata probe does not verify playback or identify the reason for the 403 responses.
- The legacy `src/components/Hero.tsx` is unmounted. Its `stream.vidflow.co` MP4 returned HTTP 200 on HEAD, `video/mp4`, 103,364,609 bytes and `Accept-Ranges: bytes`. The `meta.vidflow.co` poster also returned HTTP 200. Those checks establish endpoint metadata. The active routes do not play that legacy file.
- No additional Namecheap-hosted **video** was found in the checked-in routes or anonymous published CMS media. The canonical domain and social-image URL remain production references. Both the apex and www production hostnames failed TLS hostname verification in Node and curl during this pass, so the Namecheap HTTP responses and media inventory could not be verified over HTTPS. Restore or verify valid certificates and reconcile the hosting-account file inventory, including unpublished URLs, before discontinuing Namecheap.

## 4. Code and verification

Inspected `public/_headers`, old `dist/_headers`, `public/robots.txt`, `public/.htaccess`, manifests, README, both workflows, prebuild, release and CMS scripts, app/router, SEO defaults and CMS mapping, video components, auth guard, and checked-in Supabase schema. Changed the Pages artifact and release checks, added the scoped Worker source, pinned the MP4 lengths alongside the hashes, and added the local Pages check to the migration validation workflow.

| Target | Observed result |
| --- | --- |
| Install and dependency audits | `npm ci --strict-peer-deps` passed with Node 22.22.3 and npm 10.9.8. `npm audit` and `npm audit --omit=dev` returned zero vulnerabilities. Neither manifest changed. |
| Static checks | ESLint reported zero errors and nine existing Fast Refresh warnings. Both TypeScript checks and `npm run check:config` passed. |
| Build artifact | `PAGES_STAGING=1 npm run build` and `npm run check:dist` passed. 55 files, largest 18,435,138 bytes. Existing Zod annotation and bundle-size warnings remain. The artifact guard found no privileged credentials. `.env.local` is ignored and untracked. The only bundled Supabase values are the validated public URL and browser key. |
| Vite production preview | `npm run smoke` passed on desktop Chrome and Pixel 7 emulation. All five public pages, navigation, direct refreshes, soft 404, anonymous admin login redirects, a simulated anonymous CMS outage, public read responses, canonical and SEO metadata, and layout overflow checks passed. Both MP4s decoded at 1920×1080 and advanced, sought and looped with autoplay, muted and inline behavior. |
| Staging Pages emulator | The stricter `check:pages --emulator` passed for security and cache headers, staging robots, all routes, and byte-for-byte checks on both MP4s. Tests include full GET, HEAD, repeated 1,024-byte ranges, mid-file, suffix, open-ended and clipped ranges, HTTP 416 cases, stale `If-Range`, and 304 precedence. Chrome smoke passed on desktop and Pixel 7 emulation with both MP4s seeking and visibly playing in the local build. |
| Rendered inspection | Chrome screenshots of the home and portfolio pages at 1440 px and 412 px showed both hero videos, navigation, titles and calls to action in their expected responsive layouts. |
| Production Pages and Apache artifacts | `PAGES_STAGING=0` build, dist check and `check:pages --emulator --production` passed. Public routes omit global noindex, protected routes retain it, and both MP4s pass the same delivery checks. The production artifact check correctly rejected a staging build. The local Apache build passed with `.htaccess` and without the Pages Worker and routes files. |
| Current public Pages | Pre-change `check:pages` matched the expected app entry across documents and confirmed both full video hashes, then failed on the missing security headers and HTTP 200 range responses. The first Chrome smoke started the home video but failed the playback assertion after the seek attempt. A second run timed out waiting for autoplay to advance. Both stopped before the remaining browser assertions. |
| Pending | Hosted GitHub validation, new Pages edge behavior, Safari and real mobile devices, end-to-end external video playback, authenticated admin/session and policy checks, and production cutover. Safari WebDriver could not start because Allow Remote Automation is disabled. Native Safari computer access was unavailable. |

The Namecheap FTP job still triggers only on `latest-version`. The migration branch retains its separate Pages build and non-deploying GitHub checks. `git diff --check` passed. The existing booking form still presents a simulated success after a timer and has no delivery or persistence. Treat verified booking delivery or explicit owner acceptance as a separate production gate.

## 5. Commit and staging deployment after approval

The existing Git-connected Pages project already builds `cloudflare-migration`. A push may publish the candidate before the parallel GitHub check finishes. Use the following only after reviewing the exact file list and approving both the push and the staging release. If CI must finish first, the owner should pause Pages automatic deployment in the existing project settings before pushing and resume or retry the exact commit after CI.

```sh
git branch --show-current
git status --short --branch
git diff --check
git add -- .github/workflows/validate-pages.yml CLOUDFLARE_MIGRATION_REPORT.md scripts/check-dist.mjs scripts/check-pages.mjs scripts/pages-video.mjs scripts/prebuild.mjs scripts/smoke.mjs scripts/videos.mjs
git diff --cached --check
git diff --cached --stat
git commit -m "fix(cloudflare): preserve security headers and serve video ranges"
git rev-parse HEAD
git push origin HEAD:refs/heads/cloudflare-migration
```

Use the existing Pages project, root build directory, Node from `.node-version`, `npm run build`, output `dist`, `SKIP_DEPENDENCY_INSTALL=1`, `PAGES_STAGING=1`, and the existing browser-safe Supabase configuration. Leave `KEEP_APACHE_CONFIG` unset. Check the reported Pages build SHA and GitHub Actions SHA against the approved commit. Confirm Pages built the Worker, routed just the two videos, and kept the approved fail-closed setting. Use the compatibility date tested locally, `2026-12-17`, for the staging trial or record and retest the project's chosen date. These settings and the exact published revision can be checked by the owner in the Pages dashboard. [Cloudflare Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) · [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Functions routing and failure mode](https://developers.cloudflare.com/pages/functions/routing/)

### Local rehearsal and post-deployment commands

```sh
npm ci --strict-peer-deps
PAGES_STAGING=1 npm run check:release
npm run check:cms

# Terminal 1, local Wrangler only
WRANGLER_SEND_METRICS=false npx --yes wrangler@4.177.0 pages dev dist --ip 127.0.0.1 --port 4189 --inspector-port 0 --compatibility-date 2026-12-17
# Terminal 2
npm run check:pages -- http://127.0.0.1:4189 --emulator
npm run smoke -- http://127.0.0.1:4189 --emulator
```

```sh
# Use the exact approved immutable HTTPS deployment URL.
PAGES_ORIGIN="https://DEPLOYMENT-HASH.serenity-wedding-films.pages.dev"
PAGES_STAGING=1 npm run build
npm run check:pages -- "$PAGES_ORIGIN"
npm run smoke -- "$PAGES_ORIGIN"
npm run check:cms
curl -fsSI "$PAGES_ORIGIN/"
curl -fsSI "$PAGES_ORIGIN/admin/seo"
for video in hero-background portfolio-hero
do
  curl -fsS -D - -o /dev/null -H 'Range: bytes=0-1023' "$PAGES_ORIGIN/videos/$video.mp4"
done
```

Use the same commit and public build configuration as Pages for the hashed-entry comparison. Record both cold and repeat requests, mobile and desktop Chrome/Safari seek and loop behavior, and edge Function CPU, request count, latency and errors. Record actual YouTube embed availability and an authorized admin login before promotion. With separate approval, build production with `PAGES_STAGING=0` and run `npm run check:pages -- "$PAGES_ORIGIN" --production` against the Pages production slot for that build. Verify the production domain's TLS, canonical routes, public indexing and admin noindex after any authorized domain cutover. An immutable preview hostname can receive a platform-level noindex directive. [Preview indexing behavior](https://developers.cloudflare.com/pages/configuration/preview-deployments/#preview-indexing-by-search-engines)

## 6. Rollback and readiness

If the staging candidate fails, stop automatic deployments if authorized and use Pages **Deployments → last verified production deployment → Rollback to this deployment** in the existing staging project. Confirm the selected SHA and rerun the release probes. Rolling back to `f778458` restores the previous site availability and returns to the measured header and media defects. Preview deployments cannot serve as rollback targets. Keep a copy of accepted build outputs for re-verification. [Pages rollback procedure](https://developers.cloudflare.com/pages/configuration/rollbacks/)

For a future production cutover, confirm first that the existing origin has a valid certificate and verified backup, and inventory the DNS records and TTLs. Keep Namecheap hosting available until the new origin passes public release checks. Any rollback of domain or DNS settings requires a separate change approval and must use the verified pre-cutover values. Supabase data and auth configuration are outside the frontend rollback.

**Readiness.** Proceed only to an approved staging deployment after the candidate's local release gates pass. Production promotion requires the approved staged SHA to pass the public HTTP and browser gates, working TLS and a tested rollback target, and a resolved or explicitly accepted booking flow.

---

## Earlier worktree evidence

The remaining sections preserve the initial dependency remediation and the earlier run without Supabase configuration. The findings above supersede that run. The current lock adds only the smoke runner to the previous direct list. See the actual lockfile for all versions.

Local worktree on `cloudflare-migration` at `e3513ff`, matching the local `latest-version` tip. The comparison starts with the uncommitted npm audit fixes already present in the worktree. The existing macOS ignore rules are intact.

**Both npm audits found zero vulnerabilities.** The full audit started at 13 moderate, two high and one critical. The production audit started at four moderate and two high.

## Baseline verification

Local checks used Node v22.22.3 and npm 10.9.8.

| Check | Observed result |
| --- | --- |
| `npm ci --strict-peer-deps --no-fund --no-audit` | Passed. Installed 369 packages. |
| `npm ls --all` | Passed. The installed tree resolved without invalid peers. |
| `npm audit` | Passed. 0 findings. |
| `npm audit --omit=dev` | Passed. 0 findings. |
| `npm run lint` | Passed. 0 errors. The same nine Fast Refresh warnings appeared before and after. |
| `npx tsc --noEmit -p tsconfig.app.json` | Passed. The initial run reported 148 errors. |
| `npx tsc --noEmit -p tsconfig.node.json` | Passed. |
| `npm run build` | Passed. Vite generated `dist/`. Rollup removed two unrecognized Zod comment annotations and flagged a 760.86 kB minified entry chunk. |
| `git diff --check` | Passed. |

### Browser checks

Chromium ran against the production preview on loopback with external requests blocked. Desktop and phone screenshots were inspected at 1280 × 800 and 390 × 844. External font and thumbnail requests failed under this restriction.

- Desktop navigation reached Home, Our Work, Services, Testimonials and Contact. The mobile menu reached Services. A missing route rendered the 404 page.
- Both video backgrounds loaded. The portfolio player opened a YouTube privacy-enhanced iframe and closed again. Remote playback remains unverified.
- Empty contact submissions showed all seven validation errors at both widths. Mobile focus moved to the name field. Synthetic input, a future date, event type, duration and consent reached the existing simulated confirmation.
- Direct visits to `/admin/login`, `/admin`, `/admin/portfolio`, `/admin/site` and `/admin/seo` showed the missing-configuration message. No login or CMS editing controls appeared.

### Initial migration limits

Live sign-in, role checks, session restoration and CMS reads and writes require `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from an authorized test environment. The local preview used the existing fallback content. The inquiry handler in `src/components/BookingForm.tsx` waits for a timer and shows confirmation without delivering or storing the inquiry. No active Resend or Netlify Functions consumer appeared in source, build configuration or CI. The handler no longer prints inquiry details to the browser console.

The [Cloudflare Pages per-file limit](https://developers.cloudflare.com/pages/platform/limits/) is 25 MiB. The largest built file was below this limit. Both MP4s matched their sources byte for byte. The build contains an index page and no top-level 404.html, consistent with [Pages SPA fallback](https://developers.cloudflare.com/pages/configuration/serving-pages/). Verification covered local preview only. The current Namecheap workflow still targets `latest-version`.

- `hero-background.mp4` · 17,304,714 bytes · SHA-256 `1a77da6d080d1da1c0b078888f54a7388187f34d426dfbbe6dcd5ca437de8ef3`
- `portfolio-hero.mp4` · 18,435,138 bytes · SHA-256 `06cdfdd34305e9efe4d02f8aa2e7b634a3e700a9d88d6196704f4725a68aae62`

## Dependency changes

### Direct packages

| Package | Starting lock | Final lock |
| --- | --- | --- |
| `@hookform/resolvers` | 3.10.0 | 5.9.2 |
| `@netlify/functions` | 5.1.2 | — |
| `@tailwindcss/typography` | 0.5.20 | — |
| `react-router-dom` | 6.30.6 | 7.18.8 |
| `resend` | 6.51.2 | — |
| `typescript-eslint` | 8.38.0 | 8.79.0 |
| `vite` | 5.4.21 | 6.4.6 |
| `zod` | 3.25.76 | 4.6.7 |

Vite 6.4 receives [security fixes](https://vite.dev/releases) and satisfies the existing React SWC plugin and development tagger peers. The project uses the standard Vite build, CSS and alias configuration. The [Vite 6 migration guide](https://v6.vite.dev/guide/migration) covers the major changes.

The declarative browser router uses absolute navigation and nested admin routes with a standalone catch-all. Existing imports continue to work through the DOM compatibility package. React 18 and the local Node 22 runtime satisfy the new peers. [React Router upgrade guide](https://reactrouter.com/7.9.6/upgrading/v6)

The booking schema now uses Zod 4 error options. The resolver accepts the installed React Hook Form version. The CMS changes align generic section keys, async save return types and the icon type with existing data. Both video components retain their playback attributes after removing stale TypeScript directives. [Zod migration guide](https://zod.dev/v4/changelog) · [React Hook Form resolvers](https://github.com/react-hook-form/resolvers)

Tailwind loads the animation plugin only. Removing the unused Typography plugin eliminated its pinned selector parser. Updating Sucrase within Tailwind’s declared range removed glob. TypeScript ESLint now pulls a patched minimatch. The older ESLint minimatch branch falls outside the affected ranges.

### Advisory references from the original audit

- `esbuild` · [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99)
- `glob` · [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
- `minimatch` · [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)
- `postcss-selector-parser` · [GHSA-rj75-hqrm-r3gf](https://github.com/advisories/GHSA-rj75-hqrm-r3gf), [GHSA-67xj-gfww-g738](https://github.com/advisories/GHSA-67xj-gfww-g738)
- `react-router` · [GHSA-wrjc-x8rr-h8h6](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6), [GHSA-337j-9hxr-rhxg](https://github.com/advisories/GHSA-337j-9hxr-rhxg), [GHSA-7m2v-44vx-v55w](https://github.com/advisories/GHSA-7m2v-44vx-v55w), [GHSA-x8j4-g9rr-8j87](https://github.com/advisories/GHSA-x8j4-g9rr-8j87)
- `vite` · [GHSA-4w7w-66w2-5vf9](https://github.com/advisories/GHSA-4w7w-66w2-5vf9), [GHSA-v6wh-96g9-6wx3](https://github.com/advisories/GHSA-v6wh-96g9-6wx3), [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm), [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw), [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22), [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff), [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)
- `zod` · [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

## Initial lockfile inventory

Versions are grouped by package name across all lockfile locations, including optional binaries for other platforms. A dash marks an absent package. The inventory includes 411 retained or newly installed names, of which 68 are direct dependencies. The lockfile records the exact dependency paths and integrity hashes.

### Changed transitive packages

| Package | Starting lock | Final lock |
| --- | --- | --- |
| `@esbuild/aix-ppc64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/android-arm` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/android-arm64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/android-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/darwin-arm64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/darwin-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/freebsd-arm64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/freebsd-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-arm` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-arm64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-ia32` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-loong64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-mips64el` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-ppc64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-riscv64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-s390x` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/linux-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/netbsd-arm64` | 0.25.0 | 0.25.12 |
| `@esbuild/netbsd-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/openbsd-arm64` | 0.25.0 | 0.25.12 |
| `@esbuild/openbsd-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/openharmony-arm64` | — | 0.25.12 |
| `@esbuild/sunos-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/win32-arm64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/win32-ia32` | 0.21.5, 0.25.0 | 0.25.12 |
| `@esbuild/win32-x64` | 0.21.5, 0.25.0 | 0.25.12 |
| `@eslint-community/eslint-utils` | 4.7.0 | 4.10.1 |
| `@eslint-community/regexpp` | 4.12.1 | 4.12.4 |
| `@isaacs/cliui` | 8.0.2 | — |
| `@isaacs/nonrecursive-glob-match` | — | 1.1.14 |
| `@netlify/types` | 2.3.0 | — |
| `@pkgjs/parseargs` | 0.11.0 | — |
| `@remix-run/router` | 1.23.4 | — |
| `@stablelib/base64` | 1.0.1 | — |
| `@standard-schema/utils` | — | 0.3.0 |
| `@typescript-eslint/eslint-plugin` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/parser` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/project-service` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/scope-manager` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/tsconfig-utils` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/type-utils` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/types` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/typescript-estree` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/utils` | 8.38.0 | 8.79.0 |
| `@typescript-eslint/visitor-keys` | 8.38.0 | 8.79.0 |
| `ajv` | 6.15.1 | 6.15.1, 8.21.0 |
| `ansi-regex` | 5.0.1, 6.1.0 | — |
| `ansi-styles` | 4.3.0, 6.2.1 | 4.3.0 |
| `balanced-match` | 1.0.2 | 1.0.2, 4.0.4 |
| `brace-expansion` | 1.1.22, 2.1.8 | 1.1.22, 5.1.6 |
| `cookie` | — | 1.1.1 |
| `cssesc` | 3.0.0 | — |
| `debug` | 4.3.7 | 4.4.3 |
| `eastasianwidth` | 0.2.0 | — |
| `emoji-regex` | 8.0.0, 9.2.2 | — |
| `esbuild` | 0.21.5, 0.25.0 | 0.25.12 |
| `eslint-visitor-keys` | 3.4.3, 4.2.1 | 3.4.3, 4.2.1, 5.0.1 |
| `fast-deep-equal` | 3.1.3 | 3.1.5 |
| `fast-sha256` | 1.3.0 | — |
| `fast-uri` | — | 3.1.9 |
| `fdir` | — | 6.5.0 |
| `foreground-child` | 3.3.0 | — |
| `glob` | 10.5.0 | — |
| `graphemer` | 1.4.0 | — |
| `ignore` | 5.3.2, 7.0.5 | 5.3.2, 7.0.18 |
| `is-fullwidth-code-point` | 3.0.0 | — |
| `jackspeak` | 3.4.3 | — |
| `json-schema-traverse` | 0.4.1 | 0.4.1, 1.0.0 |
| `lru-cache` | 10.4.3 | — |
| `minimatch` | 3.1.5, 9.0.9 | 11.0.29, 3.1.5 |
| `minipass` | 7.1.2 | — |
| `package-json-from-dist` | 1.0.1 | — |
| `path-scurry` | 1.11.1 | — |
| `picomatch` | 2.3.2 | 2.3.2, 4.0.7 |
| `postal-mime` | 2.7.6 | — |
| `postcss-selector-parser` | 6.0.10, 6.1.6 | 6.1.6 |
| `react-router` | 6.30.6 | 7.18.8 |
| `require-from-string` | — | 2.0.2 |
| `set-cookie-parser` | — | 2.7.3 |
| `signal-exit` | 4.1.0 | — |
| `standardwebhooks` | 1.1.1 | — |
| `string-width` | 4.2.3, 5.1.2 | — |
| `string-width-cjs` | 4.2.3 | — |
| `strip-ansi` | 6.0.1, 7.1.0 | — |
| `strip-ansi-cjs` | 6.0.1 | — |
| `sucrase` | 3.35.0 | 3.35.1 |
| `tinyglobby` | — | 0.2.17 |
| `ts-api-utils` | 2.1.0 | 2.5.1 |
| `wrap-ansi` | 8.1.0 | — |
| `wrap-ansi-cjs` | 7.0.0 | — |

### Retained direct packages

**Runtime**

`@radix-ui/react-accordion@1.2.11`, `@radix-ui/react-alert-dialog@1.1.14`, `@radix-ui/react-aspect-ratio@1.1.7`, `@radix-ui/react-avatar@1.1.10`, `@radix-ui/react-checkbox@1.3.2`, `@radix-ui/react-collapsible@1.1.11`, `@radix-ui/react-context-menu@2.2.15`, `@radix-ui/react-dialog@1.1.14`, `@radix-ui/react-dropdown-menu@2.1.15`, `@radix-ui/react-hover-card@1.1.14`, `@radix-ui/react-label@2.1.7`, `@radix-ui/react-menubar@1.1.15`, `@radix-ui/react-navigation-menu@1.2.13`, `@radix-ui/react-popover@1.1.14`, `@radix-ui/react-progress@1.1.7`, `@radix-ui/react-radio-group@1.3.7`, `@radix-ui/react-scroll-area@1.2.9`, `@radix-ui/react-select@2.2.5`, `@radix-ui/react-separator@1.1.7`, `@radix-ui/react-slider@1.3.5`, `@radix-ui/react-slot@1.2.3`, `@radix-ui/react-switch@1.2.5`, `@radix-ui/react-tabs@1.1.12`, `@radix-ui/react-toast@1.2.14`, `@radix-ui/react-toggle@1.1.9`, `@radix-ui/react-toggle-group@1.1.10`, `@radix-ui/react-tooltip@1.2.7`, `@supabase/supabase-js@2.101.1`, `@tanstack/react-query@5.83.0`, `class-variance-authority@0.7.1`, `clsx@2.1.1`, `cmdk@1.1.1`, `date-fns@3.6.0`, `embla-carousel-react@8.6.0`, `framer-motion@12.23.26`, `input-otp@1.4.2`, `lucide-react@0.462.0`, `next-themes@0.3.0`, `react@18.3.1`, `react-day-picker@8.10.1`, `react-dom@18.3.1`, `react-helmet-async@2.0.5`, `react-hook-form@7.61.1`, `react-resizable-panels@2.1.9`, `recharts@2.15.4`, `sonner@1.7.4`, `tailwind-merge@2.6.0`, `tailwindcss-animate@1.0.7`, `vaul@0.9.9`

**Development**

`@eslint/js@9.32.0`, `@types/node@22.16.5`, `@types/react@18.3.23`, `@types/react-dom@18.3.7`, `@vitejs/plugin-react-swc@3.11.0`, `autoprefixer@10.4.21`, `eslint@9.32.0`, `eslint-plugin-react-hooks@5.2.0`, `eslint-plugin-react-refresh@0.4.20`, `globals@14.0.0, 15.15.0`, `lovable-tagger@1.1.13`, `postcss@8.5.35`, `tailwindcss@3.4.17`, `typescript@5.8.3`

<details>
<summary>Unchanged transitive packages</summary>

`@alloc/quick-lru@5.2.0`, `@babel/runtime@7.28.2`, `@eslint/config-array@0.21.0`, `@eslint/config-helpers@0.3.0`, `@eslint/core@0.15.1`, `@eslint/eslintrc@3.3.1`, `@eslint/object-schema@2.1.6`, `@eslint/plugin-kit@0.3.4`, `@floating-ui/core@1.7.2`, `@floating-ui/dom@1.7.2`, `@floating-ui/react-dom@2.1.4`, `@floating-ui/utils@0.2.10`, `@humanfs/core@0.19.2`, `@humanfs/node@0.16.8`, `@humanfs/types@0.15.0`, `@humanwhocodes/module-importer@1.0.1`, `@humanwhocodes/retry@0.4.3`, `@jridgewell/gen-mapping@0.3.5`, `@jridgewell/resolve-uri@3.1.2`, `@jridgewell/set-array@1.2.1`, `@jridgewell/sourcemap-codec@1.5.0`, `@jridgewell/trace-mapping@0.3.25`, `@nodelib/fs.scandir@2.1.5`, `@nodelib/fs.stat@2.0.5`, `@nodelib/fs.walk@1.2.8`, `@radix-ui/number@1.1.1`, `@radix-ui/primitive@1.1.2`, `@radix-ui/react-arrow@1.1.7`, `@radix-ui/react-collection@1.1.7`, `@radix-ui/react-compose-refs@1.1.2`, `@radix-ui/react-context@1.1.2`, `@radix-ui/react-direction@1.1.1`, `@radix-ui/react-dismissable-layer@1.1.10`, `@radix-ui/react-focus-guards@1.1.2`, `@radix-ui/react-focus-scope@1.1.7`, `@radix-ui/react-id@1.1.1`, `@radix-ui/react-menu@2.1.15`, `@radix-ui/react-popper@1.2.7`, `@radix-ui/react-portal@1.1.9`, `@radix-ui/react-presence@1.1.4`, `@radix-ui/react-primitive@2.1.3`, `@radix-ui/react-roving-focus@1.1.10`, `@radix-ui/react-use-callback-ref@1.1.1`, `@radix-ui/react-use-controllable-state@1.2.2`, `@radix-ui/react-use-effect-event@0.0.2`, `@radix-ui/react-use-escape-keydown@1.1.1`, `@radix-ui/react-use-is-hydrated@0.1.0`, `@radix-ui/react-use-layout-effect@1.1.1`, `@radix-ui/react-use-previous@1.1.1`, `@radix-ui/react-use-rect@1.1.1`, `@radix-ui/react-use-size@1.1.1`, `@radix-ui/react-visually-hidden@1.2.3`, `@radix-ui/rect@1.1.1`, `@rolldown/pluginutils@1.0.0-beta.27`, `@rollup/rollup-android-arm-eabi@4.71.1`, `@rollup/rollup-android-arm64@4.71.1`, `@rollup/rollup-android-x64@4.71.1`, `@rollup/rollup-darwin-arm64@4.71.1`, `@rollup/rollup-darwin-x64@4.71.1`, `@rollup/rollup-freebsd-arm64@4.71.1`, `@rollup/rollup-freebsd-x64@4.71.1`, `@rollup/rollup-linux-arm-gnueabihf@4.71.1`, `@rollup/rollup-linux-arm-musleabihf@4.71.1`, `@rollup/rollup-linux-arm64-gnu@4.71.1`, `@rollup/rollup-linux-arm64-musl@4.71.1`, `@rollup/rollup-linux-loong64-gnu@4.71.1`, `@rollup/rollup-linux-loong64-musl@4.71.1`, `@rollup/rollup-linux-ppc64-gnu@4.71.1`, `@rollup/rollup-linux-ppc64-musl@4.71.1`, `@rollup/rollup-linux-riscv64-gnu@4.71.1`, `@rollup/rollup-linux-riscv64-musl@4.71.1`, `@rollup/rollup-linux-s390x-gnu@4.71.1`, `@rollup/rollup-linux-x64-gnu@4.71.1`, `@rollup/rollup-linux-x64-musl@4.71.1`, `@rollup/rollup-openbsd-x64@4.71.1`, `@rollup/rollup-openharmony-arm64@4.71.1`, `@rollup/rollup-win32-arm64-msvc@4.71.1`, `@rollup/rollup-win32-ia32-msvc@4.71.1`, `@rollup/rollup-win32-x64-gnu@4.71.1`, `@rollup/rollup-win32-x64-msvc@4.71.1`, `@supabase/auth-js@2.101.1`, `@supabase/functions-js@2.101.1`, `@supabase/phoenix@0.4.0`, `@supabase/postgrest-js@2.101.1`, `@supabase/realtime-js@2.101.1`, `@supabase/storage-js@2.101.1`, `@swc/core@1.13.2`, `@swc/core-darwin-arm64@1.13.2`, `@swc/core-darwin-x64@1.13.2`, `@swc/core-linux-arm-gnueabihf@1.13.2`, `@swc/core-linux-arm64-gnu@1.13.2`, `@swc/core-linux-arm64-musl@1.13.2`, `@swc/core-linux-x64-gnu@1.13.2`, `@swc/core-linux-x64-musl@1.13.2`, `@swc/core-win32-arm64-msvc@1.13.2`, `@swc/core-win32-ia32-msvc@1.13.2`, `@swc/core-win32-x64-msvc@1.13.2`, `@swc/counter@0.1.3`, `@swc/types@0.1.23`, `@tanstack/query-core@5.83.0`, `@types/d3-array@3.2.1`, `@types/d3-color@3.1.3`, `@types/d3-ease@3.0.2`, `@types/d3-interpolate@3.0.4`, `@types/d3-path@3.1.0`, `@types/d3-scale@4.0.8`, `@types/d3-shape@3.1.6`, `@types/d3-time@3.0.3`, `@types/d3-timer@3.0.2`, `@types/estree@1.0.11`, `@types/json-schema@7.0.15`, `@types/prop-types@15.7.13`, `@types/ws@8.18.1`, `acorn@8.15.0`, `acorn-jsx@5.3.2`, `any-promise@1.3.0`, `anymatch@3.1.3`, `arg@5.0.2`, `argparse@2.0.1`, `aria-hidden@1.2.4`, `baseline-browser-mapping@2.11.46`, `binary-extensions@2.3.0`, `braces@3.0.3`, `browserslist@4.30.0`, `callsites@3.1.0`, `camelcase-css@2.0.1`, `caniuse-lite@1.0.30001835`, `chalk@4.1.2`, `chokidar@3.6.0`, `color-convert@2.0.1`, `color-name@1.1.4`, `commander@4.1.1`, `concat-map@0.0.1`, `cross-spawn@7.1.2`, `csstype@3.1.3`, `d3-array@3.2.4`, `d3-color@3.1.0`, `d3-ease@3.0.1`, `d3-format@3.1.0`, `d3-interpolate@3.0.1`, `d3-path@3.1.0`, `d3-scale@4.0.2`, `d3-shape@3.2.0`, `d3-time@3.1.0`, `d3-time-format@4.1.0`, `d3-timer@3.0.1`, `decimal.js-light@2.5.1`, `deep-is@0.1.4`, `detect-node-es@1.1.0`, `didyoumean@1.2.2`, `dlv@1.1.3`, `dom-helpers@5.2.1`, `electron-to-chromium@1.5.515`, `embla-carousel@8.6.0`, `embla-carousel-reactive-utils@8.6.0`, `escalade@3.2.0`, `escape-string-regexp@4.0.0`, `eslint-scope@8.4.0`, `espree@10.4.0`, `esquery@1.6.0`, `esrecurse@4.3.0`, `estraverse@5.3.0`, `esutils@2.0.3`, `eventemitter3@4.0.7`, `fast-equals@5.2.2`, `fast-glob@3.3.2`, `fast-json-stable-stringify@2.1.0`, `fast-levenshtein@2.0.6`, `fastq@1.17.1`, `file-entry-cache@8.0.0`, `fill-range@7.1.1`, `find-up@5.0.0`, `flat-cache@4.0.1`, `flatted@3.6.1`, `fraction.js@4.3.7`, `fsevents@2.3.3`, `function-bind@1.1.2`, `get-nonce@1.0.1`, `glob-parent@5.1.2, 6.0.2`, `has-flag@4.0.0`, `hasown@2.0.2`, `iceberg-js@0.8.1`, `import-fresh@3.3.1`, `imurmurhash@0.1.4`, `internmap@2.0.3`, `invariant@2.2.4`, `is-binary-path@2.1.0`, `is-core-module@2.15.1`, `is-extglob@2.1.1`, `is-glob@4.0.3`, `is-number@7.0.0`, `isexe@2.0.0`, `jiti@1.21.6`, `js-tokens@4.0.0`, `js-yaml@4.3.3`, `json-buffer@3.0.1`, `json-stable-stringify-without-jsonify@1.0.1`, `keyv@4.5.4`, `levn@0.4.1`, `lilconfig@3.1.3`, `lines-and-columns@1.2.4`, `locate-path@6.0.0`, `lodash@4.18.1`, `lodash.merge@4.6.2`, `loose-envify@1.4.0`, `merge2@1.4.1`, `micromatch@4.0.8`, `motion-dom@12.23.23`, `motion-utils@12.23.6`, `ms@2.1.3`, `mz@2.7.0`, `nanoid@3.3.20`, `natural-compare@1.4.0`, `node-releases@2.0.71`, `normalize-path@3.0.0`, `normalize-range@0.1.2`, `object-assign@4.1.1`, `object-hash@3.0.0`, `optionator@0.9.4`, `p-limit@3.1.0`, `p-locate@5.0.0`, `parent-module@1.0.1`, `path-exists@4.0.0`, `path-key@3.1.1`, `path-parse@1.0.7`, `picocolors@1.1.1`, `pify@2.3.0`, `pirates@4.0.6`, `postcss-import@15.1.0`, `postcss-js@4.0.1`, `postcss-load-config@4.0.2`, `postcss-nested@6.2.0`, `postcss-value-parser@4.2.0`, `prelude-ls@1.2.1`, `prop-types@15.8.1`, `punycode@2.3.1`, `queue-microtask@1.2.3`, `react-fast-compare@3.2.2`, `react-is@16.13.1, 18.3.1`, `react-remove-scroll@2.7.1`, `react-remove-scroll-bar@2.3.8`, `react-smooth@4.0.4`, `react-style-singleton@2.2.3`, `react-transition-group@4.4.5`, `read-cache@1.0.0`, `readdirp@3.6.0`, `recharts-scale@0.4.5`, `resolve@1.22.8`, `resolve-from@4.0.0`, `reusify@1.0.4`, `rollup@4.71.1`, `run-parallel@1.2.0`, `scheduler@0.23.2`, `semver@7.8.6`, `shallowequal@1.1.0`, `shebang-command@2.0.0`, `shebang-regex@3.0.0`, `source-map-js@1.3.0`, `strip-json-comments@3.1.1`, `supports-color@7.2.0`, `supports-preserve-symlinks-flag@1.0.0`, `thenify@3.3.1`, `thenify-all@1.6.0`, `tiny-invariant@1.3.3`, `to-regex-range@5.0.1`, `ts-interface-checker@0.1.13`, `tslib@2.8.1`, `type-check@0.4.0`, `undici-types@6.21.0`, `update-browserslist-db@1.4.1`, `uri-js@4.4.1`, `use-callback-ref@1.3.3`, `use-sidecar@1.1.3`, `use-sync-external-store@1.5.0`, `util-deprecate@1.0.2`, `victory-vendor@36.9.2`, `which@2.0.2`, `word-wrap@1.2.5`, `ws@8.23.4`, `yaml@2.9.1`, `yocto-queue@0.1.0`

</details>
