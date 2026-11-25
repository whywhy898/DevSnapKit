import { captureWithBrowserRun } from './browser';
import {
  detectLoginOrChallenge,
  extractCopyByRules,
  pickHeuristicVisualSelection,
  refineCopyWithFallbackChain,
  refineCopyWithGemini,
  refineCopyWithOpenAICompat,
} from './extract';
import { UrlKitQuotaDO, type CompleteInput, type LedgerConfigPatch, type ReserveResult } from './quota-do';
import { checkRobotsTxt, preflightAndResolveRedirects } from './robots';
import { isPublicWildcardAllowlist, parseAllowlist, validateEntryUrl, verifyInternalAuth } from './security';
import type {
  InternalCaptureRequest,
  QuotaSnapshot,
  ScreenshotCandidatePublic,
  UrlKitErrorResponse,
  UrlKitSuccessResponse,
  WorkerEnv,
} from './types';

export { UrlKitQuotaDO };

function jsonResponse(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function getQuotaStub(env: WorkerEnv): DurableObjectStub {
  const id = env.QUOTA_DO.idFromName('global-url-kit-ledger');
  return env.QUOTA_DO.get(id);
}

async function callQuotaComplete(
  stub: DurableObjectStub,
  payload: CompleteInput
): Promise<void> {
  await stub.fetch('https://quota-do.internal/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (!(await verifyInternalAuth(request, env.URL_KIT_INTERNAL_SECRET))) {
      return jsonResponse({ ok: false, code: 'unauthorized', error: 'Unauthorized internal request.' }, 401);
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/internal/admin/status') {
      const stub = getQuotaStub(env);
      const res = await stub.fetch('https://quota-do.internal/admin/status');
      return jsonResponse(await res.json(), res.status);
    }

    if (request.method === 'POST' && url.pathname === '/internal/admin/config') {
      const patch = (await request.json().catch(() => ({}))) as LedgerConfigPatch;
      const stub = getQuotaStub(env);
      const res = await stub.fetch('https://quota-do.internal/admin/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      return jsonResponse(await res.json(), res.status);
    }

    if (request.method !== 'POST' || url.pathname !== '/internal/capture') {
      return jsonResponse({ ok: false, code: 'invalid_url', error: 'Not found.' }, 404);
    }

    const totalStart = Date.now();
    let payload: InternalCaptureRequest;
    try {
      payload = (await request.json()) as InternalCaptureRequest;
    } catch {
      return jsonResponse({ ok: false, code: 'invalid_url', error: 'Malformed internal payload.' }, 400);
    }

    const allowedDomains = parseAllowlist(env.ALLOWED_TARGET_DOMAINS);
    const allowedStaticAssetDomains = parseAllowlist(env.ALLOWED_STATIC_ASSET_DOMAINS);
    const publicWebMode = isPublicWildcardAllowlist(allowedDomains);

    // 1. Validate entry URL + allowlist BEFORE touching Durable Object quota or upstream networks.
    const entry = validateEntryUrl(payload.url, allowedDomains);
    if (!entry.ok) {
      return jsonResponse({ ok: false, code: entry.code, error: entry.error } satisfies UrlKitErrorResponse, entry.httpStatus);
    }

    if (!payload.idempotencyKey || !payload.identityHash || !payload.clientIpHash) {
      return jsonResponse({ ok: false, code: 'invalid_url', error: 'Missing idempotency or identity context.' }, 400);
    }

    const stub = getQuotaStub(env);
    const defaults = {
      dailyLimit: Math.max(1, Number(env.URL_KIT_DEFAULT_DAILY_LIMIT || 50)),
      userLimit: Math.max(1, Number(env.URL_KIT_DEFAULT_USER_LIMIT || 3)),
      freeTrialLimit: Math.max(1, Number(env.URL_KIT_FREE_TRIAL_LIMIT || 3)),
      freeIp30dLimit: Math.max(1, Number(env.URL_KIT_FREE_IP_30D_LIMIT || 5)),
      proDailyLimit: Math.max(1, Number(env.URL_KIT_PRO_DAILY_LIMIT || 20)),
      maxConcurrent: Math.max(1, Number(env.URL_KIT_MAX_CONCURRENT || 2)),
    };

    // 2. Atomic pre-deduction + idempotency + concurrency lock BEFORE any upstream calls.
    const reserveRes = await stub.fetch('https://quota-do.internal/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: payload.idempotencyKey,
        identityHash: payload.identityHash,
        clientIpHash: payload.clientIpHash,
        authKind: payload.authKind,
        domain: entry.matchedApex,
        defaults,
      }),
    });
    const reserve = (await reserveRes.json()) as ReserveResult;

    if (!reserve.ok) {
      return jsonResponse(
        { ok: false, code: reserve.code, error: reserve.error, ...(reserve.quota ? { quota: reserve.quota } : {}) },
        reserve.httpStatus
      );
    }

    if (reserve.replayed) {
      return new Response(reserve.responseJson, {
        status: reserve.statusCode,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const quotaSnapshot: QuotaSnapshot = reserve.quota;
    let finalStatusCode = 500;
    let finalResponseBody: UrlKitSuccessResponse | UrlKitErrorResponse = {
      ok: false,
      code: 'capture_failed',
      error: 'Unexpected failure during capture.',
      quota: quotaSnapshot,
    };

    try {
      // 3. Preflight redirect resolution (<= 3 hops, every hop validated against allowlist)
      const preflightStart = Date.now();
      const preflight = await preflightAndResolveRedirects(entry.url, allowedDomains, request.signal);
      const preflightMs = Date.now() - preflightStart;

      if (!preflight.ok) {
        finalStatusCode = preflight.httpStatus;
        finalResponseBody = { ok: false, code: preflight.code, error: preflight.error, quota: quotaSnapshot };
        return jsonResponse(finalResponseBody, finalStatusCode);
      }

      const preflightChallenge = detectLoginOrChallenge(preflight.signals);
      if (preflightChallenge.blocked) {
        finalStatusCode = 422;
        finalResponseBody = {
          ok: false,
          code: 'login_or_challenge_wall',
          error: `${preflightChallenge.reason}. DevSnapKit never bypasses login walls or challenges — upload a local screenshot instead.`,
          quota: quotaSnapshot,
        };
        return jsonResponse(finalResponseBody, finalStatusCode);
      }

      // 4. Respect robots.txt BEFORE launching Browser Run
      const robotsStart = Date.now();
      const robots = await checkRobotsTxt(preflight.finalUrl, allowedDomains, request.signal);
      const robotsMs = Date.now() - robotsStart;

      if (!robots.allowed) {
        finalStatusCode = 403;
        finalResponseBody = {
          ok: false,
          code: 'robots_disallowed',
          error: 'This path is disallowed by the site robots.txt policy. Upload a local screenshot instead.',
          quota: quotaSnapshot,
        };
        return jsonResponse(finalResponseBody, finalStatusCode);
      }

      // 5. Launch guarded Cloudflare Browser Run session (isolated context, strict outbound filter)
      const browserStart = Date.now();
      const capture = await captureWithBrowserRun({
        finalUrl: preflight.finalUrl,
        matchedApex: preflight.matchedApex,
        allowedStaticAssetDomains,
        publicWebMode,
        preflightSignals: preflight.signals,
        env,
        signal: request.signal,
      });
      const browserMs = Date.now() - browserStart;

      if (!capture.ok) {
        finalStatusCode = capture.httpStatus;
        finalResponseBody = { ok: false, code: capture.code, error: capture.error, quota: quotaSnapshot };
        return jsonResponse(finalResponseBody, finalStatusCode);
      }

      // 6. Rule extraction baseline + Multimodal AI refinement (Command Code OpenAI-compatible or direct Gemini)
      const extractStart = Date.now();
      let copy = extractCopyByRules(capture.signals);
      const requestedMode = (payload.aiMode || env.URL_KIT_AI_MODE || 'auto').trim().toLowerCase();
      const visualCandidates = capture.visualCandidates || [];
      const configuredProvider = (env.AI_PROVIDER || '').trim().toLowerCase();
      const useCommandCode =
        configuredProvider === 'commandcode' ||
        (Boolean(env.COMMAND_CODE_API_KEY?.trim()) && configuredProvider !== 'gemini');
      if (copy.trustworthy && requestedMode !== 'rules') {
        if (requestedMode === 'auto' || requestedMode === 'gemini' || requestedMode === 'commandcode') {
          if (useCommandCode && env.COMMAND_CODE_API_KEY?.trim()) {
            copy = await refineCopyWithFallbackChain(
              copy,
              capture.signals,
              {
                provider: 'commandcode',
                baseUrl: env.AI_BASE_URL,
                primaryModel: env.AI_PRIMARY_MODEL || 'google/gemini-3.8-flash',
                fallbackModel: env.AI_FALLBACK_MODEL || 'google/gemini-3.7-flash',
                apiKey: env.COMMAND_CODE_API_KEY,
                visualCandidates,
              },
              request.signal
            );
          } else {
            copy = await refineCopyWithFallbackChain(
              copy,
              capture.signals,
              {
                provider: 'gemini',
                primaryModel: env.GEMINI_MODEL || 'gemini-4-hydrogen',
                fallbackModel: env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite',
                apiKey: env.GEMINI_API_KEY,
                visualCandidates,
              },
              request.signal
            );
          }
        } else if (useCommandCode && env.COMMAND_CODE_API_KEY?.trim()) {
          copy = await refineCopyWithOpenAICompat(
            copy,
            capture.signals,
            {
              modelId: requestedMode,
              baseUrl: env.AI_BASE_URL,
              apiKey: env.COMMAND_CODE_API_KEY,
              visualCandidates,
            },
            request.signal
          );
        } else {
          copy = await refineCopyWithGemini(
            copy,
            capture.signals,
            { modelId: requestedMode, apiKey: env.GEMINI_API_KEY, visualCandidates },
            request.signal
          );
        }
      }
      const extractMs = Date.now() - extractStart;

      if (!copy.trustworthy) {
        finalStatusCode = 422;
        finalResponseBody = {
          ok: false,
          code: 'untrustworthy_page',
          error: copy.reason || 'Could not verify trustworthy public headline text on this page.',
          quota: quotaSnapshot,
        };
        return jsonResponse(finalResponseBody, finalStatusCode);
      }

      const heuristicVisual = pickHeuristicVisualSelection(visualCandidates);
      const chosenPrimaryIdx =
        copy.primaryCandidateIndex !== undefined &&
        copy.primaryCandidateIndex >= 0 &&
        copy.primaryCandidateIndex < visualCandidates.length
          ? copy.primaryCandidateIndex
          : heuristicVisual.primaryIndex;
      const chosenSecondaryIdx =
        copy.secondaryCandidateIndex !== undefined
          ? copy.secondaryCandidateIndex
          : heuristicVisual.secondaryIndex;

      const chosenPrimary = visualCandidates[chosenPrimaryIdx] || null;
      const chosenSecondary =
        chosenSecondaryIdx >= 0 &&
        chosenSecondaryIdx < visualCandidates.length &&
        chosenSecondaryIdx !== chosenPrimaryIdx
          ? visualCandidates[chosenSecondaryIdx]
          : null;

      const publicCandidates: ScreenshotCandidatePublic[] = visualCandidates.slice(0, 4).map(c => ({
        id: c.id,
        kind: c.kind,
        label: c.label,
        dataUrl: c.dataUrl,
        width: c.width,
        height: c.height,
      }));

      const finalScreenshotDataUrl = chosenPrimary ? chosenPrimary.dataUrl : capture.screenshotDataUrl;
      const finalScreenshotWidth = chosenPrimary ? chosenPrimary.width : capture.screenshotWidth;
      const finalScreenshotHeight = chosenPrimary ? chosenPrimary.height : capture.screenshotHeight;
      const finalSecondaryDataUrl = visualCandidates.length > 0
        ? (chosenSecondary ? chosenSecondary.dataUrl : undefined)
        : capture.secondaryScreenshotDataUrl || undefined;
      const finalSecondaryWidth = visualCandidates.length > 0
        ? chosenSecondary?.width
        : capture.secondaryScreenshotWidth;
      const finalSecondaryHeight = visualCandidates.length > 0
        ? chosenSecondary?.height
        : capture.secondaryScreenshotHeight;
      const captureKind: 'product_ui' | 'website_hero' =
        chosenPrimary ? (chosenPrimary.kind === 'hero_top' ? 'website_hero' : 'product_ui') : (capture.captureKind || 'website_hero');
      const visualReason = copy.visualReason || (visualCandidates.length > 0 ? heuristicVisual.visualReason : undefined);

      finalStatusCode = 200;
      finalResponseBody = {
        ok: true,
        status: capture.status,
        ...(capture.degradedReason ? { degradedReason: capture.degradedReason } : {}),
        hostname: copy.hostname,
        captureKind,
        screenshotDataUrl: finalScreenshotDataUrl,
        screenshotLabel: captureKind === 'product_ui' ? 'Product UI preview' : 'Website hero',
        ...(finalScreenshotWidth ? { screenshotWidth: finalScreenshotWidth } : {}),
        ...(finalScreenshotHeight ? { screenshotHeight: finalScreenshotHeight } : {}),
        ...(finalSecondaryDataUrl
          ? {
              secondaryScreenshotDataUrl: finalSecondaryDataUrl,
              ...(finalSecondaryWidth ? { secondaryScreenshotWidth: finalSecondaryWidth } : {}),
              ...(finalSecondaryHeight ? { secondaryScreenshotHeight: finalSecondaryHeight } : {}),
            }
          : {}),
        ...(publicCandidates.length > 1 ? { screenshotCandidates: publicCandidates } : {}),
        ...(visualReason ? { visualReason } : {}),
        ...(capture.logoDataUrl ? { logoDataUrl: capture.logoDataUrl } : {}),
        headline: copy.headline,
        headlineSource: copy.headlineSource,
        description: copy.description,
        descriptionSource: copy.descriptionSource,
        ...(copy.eyebrow ? { eyebrow: copy.eyebrow } : {}),
        ...(copy.highlightPhrase ? { highlightPhrase: copy.highlightPhrase } : {}),
        ...(copy.ctaText ? { ctaText: copy.ctaText } : {}),
        ...(copy.topBadge ? { topBadge: copy.topBadge } : {}),
        ...(copy.highlights?.length ? { highlights: copy.highlights } : {}),
        ...(copy.recommendedStyle ? { recommendedStyle: copy.recommendedStyle } : {}),
        ...(copy.brandTheme ? { brandTheme: copy.brandTheme } : {}),
        brandName: copy.brandName,
        extractor: copy.extractor,
        ...(copy.modelId ? { modelId: copy.modelId } : {}),
        ...(copy.fallbackUsed ? { fallbackUsed: copy.fallbackUsed } : {}),
        ...(copy.tokenUsage ? { tokenUsage: copy.tokenUsage } : {}),
        ...(copy.estimatedCostUsd !== undefined ? { estimatedCostUsd: copy.estimatedCostUsd } : {}),
        timingsMs: {
          total: Date.now() - totalStart,
          preflight: preflightMs,
          robots: robotsMs,
          browser: browserMs,
          extract: extractMs,
        },
        quota: quotaSnapshot,
      };
      return jsonResponse(finalResponseBody, 200);
    } catch (err: any) {
      if (request.signal.aborted) {
        finalStatusCode = 499;
        finalResponseBody = { ok: false, code: 'cancelled', error: 'Request was cancelled.', quota: quotaSnapshot };
      } else {
        finalStatusCode = 502;
        finalResponseBody = {
          ok: false,
          code: 'capture_failed',
          error: err?.message ? 'Website capture failed unexpectedly.' : 'Website capture failed.',
          quota: quotaSnapshot,
        };
      }
      return jsonResponse(finalResponseBody, finalStatusCode);
    } finally {
      await callQuotaComplete(stub, {
        idempotencyKey: payload.idempotencyKey,
        identityHash: payload.identityHash,
        status: finalStatusCode === 200 ? 'completed' : 'failed',
        statusCode: finalStatusCode,
        responseJson: JSON.stringify(finalResponseBody),
      });
    }
  },
};
