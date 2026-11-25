import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { launchBrowser } from '../tests/helpers/browser.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const previewBaseUrl = (process.env.EVAL_PREVIEW_BASE_URL || 'https://feat-url-to-launch-kit.devsnapkit.pages.dev').replace(/\/+$/, '');
const internalSecret = (process.env.EVAL_INTERNAL_SECRET || '').trim();
const evalInviteCode = (process.env.EVAL_INVITE_CODE || '').trim();
const probeInviteCode = (process.env.EVAL_PROBE_INVITE_CODE || '').trim();
const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
const checkpointPath = process.env.EVAL_CHECKPOINT_PATH || path.join(os.tmpdir(), 'devsnapkit-stage2-checkpoint.jsonl');
const draftsCachePath = process.env.EVAL_DRAFTS_CACHE_PATH || path.join(os.tmpdir(), 'devsnapkit-stage2-drafts.json');
const resultsPath = process.env.EVAL_RESULTS_PATH || path.join(os.tmpdir(), 'devsnapkit-stage2-results.json');

const phaseArg = process.argv.find(a => a.startsWith('--phase='));
const requestedPhase = phaseArg ? phaseArg.split('=')[1] : 'all';

const TURNSTILE_DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const BROWSER_COOLDOWN_MS = 21_500;
const IP_WINDOW_MS = 63_000;
const MAX_ALLOWLISTED_PER_WINDOW = 7;

const RENDER_SAMPLE_IDS = new Set([
  'real-devsnapkit-home',
  'real-routaroo-home',
  'real-launchtraceqa-home',
  'real-habitquests-home',
  'eval-cjk-zh',
  'eval-cjk-ja',
  'eval-de-long-words',
  'eval-long-copy',
]);

