# Serenity Wedding Films | Cloudflare Pages migration

**Release decision: ready to request a temporary, isolated Pages deployment. Production cutover is blocked.** No deployment, Git publication, DNS work, external account changes or database writes took place. The local Pages emulator failed the strict release check for two security headers and both MP4 byte ranges. The new remote gate must pass on a real Pages URL before a cutover decision.

## 1. Revision and scope

The local serenity-showcase worktree is on `cloudflare-migration` at `e3513ff`. This ID identifies the base **only**. The release includes uncommitted edits and new files. A Git-connected build cannot see those edits yet. No scope-specific AGENTS.md was present in the project. I verified the branch, remote, ignored local env file, lock, previous dependency and application changes and tracked MP4s. The shared production checkout was outside this work.

**Inspected** Git status and diffs, existing verification report and dependency tree, README, package manifests and both lockfiles, ESLint, TypeScript and Vite config, `index.html`, `public/`, `dist/`, the hosting workflow, `src/App.tsx`, `AnimatedRoutes`, page metadata and hooks, public pages, default content, booking handler, video players, portfolio images, CMS services, Supabase client, auth provider, admin login and guards, and `supabase/migrations/001_content_schema.sql`.

### New files including this report
`.github/workflows/validate-pages.yml`, `.node-version`, `CLOUDFLARE_MIGRATION_REPORT.md`, `public/_headers`, `scripts/check-cms.mjs`, `scripts/check-config.mjs`, `scripts/check-dist.mjs`, `scripts/check-pages.mjs`, `scripts/prebuild.mjs`, `scripts/public-env.mjs`, `scripts/routes.mjs`, `scripts/smoke.mjs`, `scripts/videos.mjs`, `src/lib/supabaseConfig.mjs`

### Updated in this pass
`.gitignore` protects environment and local test data. ESLint skips scratch output and macOS metadata. `package.json` and `package-lock.json` add the validation commands and Playwright Core 1.66.1 as a development dependency. The previous lockfile inventory below predates this addition. `src/lib/supabase.ts` guards initialization. `index.html`, `src/components/SeoTags.tsx` and `src/content/defaults/seo.ts` fix duplicate descriptions and canonical tags and the homepage URL inherited by deep links. React Helmet now manages the fallback tags. CMS overrides retain priority. The FTP job in `.github/workflows/deploy.yml` has an explicit ref guard and preserves the Apache output when built on its own branch.

### Earlier edits retained
The existing package changes, macOS exclusions, dependency report, and `src/components/BookingForm.tsx`, `src/components/Portfolio.tsx`, `src/components/admin/forms/SectionFormCard.tsx`, `src/components/ui/VideoBackground.tsx`, `src/pages/admin/AdminHomePage.tsx`, `src/pages/admin/AdminPortfolioPage.tsx`, `src/pages/admin/AdminServicesPage.tsx`, `src/pages/admin/AdminSitePage.tsx`, `src/pages/admin/AdminTestimonialsPage.tsx`, `src/services/content/portfolioService.ts`, `src/services/content/sectionsService.ts`, `src/services/content/servicesService.ts`, `src/services/content/testimonialsService.ts` were present before this phase. Review and include those changes together with the new files when approving the revision. No video or design asset changed.

## 2. Pages build and security

