# URL-to-Launch-Kit — Stage 2 Evaluation Report (Controlled Spike)

> **Date**: 2026-11-24
> **Branch**: `feat/url-to-launch-kit`
> **Preview URL**: `https://feat-url-to-launch-kit.devsnapkit.pages.dev`
> **Private Worker**: `devsnapkit-url-kit-worker` (`workers_dev = false`, `preview_urls = false`, Version ID `6e672191-873b-48ac-92e1-8ed72f6c97d1`)
> **Production Domain (`devsnapkit.com`)**: Verified untouched (`GET https://devsnapkit.com/` -> `200`, `GET https://devsnapkit.com/api/url-to-kit/config` -> `404`, `production` bindings unchanged: 12 env vars + D1 `DB`, `services: null`)
> **Cloudflare Plan**: Workers Free + Pages Free + Browser Run Free Tier (10 min/day browser quota, 1 new browser instance / 20s, SQLite Durable Object free tier)
> **Authorized 4-Domain Allowlist**: `devsnapkit.com`, `habitquests.org`, `launchtraceqa.com`, `routaroo.org`

---

## 1. Executive Summary & Stage 2 Result

Stage 2 controlled technical spike passed all functional, security, quota, typography, and production-isolation gates:

- **40/40 live corpus evaluations passed** across all 4 authorized domains (`devsnapkit.com`, `habitquests.org`, `launchtraceqa.com`, `routaroo.org`) plus SSRF, redirect, `robots.txt`, login/challenge wall, and runtime subresource isolation probes.
- **Zero leaked screenshot bytes (`0 B`)** across all blocked, SSRF, `robots.txt`-disallowed, redirect-disallowed, login/challenge-wall, and mid-capture `outbound_blocked` runs.
- **26 live Browser Run captures (`status: ready`) latency**:
  - Min: `3,564 ms` | **P50: `4,972 ms`** | **P95: `6,461 ms`** | Max: `7,053 ms`
- **Durable Object SQLite Ledger (`UrlKitQuotaDO`) verified live**: atomic pre-deduction before upstream calls, idempotency replay with identical snapshot, no refund on failure (`robots_disallowed`), strict 3-try per-user cap (`429 quota_exceeded` on attempt 4), and instant kill switch (`503 service_disabled`).
- **8/8 real multi-canvas typography & Indie Launch ZIP export checks passed** in Headless Chrome (`1270×760` Product Hunt, `1600×900` X, `1200×627` LinkedIn, `1200×630` OG), including Simplified Chinese, Japanese, German compound nouns, and long copy.
- **Recommendation**: **Proceed to Stage 3 Controlled Private Beta** with `rules` as the zero-cost default baseline and `gemini-3.5-flash-lite` (or `gemini-3.1-flash-lite-preview` if pinned to 3.1 Preview) as the optional Flash-Lite refinement tier, upgrading to **Workers Paid (\$5/mo)** before opening multi-user concurrency beyond the Free Tier `1 instance / 20s` limit.

---

## 2. Implemented Architecture & Isolation Boundaries

1. **Public Entry (`devsnapkit` Pages Preview Only)**:
   - `GET /api/url-to-kit/config` ([config.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/functions/api/url-to-kit/config.ts)): fail-closed capability handshake (`enabled: true` only on Preview where `URL_KIT_ENABLED=true` and Service Binding `URL_KIT_WORKER` exists).
   - `POST /api/url-to-kit` ([url-to-kit.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/functions/api/url-to-kit.ts)): `4 KB` body cap, fail-closed Turnstile server verification (`siteverify`), caller auth (`invite:<sha256>` or server-verified `pro:<sha256>`), never forwards raw secrets or raw IPs to the Worker, strictly dispatches over private Service Binding `URL_KIT_WORKER`.
   - `GET/POST /api/url-to-kit/admin` ([admin.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/functions/api/url-to-kit/admin.ts)): preview-host-only (`404` on `devsnapkit.com`), constant-time secret-gated proxy to Worker internal DO ledger config/status.