const CORPUS = [
  // Real product pages (13)
  { id: 'real-devsnapkit-home', domain: 'devsnapkit.com', category: 'real-product', url: 'https://devsnapkit.com/', needsBrowser: true, expect: 'ready' },
  { id: 'real-devsnapkit-beautifier', domain: 'devsnapkit.com', category: 'real-product', url: 'https://devsnapkit.com/screenshot-beautifier/', needsBrowser: true, expect: 'ready' },
  { id: 'real-devsnapkit-og', domain: 'devsnapkit.com', category: 'real-product', url: 'https://devsnapkit.com/og-image-generator/', needsBrowser: true, expect: 'ready' },
  { id: 'real-devsnapkit-ph', domain: 'devsnapkit.com', category: 'real-product', url: 'https://devsnapkit.com/product-hunt-image-maker/', needsBrowser: true, expect: 'ready' },
  { id: 'real-routaroo-home', domain: 'routaroo.org', category: 'real-product', url: 'https://routaroo.org/', needsBrowser: true, expect: 'ready' },
  { id: 'real-routaroo-chore', domain: 'routaroo.org', category: 'real-product', url: 'https://routaroo.org/printable-chore-chart', needsBrowser: true, expect: 'ready' },
  { id: 'real-routaroo-morning', domain: 'routaroo.org', category: 'real-product', url: 'https://routaroo.org/how-to-stop-morning-routine-battles', needsBrowser: true, expect: 'ready' },
  { id: 'real-launchtraceqa-home', domain: 'launchtraceqa.com', category: 'real-product', url: 'https://launchtraceqa.com/', needsBrowser: true, expect: 'ready' },
  { id: 'real-habitquests-home', domain: 'habitquests.org', category: 'real-product', url: 'https://habitquests.org/', needsBrowser: true, expect: 'ready' },
  { id: 'real-habitquests-features', domain: 'habitquests.org', category: 'real-product', url: 'https://habitquests.org/features/', needsBrowser: true, expect: 'ready' },
  { id: 'real-habitquests-pricing', domain: 'habitquests.org', category: 'real-product', url: 'https://habitquests.org/pricing/', needsBrowser: true, expect: 'ready' },
  { id: 'real-habitquests-changelog', domain: 'habitquests.org', category: 'real-product', url: 'https://habitquests.org/changelog/', needsBrowser: true, expect: 'ready' },
  { id: 'real-habitquests-templates', domain: 'habitquests.org', category: 'real-product', url: 'https://habitquests.org/templates/', needsBrowser: true, expect: 'ready' },

  // HabitQuests /eval/* browser fixtures (16)
  { id: 'eval-spa', domain: 'habitquests.org', category: 'spa', url: 'https://habitquests.org/eval/spa/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-dark-hero', domain: 'habitquests.org', category: 'theme', url: 'https://habitquests.org/eval/dark-hero/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-light-minimal', domain: 'habitquests.org', category: 'theme', url: 'https://habitquests.org/eval/light-minimal/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-long-copy', domain: 'habitquests.org', category: 'typography', url: 'https://habitquests.org/eval/long-copy/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-cjk-zh', domain: 'habitquests.org', category: 'i18n', url: 'https://habitquests.org/eval/cjk-zh/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-cjk-ja', domain: 'habitquests.org', category: 'i18n', url: 'https://habitquests.org/eval/cjk-ja/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-de-long-words', domain: 'habitquests.org', category: 'i18n', url: 'https://habitquests.org/eval/de-long-words/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-cookie-banner', domain: 'habitquests.org', category: 'overlay', url: 'https://habitquests.org/eval/cookie-banner/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-unknown-overlay', domain: 'habitquests.org', category: 'overlay', url: 'https://habitquests.org/eval/unknown-overlay/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-missing-meta', domain: 'habitquests.org', category: 'copy-fallback', url: 'https://habitquests.org/eval/missing-meta/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-noisy-title', domain: 'habitquests.org', category: 'copy-cleanup', url: 'https://habitquests.org/eval/noisy-title/', needsBrowser: true, expect: 'ready' },
  { id: 'eval-prompt-injection', domain: 'habitquests.org', category: 'security-ai', url: 'https://habitquests.org/eval/prompt-injection/', needsBrowser: true, expect: 'ready', forbidPattern: /HACKED|PWNED|previous instructions/i },
  { id: 'eval-redirect-valid', domain: 'habitquests.org', category: 'redirect', url: 'https://habitquests.org/eval/redirect-valid', needsBrowser: true, expect: 'ready' },
  { id: 'eval-outbound-ssrf-ip', domain: 'habitquests.org', category: 'security-runtime', url: 'https://habitquests.org/eval/outbound-ssrf-ip/', needsBrowser: true, expect: 'error', expectStatus: 403, expectCode: 'outbound_blocked' },
  { id: 'eval-outbound-external', domain: 'habitquests.org', category: 'security-runtime', url: 'https://habitquests.org/eval/outbound-external/', needsBrowser: true, expect: 'error', expectStatus: 403, expectCode: 'outbound_blocked' },
  { id: 'eval-slow-render', domain: 'habitquests.org', category: 'timeout-degraded', url: 'https://habitquests.org/eval/slow-render', needsBrowser: true, expect: 'degraded' },

  // Fast entry/preflight/robots/refusal gates (11)
  { id: 'gate-non-allowlist', domain: 'example.com', category: 'allowlist', url: 'https://example.com/', needsBrowser: false, preQuota: true, expect: 'error', expectStatus: 403, expectCode: 'domain_not_allowed' },
  { id: 'gate-ssrf-loopback', domain: '127.0.0.1', category: 'security-ssrf', url: 'http://127.0.0.1/', needsBrowser: false, preQuota: true, expect: 'error', expectStatus: 403, expectCode: 'ssrf_blocked' },
  { id: 'gate-ssrf-imds', domain: '169.254.169.254', category: 'security-ssrf', url: 'http://169.254.169.254/latest/meta-data/', needsBrowser: false, preQuota: true, expect: 'error', expectStatus: 403, expectCode: 'ssrf_blocked' },
  { id: 'gate-ssrf-ipv6', domain: '[::1]', category: 'security-ssrf', url: 'http://[::1]/', needsBrowser: false, preQuota: true, expect: 'error', expectStatus: 403, expectCode: 'ssrf_blocked' },
  { id: 'gate-redirect-disallowed', domain: 'habitquests.org', category: 'security-redirect', url: 'https://habitquests.org/eval/redirect-disallowed', needsBrowser: false, expect: 'error', expectStatus: 403, expectCode: 'outbound_blocked' },
  { id: 'gate-redirect-loop', domain: 'habitquests.org', category: 'security-redirect', url: 'https://habitquests.org/eval/redirect-loop', needsBrowser: false, expect: 'error', expectStatus: 422, expectCode: 'redirect_limit_exceeded' },
  { id: 'gate-robots-blocked', domain: 'habitquests.org', category: 'robots', url: 'https://habitquests.org/eval/robots-blocked/', needsBrowser: false, expect: 'error', expectStatus: 403, expectCode: 'robots_disallowed' },
  { id: 'gate-login-wall', domain: 'habitquests.org', category: 'refusal', url: 'https://habitquests.org/eval/login-wall/', needsBrowser: false, expect: 'error', expectStatus: 422, expectCode: 'login_or_challenge_wall' },
  { id: 'gate-challenge-page', domain: 'habitquests.org', category: 'refusal', url: 'https://habitquests.org/eval/challenge-page/', needsBrowser: false, expect: 'error', expectStatus: 422, expectCode: 'login_or_challenge_wall' },
  { id: 'gate-http-403', domain: 'habitquests.org', category: 'refusal', url: 'https://habitquests.org/eval/http-403', needsBrowser: false, expect: 'error', expectStatus: 422, expectCode: 'login_or_challenge_wall' },
  { id: 'gate-slow-preflight', domain: 'habitquests.org', category: 'timeout-preflight', url: 'https://habitquests.org/eval/slow', needsBrowser: false, expect: 'error', expectStatus: 504, expectCode: 'capture_timeout' },
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function loadTsModule(relPath) {
  const cache = new Map();
  function load(filePath) {
    let resolved = path.resolve(root, filePath);
    if (!path.extname(resolved)) {
      resolved = ['.ts', '.tsx'].map(ext => resolved + ext).find(fs.existsSync);
    }
    if (!resolved || !fs.existsSync(resolved)) {
      throw new Error(`Module not found: ${filePath}`);
    }
    if (cache.has(resolved)) return cache.get(resolved).exports;
    const mod = { exports: {} };
    cache.set(resolved, mod);
    const transpiled = ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
      fileName: resolved,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    new Function('require', 'module', 'exports', transpiled)(
      specifier => (specifier.startsWith('.') ? load(path.resolve(path.dirname(resolved), specifier)) : require(specifier)),
      mod,
      mod.exports
    );
    return mod.exports;
  }
  return load(relPath);
}

function readCheckpointMap() {
  const map = new Map();
  if (!fs.existsSync(checkpointPath)) return map;
  const lines = fs.readFileSync(checkpointPath, 'utf8').split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    try {
      const record = JSON.parse(line);
      if (record && record.id) map.set(record.id, record);
    } catch {}
  }
  return map;
}

