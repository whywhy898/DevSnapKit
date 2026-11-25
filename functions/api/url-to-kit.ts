import {
  authenticateUrlKitCaller,
  constantTimeMatchSecret,
  sha256Hex,
  validateClientPayload,
  verifyTurnstileToken,
  type UrlKitPagesEnv,
} from '../lib/url-to-kit-auth';

const MAX_BODY_BYTES = 4096;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Url-Kit-Eval-Secret',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

function errorResponse(status: number, code: string, error: string, setCookie?: string): Response {
  const headers: Record<string, string> = setCookie ? { ...corsHeaders, 'Set-Cookie': setCookie } : corsHeaders;
  return new Response(JSON.stringify({ ok: false, code, error }), { status, headers });
}

export const onRequestPost = async ({ request, env }: { request: Request; env: UrlKitPagesEnv }) => {
  if (env.URL_KIT_ENABLED !== 'true' || !env.URL_KIT_WORKER || !env.URL_KIT_INTERNAL_SECRET?.trim() || env.URL_KIT_INTERNAL_SECRET.trim().length < 32) {
    return errorResponse(503, 'service_disabled', 'URL preview capture is not enabled in this environment.');
  }

  try {
    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return errorResponse(413, 'invalid_url', 'Request payload too large.');
    }

    let rawText = '';
    if (request.body) {
      const reader = request.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BODY_BYTES) {
          await reader.cancel().catch(() => {});
          return errorResponse(413, 'invalid_url', 'Request payload too large.');
        }
        rawText += decoder.decode(value, { stream: true });
      }
      rawText += decoder.decode();
    }

    let body: any = null;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      return errorResponse(400, 'invalid_url', 'Malformed JSON body.');
    }

    const validPayload = validateClientPayload(body);
    if (!validPayload.ok) {
      return errorResponse(400, 'invalid_url', validPayload.error);
    }

    const clientIp = request.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
    const auth = await authenticateUrlKitCaller(request, body, env);
    if (!auth.ok) {
      return errorResponse(auth.status, auth.code, auth.error);
    }

    if (auth.authKind !== 'pro') {
      const turnstile = await verifyTurnstileToken(validPayload.turnstileToken, clientIp, env, request);
      if (!turnstile.ok) {
        return errorResponse(turnstile.status, turnstile.code, turnstile.error, auth.setCookie);
      }
    }

    const internalSecret = env.URL_KIT_INTERNAL_SECRET.trim();
    const clientIpHash = await sha256Hex(`${clientIp}:${internalSecret.slice(0, 16)}`);

    // Allow explicit model evaluation comparison ONLY when authorized with the internal eval header
    let aiMode: string | undefined;
    if (typeof body.aiMode === 'string' && body.aiMode.trim()) {
      const evalSecret = request.headers.get('X-Url-Kit-Eval-Secret') || undefined;
      if (await constantTimeMatchSecret(internalSecret, evalSecret)) {
        aiMode = body.aiMode.trim();
      }
    }

    const workerRes = await env.URL_KIT_WORKER.fetch('https://url-kit.internal/internal/capture', {
      method: 'POST',
      signal: request.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Url-Kit-Internal-Auth': internalSecret,
      },
      body: JSON.stringify({
        url: validPayload.url,
        idempotencyKey: validPayload.idempotencyKey,
        identityHash: auth.identityHash,
        clientIpHash,
        authKind: auth.authKind,
        ...(aiMode ? { aiMode } : {}),
      }),
    });

    const text = await workerRes.text();
    const responseHeaders: Record<string, string> = auth.setCookie
      ? { ...corsHeaders, 'Set-Cookie': auth.setCookie }
      : corsHeaders;
    return new Response(text, { status: workerRes.status, headers: responseHeaders });
  } catch (err: any) {
    if (request.signal.aborted || err?.name === 'AbortError') {
      return errorResponse(499, 'cancelled', 'Request was cancelled.');
    }
    return errorResponse(502, 'capture_failed', 'Could not reach capture worker.');
  }
};

export const onRequestOptions = async () => {
  return new Response(null, { status: 204, headers: corsHeaders });
};