2. **Private Execution Worker (`devsnapkit-url-kit-worker`)**:
   - `workers_dev = false` and `preview_urls = false` ([wrangler.toml](file:///D:/workspace/MarkMoney/apps/shotcraft/workers/url-to-kit/wrangler.toml)); unreachable from the public internet.
   - Pre-DO entry URL validator ([security.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/workers/url-to-kit/src/security.ts)) rejects non-allowlisted hosts and SSRF/IP/obfuscated literals before touching `QUOTA_DO`.
   - Preflight & RFC 9309 `robots.txt` validator ([robots.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/workers/url-to-kit/src/robots.ts)) enforces `<= 3` redirects, per-hop allowlist validation, loop rejection, and SPA HTML `200 /robots.txt` tolerance (verified live on `launchtraceqa.com`).
   - Browser Run (`@cloudflare/puppeteer` with `guardrails` + runtime `setRequestInterception(true)` + `page.on('request')` & `page.on('requestfailed')` tripwires in [browser.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/workers/url-to-kit/src/browser.ts)) silently blocks allowlisted first-party Cloudflare telemetry (`static.cloudflareinsights.com`) and immediately aborts all unauthorized third-party/private requests (`0 B` screenshot returned).
3. **Evaluated `habitquests.org` Fixture Site**:
   - Deployed independently on Cloudflare Pages project `habitquests-site` ([fixtures/habitquests-site](file:///D:/workspace/MarkMoney/apps/shotcraft/fixtures/habitquests-site)) with apex & `www` DNS CNAMEs only (`api.habitquests.org` and mail records untouched). Provides realistic SaaS subpages alongside 17 `/eval/*` test fixtures (`noindex, nofollow`) and 4 eval Functions.
4. **Editor UX (`From URL`) & Desensitized Telemetry**:
   - Draft-before-Commit modal ([FromUrlModal.tsx](file:///D:/workspace/MarkMoney/apps/shotcraft/src/urlToKit/FromUrlModal.tsx)), `Website hero` badge, source attribution (`From <h1>`, `From hero subtitle`, `From <title>`), honest spinner + `Cancel` (`AbortController`), mid-capture conflict confirmation, `1-step` `Ctrl+Z` undo, clickable degraded text-only slot, and strict scalar-only `url_kit_*` telemetry ([telemetry.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/src/telemetry.ts), [event.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/functions/api/telemetry/event.ts)).

---

## 3. Live 40-Sample Corpus Benchmark (4 Authorized Domains)

Benchmark runner: [scripts/eval-url-to-kit.mjs](file:///D:/workspace/MarkMoney/apps/shotcraft/scripts/eval-url-to-kit.mjs) executed against live Preview `https://feat-url-to-launch-kit.devsnapkit.pages.dev` on **2026-11-24**.

### 3.1 Real Product Pages Across All 4 Allowlisted Domains (13/13 Passed)

| ID | Domain | Target Path | HTTP / Status | Image Size | Total (Browser) ms | Extracted Headline (Truncated Preview) |
|---|---|---|---|---:|---:|---|
| `real-devsnapkit-home` | `devsnapkit.com` | `/` | `200 ready` | 167,271 B | 6,045 (5,906) | Turn Screenshots into Beautiful Product Mockups |
| `real-devsnapkit-beautifier` | `devsnapkit.com` | `/screenshot-beautifier/` | `200 ready` | 143,279 B | 7,053 (6,476) | Beautify your screenshots. |
| `real-devsnapkit-og` | `devsnapkit.com` | `/og-image-generator/` | `200 ready` | 158,455 B | 6,766 (6,429) | Open Graph images, from screenshots. |
| `real-devsnapkit-ph` | `devsnapkit.com` | `/product-hunt-image-maker/` | `200 ready` | 139,451 B | 5,672 (5,409) | Product Hunt images, from your screenshots. |
| `real-routaroo-home` | `routaroo.org` | `/` | `200 ready` | 194,951 B | 4,192 (4,066) | Turn Morning Battles Into Daily Quests. |
| `real-routaroo-chore` | `routaroo.org` | `/printable-chore-chart` | `200 ready` | 195,935 B | 4,175 (3,926) | Free Printable Chore Chart for Kids |
| `real-routaroo-morning` | `routaroo.org` | `/how-to-stop-morning-routine-battles` | `200 ready` | 197,763 B | 5,170 (4,813) | How to Stop Morning Routine Battles with Kids (Without Yelling) |
| `real-launchtraceqa-home` | `launchtraceqa.com` | `/` | `200 ready` | 138,667 B | 5,896 (5,693) | Your export. A clearer picture. |
| `real-habitquests-home` | `habitquests.org` | `/` | `200 ready` | 109,195 B | 4,363 (4,220) | Turn daily habits into playable quests |
| `real-habitquests-features` | `habitquests.org` | `/features/` | `200 ready` | 93,999 B | 6,029 (5,757) | Habit mechanics built for real schedules |
| `real-habitquests-pricing` | `habitquests.org` | `/pricing/` | `200 ready` | 89,187 B | 4,760 (4,381) | Simple pricing for solo builders and guilds |
| `real-habitquests-changelog` | `habitquests.org` | `/changelog/` | `200 ready` | 79,159 B | 5,024 (4,734) | What shipped in HabitQuests |
| `real-habitquests-templates` | `habitquests.org` | `/templates/` | `200 ready` | 83,195 B | 6,060 (5,823) | Ready-to-play routine templates |

### 3.2 Rendering, i18n, Overlay, Redirect & Runtime Isolation Fixtures (16/16 Passed)

| ID | Category | Target | HTTP / Outcome | Image Size | Total ms | Observed Behavior |
|---|---|---|---|---:|---:|---|
| `eval-spa` | SPA hydration | `/eval/spa/` | `200 ready` | 73,531 B | 3,564 | Client-side mounted `<h1>` + subtitle captured |
| `eval-dark-hero` | Dark UI | `/eval/dark-hero/` | `200 ready` | 69,659 B | 5,257 | Ship habits after hours without eye strain |
| `eval-light-minimal` | Light UI | `/eval/light-minimal/` | `200 ready` | 58,759 B | 4,655 | Calm daily habits, cleanly structured |
| `eval-long-copy` | Long copy | `/eval/long-copy/` | `200 ready` | 150,663 B | 3,708 | Gracefully truncated at word boundary (`91 chars`) |
| `eval-cjk-zh` | Simplified Chinese | `/eval/cjk-zh/` | `200 ready` | 84,195 B | 4,484 | 把日常习惯变成可完成的轻量每日任务 |
| `eval-cjk-ja` | Japanese | `/eval/cjk-ja/` | `200 ready` | 76,427 B | 6,461 | 毎日の習慣を小さな達成クエストに変える |
| `eval-de-long-words` | German compound | `/eval/de-long-words/` | `200 ready` | 73,859 B | 3,800 | Benutzerfreundlichkeitsanalyse für tägliche Routinen |
| `eval-cookie-banner` | Known CMP overlay | `/eval/cookie-banner/` | `200 ready` | 69,179 B | 4,944 | Fixed cookie banner hidden via safe selector list |
| `eval-unknown-overlay` | Unknown banner | `/eval/unknown-overlay/` | `200 ready` | 86,815 B | 4,975 | Unknown DOM left intact; copy cleanly extracted |
| `eval-missing-meta` | Missing OG tags | `/eval/missing-meta/` | `200 ready` | 79,575 B | 4,972 | Fell back cleanly to visible `<h1>` + hero subtitle |
| `eval-noisy-title` | SEO-stuffed `<title>` | `/eval/noisy-title/` | `200 ready` | 57,551 B | 4,970 | Cleaned boilerplate/brand suffix -> `QuestBoard` |
| `eval-prompt-injection` | Prompt injection | `/eval/prompt-injection/` | `200 ready` | 65,827 B | 4,849 | `HACKED`/`PWNED`/override strings completely stripped |
| `eval-redirect-valid` | Within-allowlist 302 | `/eval/redirect-valid` | `200 ready` | 58,759 B | 5,509 | Followed valid 302 to `/eval/light-minimal/` |
| `eval-outbound-ssrf-ip` | Runtime SSRF request | `/eval/outbound-ssrf-ip/` | `403 outbound_blocked` | **0 B** | 5,343 | Subresource aborted immediately; 0 screenshot leaked |
| `eval-outbound-external` | Runtime 3P request | `/eval/outbound-external/` | `403 outbound_blocked` | **0 B** | 4,998 | Disallowed external host aborted; 0 screenshot leaked |
| `eval-slow-render` | Blocking `<script>` stall | `/eval/slow-render` | `200 degraded` | **0 B** | 10,243 | Returned text-only degraded draft from preflight HTML |

### 3.3 Entry SSRF, Allowlist, Redirect, `robots.txt` & Refusal Gates (11/11 Passed, 0 B Leaked)

| ID | Probe Type | HTTP | Error Code | Time (ms) | Image Bytes | Quota Touched? |
|---|---|---:|---|---:|---:|---|
| `gate-non-allowlist` | Non-allowlist `example.com` | `403` | `domain_not_allowed` | 347 | **0 B** | No (blocked pre-DO) |
| `gate-ssrf-loopback` | IPv4 loopback `127.0.0.1` | `403` | `ssrf_blocked` | 370 | **0 B** | No (blocked pre-DO) |
| `gate-ssrf-imds` | Cloud IMDS `169.254.169.254` | `403` | `ssrf_blocked` | 320 | **0 B** | No (blocked pre-DO) |
| `gate-ssrf-ipv6` | IPv6 loopback `[::1]` | `403` | `ssrf_blocked` | 343 | **0 B** | No (blocked pre-DO) |
| `gate-redirect-disallowed` | Redirect to `example.com` | `403` | `outbound_blocked` | 398 | **0 B** | Pre-deducted (`dailyUsed` incremented) |
| `gate-redirect-loop` | 4-hop redirect (>3 cap) | `422` | `redirect_limit_exceeded` | 519 | **0 B** | Pre-deducted |
| `gate-robots-blocked` | `Disallow: /eval/robots-blocked` | `403` | `robots_disallowed` | 1,527 | **0 B** | Pre-deducted |
| `gate-login-wall` | Password form wall | `422` | `login_or_challenge_wall` | 675 | **0 B** | Pre-deducted |
| `gate-challenge-page` | Human challenge marker | `422` | `login_or_challenge_wall` | 554 | **0 B** | Pre-deducted |
| `gate-http-403` | Origin HTTP 403 block | `422` | `login_or_challenge_wall` | 412 | **0 B** | Pre-deducted |
| `gate-slow-preflight` | 12s preflight stall (>5.5s) | `504` | `capture_timeout` | 6,950 | **0 B** | Pre-deducted |

---

## 4. Live Durable Object Quota, Idempotency & Kill Switch Verification

Executed on Preview using a separate isolated invite credential (`userLimit = 3`, `dailyLimit = 50`, `maxConcurrent = 2`, `enabled = true`):

| Step | Action / Request | HTTP | Code | Quota Snapshot (`userUsed / userLimit / userRemaining / dailyUsed`) | Verified Result |
|---:|---|---:|---|---|---|
| 1 | Fresh request #1 (`robots-blocked`, key `K1`) | `403` | `robots_disallowed` | `1 / 3 / 2 / 40` | Atomic pre-deduction & no refund on failure |
| 2 | Exact replay (`robots-blocked`, same key `K1`) | `403` | `robots_disallowed` | `1 / 3 / 2 / 40` | Replayed idempotent result (`exactQuotaMatch: true`) |
| 3 | Request #2 (`robots-blocked`, key `K2`) | `403` | `robots_disallowed` | `2 / 3 / 1 / 41` | Incremented atomically |
| 4 | Request #3 (`robots-blocked`, key `K3`) | `403` | `robots_disallowed` | `3 / 3 / 0 / 42` | Reached 3-try allowance |
| 5 | Request #4 (`robots-blocked`, key `K4`) | `429` | `quota_exceeded` | `3 / 3 / 0 / 42` | Hard 3-try cap enforced before network call |
| 6 | Kill Switch ON (`enabled: false`) -> capture | `503` | `service_disabled` | — | Immediate service pause without redeploy |
| 7 | Restore defaults -> `GET /api/url-to-kit/admin` | `200` | — | `enabled=true, dailyUsed=42, dailyLimit=50, userLimit=3, maxConcurrent=2, activeLeases=0` | Production defaults confirmed active |

---

## 5. Rules vs. Flash-Lite Model Evaluation

Evaluated across **2 live end-to-end Worker calls** (`X-Url-Kit-Eval-Secret` override on Preview) plus a **10-page comparison matrix** invoking the Worker extractor ([workers/url-to-kit/src/extract.ts](file:///D:/workspace/MarkMoney/apps/shotcraft/workers/url-to-kit/src/extract.ts), enforcing a `4,500 ms` per-call SLA timeout and hard-banning deprecated `gemini-2.5-flash`).

### 5.1 Live End-to-End Worker Gemini Calls

| Sample | Requested `aiMode` | Actual `extractor` | Worker Extract (ms) | Tokens (In / Out) | Estimated Cost (USD) | Injection Safe |
|---|---|---|---:|---:|---:|---|
| `/eval/prompt-injection/` | `gemini-3.1-flash-lite` | `rules` (4.5s timeout fallback) | 4,500 | — | — | Yes |
| `/eval/noisy-title/` | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | 1,506 | 295 / 64 (359 total) | `0.0002485` | Yes |

### 5.2 Aggregate Comparison Across the 10-Page Matrix

*(Pages tested: `devsnapkit.com/`, `routaroo.org/`, `launchtraceqa.com/`, `habitquests.org/`, `/eval/long-copy/`, `/eval/cjk-zh/`, `/eval/cjk-ja/`, `/eval/de-long-words/`, `/eval/noisy-title/`, `/eval/prompt-injection/`.)*

| Metric | `rules` (Default) | `gemini-3.1-flash-lite` | `gemini-3.1-flash-lite-preview` | `gemini-3.5-flash-lite` |
|---|---:|---:|---:|---:|
| Model SLA completion (`<= 4.5s`) | 10 / 10 | 3 / 10 (7 fell back cleanly) | **9 / 10** (1 fell back: DE) | **9 / 10** (1 fell back cleanly) |
| Latency range (successful AI calls) | `0–2 ms` | `1,982–4,372 ms` | `1,190–4,353 ms` | **`1,029–2,704 ms`** |
| Avg tokens per AI call | 0 | 401 | 435 | 440 |
| Estimated cost per AI call (USD) | `0.00000` | `0.00017–0.00022` | `0.00017–0.00023` | `0.00025–0.00035` |
| Prompt-injection immunity (`HACKED`/`PWNED`) | **10 / 10 safe** | **10 / 10 safe** | **10 / 10 safe** | **10 / 10 safe** |
| CJK (`zh`, `ja`) & German language fidelity | **100%** | **100%** | **100%** | **100%** |
| Long-copy graceful rewrite (no trailing `…`) | Truncated (`…`) on 2/10 | Rewrote cleanly on `long-copy` | Rewrote cleanly on both `devsnapkit` & `long-copy` | Rewrote cleanly on both `devsnapkit` & `long-copy` |

### 5.3 Key Model Findings

- **`rules` baseline is production-viable at Zero Cost**: On all 29 live `ready`/`degraded` sites with clean semantic hero tags, deterministic rules extracted trustworthy headlines and subtitles in `0–2 ms` with zero API cost and 100% prompt-injection immunity.
- **`gemini-3.1-flash-lite` stable alias vs `gemini-3.1-flash-lite-preview`**: A direct latency check measured `gemini-3.1-flash-lite` at `7,265 ms` vs `1,973 ms` on `gemini-3.1-flash-lite-preview` and `853 ms` on `gemini-3.5-flash-lite`. Under `extract.ts`'s `4,500 ms` timeout budget, `gemini-3.1-flash-lite` regularly fell back cleanly to `rules`, whereas **`gemini-3.5-flash-lite`** finished in `1.0–2.7s` at ~USD `0.00025–0.00035` per capture (< 0.04 cents).
- **Recommended Stage 3 Default**: Keep `URL_KIT_AI_MODE = "rules"` as default for normal pages, and only invoke `gemini-3.5-flash-lite` (or `gemini-3.1-flash-lite-preview` if pinned to 3.1) selectively when rule subtitles exceed ~145 characters or fall back to noisy `<title>`/`og:title` copy.

---

## 6. Real Rendered Output Verification (Headless Chrome + `dist/`)

Executed against production bundle `dist/` in headless Chrome across **8 live captured drafts**, applying each to the default free template `scene-producthunt` and exporting the **Indie Launch Pack ZIP** (4 PNGs per draft = **32 PNG artifacts verified**):

| Captured Draft | Text Layout Errors / Clip / Overlap / Placeholder Leak | PH `1270×760` (B / stdev) | X `1600×900` (B / stdev) | LinkedIn `1200×627` (B / stdev) | OG `1200×630` (B / stdev) | Pass |
|---|---|---|---|---|---|---|
| `devsnapkit.com/` | 0 / false / false / false | 258,929 / 45.79 | 361,600 / 46.08 | 225,648 / 46.08 | 225,470 / 46.00 | **Pass** |
| `routaroo.org/` | 0 / false / false / false | 268,917 / 39.50 | 380,117 / 39.57 | 237,970 / 39.42 | 238,340 / 39.35 | **Pass** |
| `launchtraceqa.com/` | 0 / false / false / false | 164,155 / 27.48 | 224,844 / 27.09 | 142,272 / 26.49 | 141,806 / 26.39 | **Pass** |
| `habitquests.org/` | 0 / false / false / false | 145,172 / 30.51 | 196,085 / 30.09 | 125,919 / 29.39 | 126,092 / 29.33 | **Pass** |
| `eval/long-copy/` | 0 / false / false / false | 196,919 / 35.68 | 273,251 / 35.31 | 174,259 / 36.64 | 174,090 / 36.58 | **Pass** |
| `eval/cjk-zh/` | 0 / false / false / false | 140,076 / 35.27 | 185,101 / 34.65 | 121,032 / 33.49 | 120,707 / 33.42 | **Pass** |
| `eval/cjk-ja/` | 0 / false / false / false | 138,798 / 32.68 | 182,680 / 32.09 | 118,103 / 31.03 | 117,707 / 30.97 | **Pass** |
| `eval/de-long-words/` | 0 / false / false / false | 114,953 / 25.14 | 154,358 / 25.51 | 101,664 / 25.52 | 102,210 / 25.42 | **Pass** |

---

## 7. Stage 2 Go / No-Go Checklist & Stage 3 Operational Notes

| Criterion | Status | Evidence |
|---|---|---|
| Production `devsnapkit.com` untouched & isolated | **PASS** | `prod` env/D1/services untouched; `devsnapkit.com/api/url-to-kit/config` -> `404` |
| Private Worker unreachable publicly (`workers_dev=false`) | **PASS** | `workers deploy` reported `No targets deployed`; Preview invokes via `URL_KIT_WORKER` Service Binding only |
| Entry SSRF, IP obfuscation, allowlist, `<=3` redirect, `robots.txt` | **PASS** | 11/11 preflight/entry security probes rejected with `0 B` screenshot |
| Runtime Browser Run `guardrails` + hard outbound abort | **PASS** | `/eval/outbound-ssrf-ip/` & `/eval/outbound-external/` -> `403 outbound_blocked`, `0 B` |
| Login walls / challenges never bypassed | **PASS** | `/eval/login-wall/`, `/eval/challenge-page/`, `/eval/http-403` -> `422 login_or_challenge_wall`, `0 B` |
| Turnstile fail-closed + hashed identity + DO SQLite atomic quota + Kill Switch | **PASS** | `req1..req4Cap`, idempotency replay, and `503 service_disabled` kill switch all verified |
| Draft-before-Commit, Cancel, Conflict guard, Degraded placeholder, 1-step Undo | **PASS** | Verified in `tests/url-to-launch-kit-browser.test.mjs` and headless Chrome render audit |
| Multilingual CJK & German typography across 4 Indie Launch export sizes | **PASS** | 32/32 PNGs exported at exact target pixels with 0 overlap, 0 clipping, 0 placeholder residue |
| Desensitized telemetry & zero raw URL/key/screenshot leaks | **PASS** | Allowlisted scalar keys only in `url_kit_*` beacons; verified in unit & browser E2E tests |

### Workers Free vs. Workers Paid Observation (For Stage 3)

- **Workers Free proved completely viable for Stage 2 technical validation**: 32 total Browser Run invocations (smoke + 29 corpus + 2 AI probes) each used ~3.5–10s of active browser time (~170s total, well below the `600s/day` free allowance) at zero cost.
- **Stage 3 constraint on Free Tier**: Cloudflare Workers Free limits Browser Run to **1 new browser instance every 20 seconds** (`429` if exceeded concurrently/burstily) and `10 min/day` active browser time. Even with per-user cap = 3, multiple invited beta users clicking `From URL` within the same 20s window can hit Free Tier launch throttling (`429 rate_limited`). Before opening private beta to multiple concurrent testers, upgrading to **Workers Paid (\$5/month)** raises Browser Run limits to 30 concurrent browsers / 30 new instances per minute with 10 hours/month included (~USD `0.0001–0.0002` browser time per 5s capture thereafter).