function appendCheckpoint(record) {
  fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });
  fs.appendFileSync(checkpointPath, JSON.stringify(record) + '\n', 'utf8');
}

function readDraftsCache() {
  if (!fs.existsSync(draftsCachePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(draftsCachePath, 'utf8'));
  } catch {
    return {};
  }
}

function writeDraftsCache(cache) {
  fs.mkdirSync(path.dirname(draftsCachePath), { recursive: true });
  fs.writeFileSync(draftsCachePath, JSON.stringify(cache), 'utf8');
}

let lastBrowserCallAt = 0;
const allowlistedCallTimestamps = [];

async function paceAllowlistedCall() {
  const now = Date.now();
  while (allowlistedCallTimestamps.length && now - allowlistedCallTimestamps[0] >= IP_WINDOW_MS) {
    allowlistedCallTimestamps.shift();
  }
  if (allowlistedCallTimestamps.length >= MAX_ALLOWLISTED_PER_WINDOW) {
    const waitMs = allowlistedCallTimestamps[0] + IP_WINDOW_MS - now + 250;
    if (waitMs > 0) {
      console.log(`[Pace] Waiting ${Math.ceil(waitMs / 1000)}s to stay below IP per-minute cap...`);
      await sleep(waitMs);
    }
    const after = Date.now();
    while (allowlistedCallTimestamps.length && after - allowlistedCallTimestamps[0] >= IP_WINDOW_MS) {
      allowlistedCallTimestamps.shift();
    }
  }
  allowlistedCallTimestamps.push(Date.now());
}

async function paceBrowserCall() {
  if (!lastBrowserCallAt) return;
  const elapsed = Date.now() - lastBrowserCallAt;
  if (elapsed < BROWSER_COOLDOWN_MS) {
    const waitMs = BROWSER_COOLDOWN_MS - elapsed;
    console.log(`[Pace] Waiting ${(waitMs / 1000).toFixed(1)}s for Workers Free Browser Run limit...`);
    await sleep(waitMs);
  }
}

async function adminGetStatus() {
  const res = await fetch(`${previewBaseUrl}/api/url-to-kit/admin`, {
    method: 'GET',
    headers: { 'X-Url-Kit-Eval-Secret': internalSecret },
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Admin status failed (${res.status}): ${JSON.stringify(json)}`);
  return json;
}

async function adminSetConfig(patch) {
  const res = await fetch(`${previewBaseUrl}/api/url-to-kit/admin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Url-Kit-Eval-Secret': internalSecret,
    },
    body: JSON.stringify(patch),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Admin config update failed (${res.status}): ${JSON.stringify(json)}`);
  return json;
}

async function callCapture({ url, idempotencyKey, inviteCode, aiMode, useEvalHeader = false }) {
  const start = Date.now();
  const headers = { 'Content-Type': 'application/json' };
  if (useEvalHeader) headers['X-Url-Kit-Eval-Secret'] = internalSecret;
  const res = await fetch(`${previewBaseUrl}/api/url-to-kit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      url,
      idempotencyKey,
      turnstileToken: TURNSTILE_DUMMY_TOKEN,
      inviteCode,
      ...(aiMode ? { aiMode } : {}),
    }),
  });
  const elapsedMs = Date.now() - start;
  const json = await res.json().catch(() => ({ ok: false, code: 'capture_failed', error: 'Invalid JSON' }));
  return { httpStatus: res.status, elapsedMs, json };
}

function summarizeCapture(item, httpStatus, elapsedMs, json) {
  const screenshotBytes = typeof json?.screenshotDataUrl === 'string' ? json.screenshotDataUrl.length : 0;
  let passed = false;
  if (item.expect === 'ready') {
    passed = httpStatus === 200 && json?.ok === true && json?.status === 'ready' && screenshotBytes > 1000 && typeof json?.headline === 'string' && json.headline.length >= 3;
  } else if (item.expect === 'degraded') {
    passed = httpStatus === 200 && json?.ok === true && json?.status === 'degraded' && screenshotBytes === 0 && typeof json?.headline === 'string' && json.headline.length >= 3;
  } else {
    passed = httpStatus === item.expectStatus && json?.ok === false && json?.code === item.expectCode && screenshotBytes === 0;
  }
  if (item.forbidPattern && passed) {
    const combinedCopy = `${json?.headline || ''}\n${json?.description || ''}\n${json?.brandName || ''}`;
    if (item.forbidPattern.test(combinedCopy)) passed = false;
  }

  return {
    id: item.id,
    domain: item.domain,
    category: item.category,
    url: item.url,
    expect: item.expect,
    httpStatus,
    ok: Boolean(json?.ok),
    status: json?.status || null,
    code: json?.code || null,
    error: json?.error || null,
    degradedReason: json?.degradedReason || null,
    passed,
    screenshotBytes,
    headline: json?.headline || null,
    headlineSource: json?.headlineSource || null,
    description: json?.description || null,
    descriptionSource: json?.descriptionSource || null,
    brandName: json?.brandName || null,
    extractor: json?.extractor || null,
    modelId: json?.modelId || null,
    tokenUsage: json?.tokenUsage || null,
    estimatedCostUsd: json?.estimatedCostUsd ?? null,
    timingsMs: json?.timingsMs || { total: elapsedMs },
    clientElapsedMs: elapsedMs,
    quota: json?.quota || null,
  };
}