- Node 22.22.3, npm and the committed `package-lock.json`. The native Pages build command is `npm run build`, with repository root as the working directory and `dist` as output. Set `SKIP_DEPENDENCY_INSTALL=1` on Pages. The Pages prebuild then runs a strict npm clean install, avoiding competition from the existing Bun lockfile. It compares the Pages commit SHA to HEAD when present. Local and GitHub builds install explicitly.
- React BrowserRouter handles the five public documents, eight admin paths and the unknown path. No root `404.html` or catch-all redirect. A missing URL gets the SPA document with HTTP 200 followed by the React 404 view. This is a client-side soft 404. A request for a missing asset may also return HTML. The checks verify MIME types and bytes of real files. See [Pages SPA behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/).
- `public/_headers` sets nosniff, same-origin framing, strict cross-origin referrers and restricted camera/microphone/geolocation. The referrer policy permits YouTube player identification. The entry document revalidates, Vite-hashed assets get a year, videos get one hour and fonts one day. Admin documents use no-store and noindex. `PAGES_STAGING=1` adds site-wide noindex to the generated headers. Static cache rules confer no protection on API data. [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/)
- Origins include the site, Supabase project REST and auth, YouTube privacy-enhanced embeds and thumbnails, Google video, fonts.googleapis.com and fonts.gstatic.com, the two Vidflow endpoints and CMS image origins. External links also include WhatsApp, social sites and email. A restrictive CSP awaits a complete media playback and CMS origin test, including dynamic origins and inline styles. [YouTube embed requirements](https://developers.google.com/youtube/terms/required-minimum-functionality)
- `public/.htaccess` stays available to Apache. Build preparation strips it from Pages output along with setup notes and validated macOS metadata. The artifact check rejects hidden paths, symlinks, unknown files, unversioned immutable assets, maps, development files, oversize assets and common secret formats. It checks for exactly the approved public configuration in the JS and both source hashes. Pattern scans have limited coverage. The local env file is ignored and untracked. Only the two named Vite public inputs are allowed. [Vite environment exposure](https://vite.dev/guide/env-and-mode)
- The new workflow validates the migration branch on push or an eligible manual run with read-only repository permissions and pinned actions. No Cloudflare deploy action or token. The existing Namecheap action accepts pushes only on `latest-version`. It still uses FTP and a destructive clean-slate setting. Keep that branch frozen for this migration. Changing this worktree has no effect on the current live workflow until separately approved and merged.

## 3. Video and media evidence

The release gate re-hashed the two tracked originals and the built assets against pinned SHA-256 values. A separate comparison against the Git blobs confirmed identical bytes. The values below are path, byte count and SHA-256.

```text
/videos/hero-background.mp4 17304714 1a77da6d080d1da1c0b078888f54a7388187f34d426dfbbe6dcd5ca437de8ef3
/videos/portfolio-hero.mp4 18435138 06cdfdd34305e9efe4d02f8aa2e7b634a3e700a9d88d6196704f4725a68aae62
```

Both files fit the [25 MiB Pages limit](https://developers.cloudflare.com/pages/platform/limits/). The staged build contains 53 files and the largest is 18,435,138 bytes. No transcoding, resizing, compression or substitution took place.

- The active homepage HeroSection and portfolio use these MP4s. The enabled CMS section rows supply YouTube links. The build uses its local background defaults in the absence of overrides. `npm run check:cms` guards these paths. The separate, unmounted `src/components/Hero.tsx` still references the external Vidflow MP4 and poster. Both responded to HTTP HEAD with 200, the video advertised byte support and 103,364,609 bytes. It remains remote. Reference health and local playback are different checks.
- CMS media includes YouTube and Imgur. The existing category fix maps the three legacy Imgur images to local JPEGs. Bundled logos, images and both local fonts loaded. The production social image responded with 200 and matched the bundled JPEG exactly. No current video was identified as dependent on Namecheap. Hidden records, future overrides and hosting-account-only files remain outside the public read audit.
- Chrome using the production preview on `localhost` decoded both MP4s at 1920×1080 on desktop and mobile emulation. The smoke test verifies playback advancing, autoplay, inline, muted, cover sizing, seeking and an actual loop transition. Vite preview returned 206 and the correct first 1,024 bytes for each range request.
- Wrangler 4.177.0 in local Pages mode returned complete files with correct MIME and hashes, chunked without a length. Both requests for the first 1,024 bytes returned 200 and the entire file. Chrome failed to start these videos through this local emulator. Require the real Pages edge to pass full hashes, lengths, ranges and browser playback. If it fails, pause and verify the asset-serving configuration and response headers. Keep the original files intact. The remote validation command downloads about 34 MiB per full test pass before browser checks.
- Four home YouTube players returned OK on the new localhost build. Earlier testing of this same migration found 19 of 22 distinct IDs available via localhost and seven via the numeric loopback host. Three public records referenced private videos. Review the affected portfolio and testimonial records with the owner. No privacy settings changed. The affected IDs from the public preview are listed below. Full remote film playback, audio, seeking, fullscreen, signed-out regional behavior and real iOS Safari need manual verification over staging HTTPS. Browser automation blocks external players during routine smoke checks.

| Public entry | YouTube ID |
| --- | --- |
| Portfolio, Bhanusha & Janith | `gINkgjJelU4` |
| Testimonials, Vishudi & Bhashitha | `TDn7u81K-jU` |
| Testimonials, Nilmi & Tharindu | `fSSQLuejmzg` |

## 4. Supabase and application review

The existing project was accessed by anonymous public reads only. Enabled site sections 3, portfolio categories 3, published films 13, published testimonials 8. Site settings and page metadata each returned zero visible rows so local defaults apply. The anonymous admin query returned zero visible rows. These counts reflect anonymous access at test time.

Both required settings were present in ignored `.env.local`. This pass also ran the anonymous read probe. The URL matched the hosted project format. The anon token's role, project and expiry passed structural checks. Anon or publishable browser keys are exposed to clients by design. Keep service-role, secret, database, FTP, SMTP and personal credentials out of all Vite settings and frontend builds. Signature validation and database permissions belong to Supabase. A syntactically plausible but revoked key requires a real public read to detect. [Supabase keys](https://supabase.com/docs/guides/api/api-keys)

The migration SQL enables RLS on eleven tables. Management policies use an active user ID matching `auth.uid()` via a security-definer function with a fixed search path. The browser checks the same active membership. The stored role by itself does not subdivide permissions in this schema. Review the actual live policies, especially public settings and page metadata, with the project owner. The local SQL and anonymous results cannot establish every live grant. No SQL, role or auth redirect settings were changed. Use a dedicated authorized test identity for authenticated checks in a later approved session. [RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)

**Existing booking issue.** The inquiry handler in `src/components/BookingForm.tsx` waits for a timer and displays success with no delivery or persistence. A green form test only confirms validation and UI state. Resolve this separately or obtain explicit acceptance before sending customers to a new production origin.

## 5. Results and release gates

| Local check | Evidence |
| --- | --- |
| `npm ci --strict-peer-deps`, `npm ls --all` | Passed. Clean installation and resolved peer tree. Node v22.22.3, npm 10.9.8. |
| `npm audit`, `npm audit --omit=dev` | Both returned zero findings. |
| `npm run lint`, app and Node TypeScript checks, `git diff --check` | Passed, zero errors and nine existing Fast Refresh warnings. |
| `npm run build`, `npm run check:dist` | Passed in ordinary and staging builds. Simulated the Pages clean install switch. Existing Zod comment and large chunk warnings remain. |
| Configuration and security | Missing URL, missing key, malformed key, invalid host and extra Vite setting rejected. Privileged role, mismatched project and expired claims rejected. Isolated builds with missing or malformed inputs showed the public fallback and closed admin area with zero auth or REST calls. A simulated browser read failure produced the portfolio fallback and protected admin. No release contains an env file, privileged key detected by the scan, dev sources, AppleDouble, Apache config or source maps. |
| `npm run check:release`, `npm run check:cms` | Passed. Production Chrome on desktop and phone emulation visited all public routes and all admin routes. Desktop and mobile navigation, hard reload, the 404 view, anonymous redirects to login and public read responses passed. The test intercepts writes. No credentials submitted. |
| Rendered inspection | Desktop and mobile portfolio screenshots reviewed. Logo and category images decoded, fonts loaded, no horizontal overflow. The contact page displayed seven invalid fields on empty submission. Public titles, descriptions, Open Graph tags and canonical paths verified after hydration. Static crawlers can still see the common index.html metadata before JS runs. |
| Local Pages emulation | All 14 entries served the same app shell and current JS revision. Index and admin cache behavior, noindex, nosniff, referrer policy, hashed JS, social image and local font passed. The strict Pages check exited 1 when run with the local emulator flag. Both full downloads and all three sample static assets matched the build. The emulator omitted SAMEORIGIN and Permissions-Policy and failed both MP4 size/range checks. Real edge results remain unknown. |
| Pending | No live deployment. GitHub-hosted validation, Pages build and HTTP checks, real device tests, YouTube end-to-end playback, admin session/role flows, preview isolation and an authorized CMS edit round trip remain outstanding. |

## Local Pages reproduction

Use an isolated test shell inside the worktree after the staging build. The emulator does not deploy the site. A separate loopback port avoids interfering with any existing preview.

```sh
npx --yes wrangler@4.177.0 pages dev dist --ip 127.0.0.1 --port 4189
# In a second terminal at the same project root
npm run check:pages -- http://127.0.0.1:4189 --emulator
```

Keep the strict checks enabled. An HTTP 200 for a byte range or a missing frame or permissions header fails this check by design. Vite preview exercises actual decoding and seeking. The Pages emulator exercises SPA fallback, header parsing and uploaded file bytes. Neither is a deployed Cloudflare edge.

## 6. GitHub and Cloudflare runbook

1. Review the migration diff and untracked files. Get separate approval before committing or pushing. Keep `latest-version` untouched. Confirm the user-approved repository against `git remote get-url origin` and confirm Cloudflare Git integration is authorized for that repository only.
2. Before a reviewed push, set the two existing GitHub Actions secrets on the repository, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Supply only browser-safe values from the existing project. Require review of workflow changes. Never print or paste the values into commands. The validation workflow reads live public data. The hosted runner needs Google Chrome with MP4 support.
3. In the worktree root, use the Node version in `.node-version`, npm, Google Chrome and ignored environment configuration. Run this local staging rehearsal. The git revision alone cannot identify uncommitted work.

```sh
git branch --show-current
git status --short --branch
git rev-parse HEAD
git check-ignore -v .env.local
git ls-files -- .env.local
npm ci --strict-peer-deps
PAGES_STAGING=1 npm run check:release
npm run check:cms
git diff --check
```

4. After approval, publish only the reviewed migration commit and wait for the GitHub validation of its exact SHA. For the first temporary deployment, connect GitHub via Cloudflare Workers & Pages → Create application → Pages → Import existing Git repository. Use this repository, root directory, branch `cloudflare-migration` as the production branch **of the isolated staging project only**, automatic preview branches disabled, no custom domain and no DNS changes. Keep production auto-builds disabled between approved tests. Use one integration only. Do not create a direct-upload or second deployment workflow. The Pages production slot is public on pages.dev. Set the environment before the first build, and keep unaudited commits away from the branch. [Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) · [Branch controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)
5. Set the Pages build system to v3, framework Vite, build command `npm run build`, output `dist`, `NODE_VERSION` from `.node-version`, `SKIP_DEPENDENCY_INSTALL=1`, `PAGES_STAGING=1` and the two exact Supabase names above. Leave `KEEP_APACHE_CONFIG` unset. Set these values explicitly for any approved preview environment too. The build validates settings before bundling, logs the checked Git SHA and checks the output. Confirm the installation and SHA in the Pages log. Keep untrusted pull requests disabled. If previews are later enabled, allow only trusted review branches and configure Access before sharing. Noindex is not access control. [Build image](https://developers.cloudflare.com/pages/configuration/build-image/) · [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Preview deployment controls](https://developers.cloudflare.com/pages/configuration/preview-deployments/)
6. After the owner authorizes the temporary deployment, use the exact immutable deployment URL shown by Pages. Use the same commit, public configuration and pinned toolchain to produce local dist. Run the checks below. The public URL probes reject redirects, including an Access login page. For a protected preview run from an approved authenticated test environment and keep Access in place.

```sh
git rev-parse HEAD
git status --porcelain
# Replace the example below with the exact approved HTTPS origin, without a trailing slash.
PAGES_ORIGIN="https://REPLACE-WITH-APPROVED-HASH.PROJECT.pages.dev"
npm run check:pages -- "$PAGES_ORIGIN"
npm run smoke -- "$PAGES_ORIGIN"
curl -fsSI "$PAGES_ORIGIN/admin/seo"
for video in hero-background portfolio-hero
do
  curl -fsSI "$PAGES_ORIGIN/videos/$video.mp4"
  curl -fsS -D - -o /dev/null -H 'Range: bytes=0-1023' "$PAGES_ORIGIN/videos/$video.mp4"
done
```

7. Require HTTP 200 for the complete MP4, video/mp4, full length and SHA-256 match, then 206, exact Content-Range and matching first 1,024 bytes. Check the response on a cold request and after caching, then seek near the end in Chrome and iOS Safari. Test X-Frame-Options, Permissions-Policy, cache policy and noindex. Verify all protected routes with an approved isolated account, RLS, mobile navigation, YouTube embeds, thumbnail failures and booking expectations. If staging uses different Supabase settings, rebuild locally with those approved public variables for the hashed entry comparison. Check the staging branch and CI SHA against the Pages deployment SHA. A different SHA, missing policy, auth failure or changed video blocks promotion.
8. Production requires separate authorization. Keep a verified recoverable backup of the origin and a written DNS record inventory. Review old FTP triggers and avoid a merge into `latest-version` during testing. Remove the staging-only flag for a production build, use `npm run check:pages -- "$PAGES_ORIGIN" --production` against its Pages domain, verify that public pages are indexable and admin remains noindex. Verify canonical URLs, custom-domain HTTPS, OAuth redirects and actual mail delivery expectations before any traffic cutover.

## 7. Rollback

For a failed temporary build, stop automatic builds, keep the old host serving traffic and reject the candidate. For an already serving Pages project, choose Deployments → last known successful production SHA → Rollback to this deployment, then repeat the routing, admin, content and video checks. Preview deployments cannot serve as production rollback targets. If a future approved cutover requires reversing DNS, use the pre-cutover recorded values and TTLs under the owner's change approval. Preserve Supabase content and access policies. A frontend rollback cannot undo data changes. [Cloudflare rollback instructions](https://developers.cloudflare.com/pages/configuration/rollbacks/)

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