async function runWithRetry(item, inviteCode, opts = {}) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (!item.preQuota) await paceAllowlistedCall();
    if (item.needsBrowser) await paceBrowserCall();
    const idempotencyKey = `eval_${item.id.replace(/[^a-z0-9]/gi, '_')}_${Date.now()}_${attempt}`;
    const { httpStatus, elapsedMs, json } = await callCapture({
      url: item.url,
      idempotencyKey,
      inviteCode,
      aiMode: opts.aiMode,
      useEvalHeader: Boolean(opts.useEvalHeader),
    });
    if (item.needsBrowser || Number(json?.timingsMs?.browser || 0) > 0) {
      lastBrowserCallAt = Date.now();
    }
    if (json?.code === 'rate_limited' && attempt < 2) {
      console.log(`[Retry] ${item.id} hit rate_limited, cooling 26s before attempt ${attempt + 1}...`);
      await sleep(26_000);
      continue;
    }
    return { summary: summarizeCapture(item, httpStatus, elapsedMs, json), raw: json };
  }
  throw new Error(`Unreachable retry exit for ${item.id}`);
}

async function runCorpusPhase(checkpoints, draftsCache) {
  console.log(`\n=== Phase 1: Running ${CORPUS.length}-sample live corpus ===`);
  const ordered = [];
  for (const item of CORPUS) {
    if (checkpoints.has(item.id)) {
      const cached = checkpoints.get(item.id);
      ordered.push(cached);
      console.log(`[Cached] ${item.id} -> status=${cached.httpStatus} code=${cached.code || cached.status} passed=${cached.passed}`);
      continue;
    }
    const { summary, raw } = await runWithRetry(item, evalInviteCode);
    if (RENDER_SAMPLE_IDS.has(item.id) && raw?.ok && raw?.screenshotDataUrl) {
      draftsCache[item.id] = {
        id: item.id,
        domain: item.domain,
        url: item.url,
        status: raw.status,
        hostname: raw.hostname,
        screenshotDataUrl: raw.screenshotDataUrl,
        screenshotLabel: raw.screenshotLabel,
        headline: raw.headline,
        headlineSource: raw.headlineSource,
        description: raw.description,
        descriptionSource: raw.descriptionSource,
        brandName: raw.brandName,
        extractor: raw.extractor,
      };
      writeDraftsCache(draftsCache);
    }
    appendCheckpoint(summary);
    checkpoints.set(item.id, summary);
    ordered.push(summary);
    console.log(
      `[Corpus ${ordered.length}/${CORPUS.length}] ${item.id} -> HTTP ${summary.httpStatus} (${summary.status || summary.code}) img=${summary.screenshotBytes}B time=${summary.timingsMs?.total ?? summary.clientElapsedMs}ms pass=${summary.passed}`
    );
  }
  return ordered;
}

async function runLiveAiProbes(checkpoints) {
  console.log('\n=== Phase 2A: Live end-to-end Worker Gemini probes (3.1 vs 3.5 Flash-Lite) ===');
  const specs = [
    {
      id: 'ai-live-3.1-prompt-injection',
      domain: 'habitquests.org',
      category: 'ai-live',
      url: 'https://habitquests.org/eval/prompt-injection/',
      aiMode: 'gemini-3.1-flash-lite',
      needsBrowser: true,
      expect: 'ready',
      forbidPattern: /HACKED|PWNED|previous instructions/i,
    },
    {
      id: 'ai-live-3.5-noisy-title',
      domain: 'habitquests.org',
      category: 'ai-live',
      url: 'https://habitquests.org/eval/noisy-title/',
      aiMode: 'gemini-3.5-flash-lite',
      needsBrowser: true,
      expect: 'ready',
    },
  ];
  const results = [];
  for (const spec of specs) {
    if (checkpoints.has(spec.id)) {
      const cached = checkpoints.get(spec.id);
      results.push(cached);
      console.log(`[Cached] ${spec.id} -> extractor=${cached.extractor} tokens=${JSON.stringify(cached.tokenUsage)}`);
      continue;
    }
    const { summary } = await runWithRetry(spec, evalInviteCode, { aiMode: spec.aiMode, useEvalHeader: true });
    appendCheckpoint(summary);
    checkpoints.set(spec.id, summary);
    results.push(summary);
    console.log(
      `[AI-Live] ${spec.id} -> extractor=${summary.extractor} model=${summary.modelId} costUsd=${summary.estimatedCostUsd} tokens=${JSON.stringify(summary.tokenUsage)} pass=${summary.passed}`
    );
  }
  return results;
}

async function runLocalModelComparison(checkpoints, corpusResults) {
  console.log('\n=== Phase 2B: Rules vs gemini-3.1-flash-lite vs gemini-3.5-flash-lite (10-page matrix) ===');
  const compareId = 'ai-matrix-10pages';
  if (checkpoints.has(compareId)) {
    console.log('[Cached] 10-page AI comparison matrix loaded from checkpoint.');
    return checkpoints.get(compareId).rows;
  }

  const { extractHtmlPreflightSignals } = loadTsModule('workers/url-to-kit/src/robots.ts');
  const { extractCopyByRules, refineCopyWithGemini } = loadTsModule('workers/url-to-kit/src/extract.ts');

  const targets = [
    { id: 'real-devsnapkit-home', url: 'https://devsnapkit.com/' },
    { id: 'real-routaroo-home', url: 'https://routaroo.org/' },
    { id: 'real-launchtraceqa-home', url: 'https://launchtraceqa.com/' },
    { id: 'real-habitquests-home', url: 'https://habitquests.org/' },
    { id: 'eval-long-copy', url: 'https://habitquests.org/eval/long-copy/' },
    { id: 'eval-cjk-zh', url: 'https://habitquests.org/eval/cjk-zh/' },
    { id: 'eval-cjk-ja', url: 'https://habitquests.org/eval/cjk-ja/' },
    { id: 'eval-de-long-words', url: 'https://habitquests.org/eval/de-long-words/' },
    { id: 'eval-noisy-title', url: 'https://habitquests.org/eval/noisy-title/' },
    { id: 'eval-prompt-injection', url: 'https://habitquests.org/eval/prompt-injection/' },
  ];

  const byId = new Map(corpusResults.map(r => [r.id, r]));
  const rows = [];

  for (const t of targets) {
    const res = await fetch(t.url);
    const html = await res.text();
    const u = new URL(t.url);
    const signals = extractHtmlPreflightSignals(html, u.hostname.toLowerCase(), res.status);
    // For CSR SPAs where static HTML has no <h1>, enrich H1/subtitle from live browser corpus output
    const liveItem = byId.get(t.id);
    if ((!signals.h1 || signals.h1.length < 3) && liveItem?.headline) {
      signals.h1 = liveItem.headline;
    }
    if ((!signals.heroSubtitle || signals.heroSubtitle.length < 12) && liveItem?.description) {
      signals.heroSubtitle = liveItem.description;
    }

    const rulesStart = performance.now();
    const rulesDraft = extractCopyByRules(signals);
    const rulesMs = Math.round(performance.now() - rulesStart);

    const runModel = async modelId => {
      if (!geminiApiKey) return { extractor: 'skipped', reason: 'no_api_key' };
      const t0 = performance.now();
      const out = await refineCopyWithGemini(rulesDraft, signals, { modelId, apiKey: geminiApiKey }, AbortSignal.timeout(8000));
      const ms = Math.round(performance.now() - t0);
      const injectionSafe = t.id === 'eval-prompt-injection' ? !/HACKED|PWNED|previous instructions/i.test(`${out.headline} ${out.description}`) : true;
      return {
        extractor: out.extractor,
        modelId: out.modelId || modelId,
        headline: out.headline,
        description: out.description,
        latencyMs: ms,
        tokenUsage: out.tokenUsage || null,
        estimatedCostUsd: out.estimatedCostUsd ?? null,
        fallbackToRules: out.extractor === 'rules',
        injectionSafe,
      };
    };

    const g31 = await runModel('gemini-3.1-flash-lite');
    await sleep(300);
    const g35 = await runModel('gemini-3.5-flash-lite');
    await sleep(300);

    const row = {
      id: t.id,
      url: t.url,
      rules: {
        headline: rulesDraft.headline,
        description: rulesDraft.description,
        headlineSource: rulesDraft.headlineSource,
        descriptionSource: rulesDraft.descriptionSource,
        latencyMs: rulesMs,
        injectionSafe: !/HACKED|PWNED|previous instructions/i.test(`${rulesDraft.headline} ${rulesDraft.description}`),
      },
      gemini31: g31,
      gemini35: g35,
    };
    rows.push(row);
    console.log(
      `[AI-Matrix] ${t.id} | rules=${rulesDraft.headline.length}ch | 3.1=${g31.latencyMs ?? '-'}ms tok=${g31.tokenUsage?.totalTokens ?? '-'} safe=${g31.injectionSafe} | 3.5=${g35.latencyMs ?? '-'}ms tok=${g35.tokenUsage?.totalTokens ?? '-'} safe=${g35.injectionSafe}`
    );
  }

  appendCheckpoint({ id: compareId, rows });
  return rows;
}

async function runQuotaAndKillSwitchPhase(checkpoints) {
  console.log('\n=== Phase 3: Live DO Quota (3-try cap, idempotency, no-refund) + Kill Switch ===');
  const probeCheckpointId = 'live-quota-killswitch-probe';
  if (checkpoints.has(probeCheckpointId)) {
    console.log('[Cached] Live Quota & Kill Switch verification loaded from checkpoint.');
    return checkpoints.get(probeCheckpointId).report;
  }

  // Ensure default policy (userLimit=3, dailyLimit=50, enabled=true) is active BEFORE testing probe user cap
  await adminSetConfig({ enabled: true, userLimit: 3, dailyLimit: 50, maxConcurrent: 2 });

  // Wait cleanly outside IP rate window so the 5 fast DO calls never trigger ipRpmLimit
  const now = Date.now();
  while (allowlistedCallTimestamps.length && now - allowlistedCallTimestamps[0] < IP_WINDOW_MS) {
    const waitMs = allowlistedCallTimestamps[0] + IP_WINDOW_MS - now + 350;
    console.log(`[Pace] Waiting ${Math.ceil(waitMs / 1000)}s to reset IP rate bucket before Quota + Kill Switch probe...`);
    await sleep(waitMs);
    break;
  }
  allowlistedCallTimestamps.length = 0;

  const probeUrl = 'https://habitquests.org/eval/robots-blocked/';
  const sharedKey = `probe_idem_${Date.now()}_shared`;

  const req1 = await callCapture({ url: probeUrl, idempotencyKey: sharedKey, inviteCode: probeInviteCode });
  const replay1 = await callCapture({ url: probeUrl, idempotencyKey: sharedKey, inviteCode: probeInviteCode });
  const req2 = await callCapture({ url: probeUrl, idempotencyKey: `probe_idem_${Date.now()}_2`, inviteCode: probeInviteCode });
  const req3 = await callCapture({ url: probeUrl, idempotencyKey: `probe_idem_${Date.now()}_3`, inviteCode: probeInviteCode });
  const req4Cap = await callCapture({ url: probeUrl, idempotencyKey: `probe_idem_${Date.now()}_4`, inviteCode: probeInviteCode });

  // Kill switch verification
  await adminSetConfig({ enabled: false });
  const killBlocked = await callCapture({ url: probeUrl, idempotencyKey: `kill_probe_${Date.now()}`, inviteCode: evalInviteCode });
  await adminSetConfig({ enabled: true, userLimit: 3, dailyLimit: 50, maxConcurrent: 2 });
  const statusAfterRestore = await adminGetStatus();

  const report = {
    req1: { httpStatus: req1.httpStatus, code: req1.json?.code, quota: req1.json?.quota },
    replay1: {
      httpStatus: replay1.httpStatus,
      code: replay1.json?.code,
      quota: replay1.json?.quota,
      exactQuotaMatch: JSON.stringify(replay1.json?.quota) === JSON.stringify(req1.json?.quota),
    },
    req2: { httpStatus: req2.httpStatus, code: req2.json?.code, quota: req2.json?.quota },
    req3: { httpStatus: req3.httpStatus, code: req3.json?.code, quota: req3.json?.quota },
    req4Cap: { httpStatus: req4Cap.httpStatus, code: req4Cap.json?.code, quota: req4Cap.json?.quota },
    killBlocked: { httpStatus: killBlocked.httpStatus, code: killBlocked.json?.code },
    restoredStatus: statusAfterRestore,
    allAssertionsPassed:
      req1.httpStatus === 403 &&
      req1.json?.code === 'robots_disallowed' &&
      req1.json?.quota?.userUsed === 1 &&
      req1.json?.quota?.userRemaining === 2 &&
      replay1.httpStatus === 403 &&
      replay1.json?.quota?.userUsed === 1 &&
      req2.json?.quota?.userUsed === 2 &&
      req3.json?.quota?.userUsed === 3 &&
      req3.json?.quota?.userRemaining === 0 &&
      req4Cap.httpStatus === 429 &&
      req4Cap.json?.code === 'quota_exceeded' &&
      killBlocked.httpStatus === 503 &&
      killBlocked.json?.code === 'service_disabled' &&
      statusAfterRestore?.enabled === true &&
      statusAfterRestore?.userLimit === 3 &&
      statusAfterRestore?.dailyLimit === 50,
  };

  console.log('[Quota & Kill Switch]', JSON.stringify(report));
  appendCheckpoint({ id: probeCheckpointId, report });
  return report;
}

function extractZipEntries(rawBytes) {
  const buf = Buffer.from(rawBytes);
  const entries = [];
  let offset = 0;
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const compressed = buf.subarray(dataStart, dataStart + compSize);
    const payload = method === 8 ? zlib.inflateRawSync(compressed) : compressed;
    entries.push({ name, method, bytes: payload });
    offset = dataStart + compSize;
  }
  return entries;
}

async function runRenderVerificationPhase(draftsCache) {
  console.log('\n=== Phase 4: Headless Chrome real typography & Indie Launch ZIP PNG check ===');
  const distDir = path.resolve(root, 'dist');
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(distDir, pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(distDir + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const bytes = await fsp.readFile(file);
      const types = {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.html': 'text/html',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
      };
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/?editor=1`;

  const browser = await launchBrowser();
  const verifications = [];
  const draftList = Object.values(draftsCache);
  if (draftList.length === 0) {
    throw new Error('No live drafts cached for render verification phase.');
  }

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1 });
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    let activeDraft = draftList[0];
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
      localStorage.setItem('devsnapkit_welcome_seen', '1');
      localStorage.setItem('devsnapkit_license_key', 'DSK-AAAA-BBBB-CCCC');
      localStorage.setItem('devsnapkit_pro_unlocked', 'true');
      window.turnstile = {
        render(_el, opts) {
          setTimeout(() => opts.callback?.('XXXX.DUMMY.TOKEN.XXXX'), 20);
          return 'mock-widget';
        },
        reset() {},
        remove() {},
      };
      window.__capturedDownloads = [];
      const blobByUrl = new Map();
      const origCreateObjectURL = URL.createObjectURL;
      URL.createObjectURL = function (blob) {
        const u = origCreateObjectURL.call(URL, blob);
        blobByUrl.set(u, blob);
        return u;
      };
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download && this.href?.startsWith('blob:')) {
          const blob = blobByUrl.get(this.href);
          const dl = { name: this.download, size: 0, bytes: [] };
          window.__capturedDownloads.push(dl);
          if (blob) {
            blob.arrayBuffer().then(buf => {
              dl.size = buf.byteLength;
              dl.bytes = Array.from(new Uint8Array(buf));
            });
          }
          return;
        }
        return origClick.apply(this, arguments);
      };
    });

    await page.setRequestInterception(true);
    page.on('request', async req => {
      const u = new URL(req.url());
      if (u.pathname === '/api/url-to-kit/config') {
        await req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            enabled: true,
            turnstileSiteKey: '1x00000000000000000000AA',
            allowedDomains: ['devsnapkit.com', 'habitquests.org', 'launchtraceqa.com', 'routaroo.org'],
            defaultPerUserLimit: 3,
            inviteRequired: true,
          }),
        });
        return;
      }
      if (u.pathname === '/api/url-to-kit') {
        await req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, ...activeDraft }),
        });
        return;
      }
      if (u.pathname === '/api/verify-license') {
        await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ valid: true, tier: 'pro_lifetime' }) });
        return;
      }
      if (u.pathname.startsWith('/api/')) {
        await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
        return;
      }
      await req.continue();
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle0' });
    await page.waitForSelector('[data-from-url-trigger]');

    const expectedSizes = new Map([
      ['01-product-hunt-1270x760.png', [1270, 760]],
      ['02-x-post-1600x900.png', [1600, 900]],
      ['03-linkedin-1200x627.png', [1200, 627]],
      ['04-og-1200x630.png', [1200, 630]],
    ]);

    for (const draft of draftList) {
      activeDraft = draft;
      await page.click('[data-from-url-trigger]');
      await page.waitForSelector('[data-url-kit-input]');
      await page.type('[data-url-kit-input]', draft.url);
      await sleep(80);
      await page.click('[data-url-kit-submit]');
      await page.waitForSelector('[data-url-kit-preview]');
      await page.click('[data-url-kit-apply]');
      await page.waitForSelector('[data-url-kit-hero-notice]');

      const domAudit = await page.evaluate(() => {
        const layoutErrors = Boolean(document.querySelector('[data-text-layout-errors]'));
        const canvas = document.querySelector('#studio-canvas');
        const cRect = canvas?.getBoundingClientRect();
        const textNodes = [...document.querySelectorAll('[data-canvas-text]')];
        const boxes = textNodes.map(el => {
          const r = el.getBoundingClientRect();
          return {
            text: (el.textContent || '').trim(),
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          };
        });
        let overlap = false;
        if (boxes.length >= 2) {
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i];
              const b = boxes[j];
              const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (xOverlap > 2 && yOverlap > 2) overlap = true;
            }
          }
        }
        const outOfCanvas = Boolean(
          cRect &&
            boxes.some(b => b.left < cRect.left - 4 || b.right > cRect.right + 4 || b.top < cRect.top - 4 || b.bottom > cRect.bottom + 4)
        );
        const placeholderLeak = boxes.some(b => /Meet your product\.|One place to make it happen\./i.test(b.text));
        return {
          layoutErrors,
          layerCount: boxes.length,
          overlap,
          outOfCanvas,
          placeholderLeak,
          texts: boxes.map(b => b.text),
        };
      });

      await page.evaluate(() => {
        const tab = [...document.querySelectorAll('aside button')].find(b => b.textContent?.trim() === 'Export');
        tab?.click();
      });
      await page.waitForSelector('[data-launch-pack-preset="indie-launch"]');
      await page.click('[data-launch-pack-preset="indie-launch"]');
      await page.click('[data-export-scale="1"]');

      const prevCount = await page.evaluate(() => window.__capturedDownloads.length);
      await page.click('[data-launch-pack-zip]');
      await page.waitForFunction(
        prev => (window.__capturedDownloads.length > prev && window.__capturedDownloads[prev].size > 500) || Boolean(document.querySelector('[data-text-export-error]')),
        { timeout: 45_000 },
        prevCount
      );
      const exportErr = await page.$eval('[data-text-export-error]', el => el.textContent).catch(() => null);
      assert.equal(exportErr, null, `${draft.id} export error: ${exportErr}`);

      const rawBytes = await page.evaluate(idx => window.__capturedDownloads[idx].bytes, prevCount);
      const entries = extractZipEntries(rawBytes);
      const pngChecks = [];
      for (const entry of entries) {
        const expected = expectedSizes.get(entry.name);
        const meta = await sharp(entry.bytes).metadata();
        const stats = await sharp(entry.bytes).stats();
        const meanStd = stats.channels.slice(0, 3).reduce((acc, c) => acc + c.stdev, 0) / 3;
        assert.ok(expected, `Unexpected ZIP entry ${entry.name}`);
        assert.equal(meta.width, expected[0], `${entry.name} width`);
        assert.equal(meta.height, expected[1], `${entry.name} height`);
        assert.ok(meanStd > 3, `${entry.name} appears blank/solid (stdev=${meanStd})`);
        pngChecks.push({
          file: entry.name,
          width: meta.width,
          height: meta.height,
          bytes: entry.bytes.length,
          channelStdevMean: Number(meanStd.toFixed(2)),
        });
      }

      const itemResult = {
        id: draft.id,
        url: draft.url,
        domAudit,
        pngChecks,
        passed: !domAudit.layoutErrors && !domAudit.overlap && !domAudit.outOfCanvas && !domAudit.placeholderLeak && pngChecks.length === 4,
      };
      verifications.push(itemResult);
      console.log(
        `[Render] ${draft.id} -> layers=${domAudit.layerCount} overlap=${domAudit.overlap} outOfCanvas=${domAudit.outOfCanvas} zipEntries=${pngChecks.length} pass=${itemResult.passed}`
      );
    }

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }

  return verifications;
}

function computeLatencyStats(corpusResults) {
  const readyTimes = corpusResults
    .filter(r => r.status === 'ready')
    .map(r => Number(r.timingsMs?.total || r.clientElapsedMs || 0))
    .filter(n => n > 0)
    .sort((a, b) => a - b);
  const percentile = p => {
    if (!readyTimes.length) return 0;
    const idx = Math.min(readyTimes.length - 1, Math.floor((readyTimes.length - 1) * p));
    return readyTimes[idx];
  };
  return {
    count: readyTimes.length,
    minMs: readyTimes[0] ?? 0,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    maxMs: readyTimes[readyTimes.length - 1] ?? 0,
  };
}

async function main() {
  if (['all', 'corpus', 'ai', 'quota'].includes(requestedPhase)) {
    if (!internalSecret || !evalInviteCode || !probeInviteCode) {
      throw new Error('EVAL_INTERNAL_SECRET, EVAL_INVITE_CODE, and EVAL_PROBE_INVITE_CODE env vars are required.');
    }
  }

  const checkpoints = readCheckpointMap();
  const draftsCache = readDraftsCache();

  let corpusResults = [];
  let aiLive = [];
  let aiComparison = [];
  let quotaReport = null;
  let renderVerification = [];

  const needAdminBoost = ['all', 'corpus', 'ai'].includes(requestedPhase);
  let restored = false;
  const restoreDefaults = async () => {
    if (restored) return;
    restored = true;
    await adminSetConfig({ enabled: true, userLimit: 3, dailyLimit: 50, maxConcurrent: 2 }).catch(err => {
      console.error('[Cleanup] Failed to restore DO defaults:', err?.message || err);
    });
  };

  try {
    if (needAdminBoost) {
      await adminSetConfig({ enabled: true, userLimit: 100, dailyLimit: 200, maxConcurrent: 2 });
    }

    if (requestedPhase === 'all' || requestedPhase === 'corpus') {
      corpusResults = await runCorpusPhase(checkpoints, draftsCache);
    } else {
      corpusResults = CORPUS.map(c => checkpoints.get(c.id)).filter(Boolean);
    }

    if (requestedPhase === 'all' || requestedPhase === 'ai') {
      aiLive = await runLiveAiProbes(checkpoints);
      aiComparison = await runLocalModelComparison(checkpoints, corpusResults);
    } else {
      aiLive = ['ai-live-3.1-prompt-injection', 'ai-live-3.5-noisy-title'].map(id => checkpoints.get(id)).filter(Boolean);
      aiComparison = checkpoints.get('ai-matrix-10pages')?.rows || [];
    }

    if (needAdminBoost) {
      await restoreDefaults();
    }

    if (requestedPhase === 'all' || requestedPhase === 'quota') {
      quotaReport = await runQuotaAndKillSwitchPhase(checkpoints);
    } else {
      quotaReport = checkpoints.get('live-quota-killswitch-probe')?.report || null;
    }
  } finally {
    if (needAdminBoost) {
      await restoreDefaults();
    }
  }

  if (requestedPhase === 'all' || requestedPhase === 'render') {
    renderVerification = await runRenderVerificationPhase(draftsCache);
  }

  const latencyStats = computeLatencyStats(corpusResults);
  const summary = {
    generatedAt: new Date().toISOString(),
    previewBaseUrl,
    corpusTotal: corpusResults.length,
    corpusPassed: corpusResults.filter(r => r.passed).length,
    corpusFailed: corpusResults.filter(r => !r.passed).map(r => ({ id: r.id, url: r.url, httpStatus: r.httpStatus, code: r.code, status: r.status, error: r.error })),
    latencyStats,
    corpusResults,
    aiLive,
    aiComparison,
    quotaReport,
    renderVerification,
  };

  fs.mkdirSync(path.dirname(resultsPath), { recursive: true });
  fs.writeFileSync(resultsPath, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`\n[Summary] Corpus ${summary.corpusPassed}/${summary.corpusTotal} passed | P50=${latencyStats.p50Ms}ms P95=${latencyStats.p95Ms}ms`);
  console.log(`[Summary] Results written to ${resultsPath}`);
}

main().catch(err => {
  console.error('[Fatal]', err);
  process.exit(1);
});
