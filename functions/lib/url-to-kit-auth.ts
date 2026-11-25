import { verifyAdminProKey, type AdminProEnv } from './admin-pro';
import { ConfigurationError, licenseCheck, requireSecret } from './security';

export interface UrlKitPagesEnv extends AdminProEnv {
  DSK_SERVER_SECRET?: string;
  URL_KIT_ENABLED?: string;
  URL_KIT_WORKER?: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  URL_KIT_INTERNAL_SECRET?: string;
  URL_KIT_INVITE_CODES?: string;
  URL_KIT_ALLOWLIST_SUMMARY?: string;
  URL_KIT_DEFAULT_USER_LIMIT?: string;
  URL_KIT_FREE_TRIAL_LIMIT?: string;
  URL_KIT_PRO_DAILY_LIMIT?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

const TRIAL_COOKIE_NAME = 'dsk_trial_id';

function parseCookieValue(cookieHeader: string | null, targetName: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== targetName) continue;
    const raw = part.slice(idx + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

async function signTrialToken(trialId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`dsk_trial:${trialId}`));
  return Array.from(new Uint8Array(sig), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function resolveOrMintFreeTrialIdentity(
  request: Request,
  env: UrlKitPagesEnv
): Promise<{ ok: true; identityHash: string; setCookie?: string } | { ok: false; status: 503; code: string; error: string }> {
  const signingSecret = env.DSK_SERVER_SECRET?.trim() || env.URL_KIT_INTERNAL_SECRET?.trim();
  if (!signingSecret || signingSecret.length < 32) {
    return {
      ok: false,
      status: 503,
      code: 'misconfigured',
      error: 'Free trial identity verification is unavailable.',
    };
  }

  const rawCookie = parseCookieValue(request.headers.get('Cookie'), TRIAL_COOKIE_NAME);
  if (rawCookie) {
    const dotIdx = rawCookie.lastIndexOf('.');
    if (dotIdx > 0) {
      const trialId = rawCookie.slice(0, dotIdx);
      const sigHex = rawCookie.slice(dotIdx + 1).toLowerCase();
      if (/^[a-f0-9-]{16,64}$/i.test(trialId) && /^[a-f0-9]{64}$/.test(sigHex)) {
        const expectedHex = await signTrialToken(trialId, signingSecret);
        if (constantTimeEqualHex(expectedHex, sigHex)) {
          return { ok: true, identityHash: `free:${await sha256Hex(trialId)}` };
        }
      }
    }
  }

  const freshId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().toLowerCase()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 18)}`;
  const freshSig = await signTrialToken(freshId, signingSecret);
  const setCookie = `${TRIAL_COOKIE_NAME}=${freshId}.${freshSig}; Path=/api/url-to-kit; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`;
  return {
    ok: true,
    identityHash: `free:${await sha256Hex(freshId)}`,
    setCookie,
  };
}

const TEST_TURNSTILE_SECRETS = new Set([
  '1x0000000000000000000000000000000AA',
  '2x0000000000000000000000000000000AA',
  '3x0000000000000000000000000000000AA',
]);

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function constantTimeMatchSecret(expected: string | undefined, provided: string | undefined): Promise<boolean> {
  const exp = expected?.trim();
  const prov = provided?.trim();
  if (!exp || exp.length < 32 || !prov) return false;
  const [a, b] = await Promise.all([sha256Hex(exp), sha256Hex(prov)]);
  return constantTimeEqualHex(a, b);
}

export function parseCsvList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

export function isProductionOriginHost(request: Request): boolean {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return host === 'devsnapkit.com' || host === 'www.devsnapkit.com';
  } catch {
    return true;
  }
}

export async function verifyTurnstileToken(
  token: string,
  clientIp: string,
  env: UrlKitPagesEnv,
  request: Request,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; status: 403 | 502 | 503; code: string; error: string }> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      code: 'misconfigured',
      error: 'Turnstile server verification is not configured.',
    };
  }
  if (TEST_TURNSTILE_SECRETS.has(secret) && isProductionOriginHost(request)) {
    return {
      ok: false,
      status: 503,
      code: 'misconfigured',
      error: 'Turnstile dummy test key cannot be used on production.',
    };
  }
  const cleanToken = token.trim();
  if (!cleanToken || cleanToken.length > 2048) {
    return {
      ok: false,
      status: 403,
      code: 'turnstile_failed',
      error: 'Please complete the verification check before submitting.',
    };
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', cleanToken);
    if (clientIp && clientIp !== 'unknown') {
      form.set('remoteip', clientIp);
    }
    const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        code: 'turnstile_failed',
        error: 'Verification service returned an unexpected error. Please retry.',
      };
    }
    const payload = (await res.json()) as { success?: boolean };
    if (!payload?.success) {
      return {
        ok: false,
        status: 403,
        code: 'turnstile_failed',
        error: 'Human verification failed or expired. Please try again.',
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'turnstile_failed',
      error: 'Could not reach Turnstile verification service.',
    };
  }
}

export async function authenticateUrlKitCaller(
  request: Request,
  body: { inviteCode?: unknown; licenseKey?: unknown },
  env: UrlKitPagesEnv
): Promise<
  | { ok: true; authKind: 'free' | 'invite' | 'pro'; identityHash: string; setCookie?: string }
  | { ok: false; status: 403 | 503; code: string; error: string }
> {
  const rawLicense = typeof body.licenseKey === 'string' ? body.licenseKey.trim().toUpperCase() : '';
  if (rawLicense) {
    if (rawLicense.length <= 256) {
      const adminPro = await verifyAdminProKey(request, env, rawLicense);
      if (adminPro) {
        return { ok: true, authKind: 'pro', identityHash: `pro:${await sha256Hex(rawLicense)}` };
      }
      const match = rawLicense.match(/^DSK-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
      if (match) {
        try {
          const serverSecret = requireSecret(env, 'DSK_SERVER_SECRET');
          if (match[3] === (await licenseCheck(serverSecret, match[1], match[2]))) {
            return { ok: true, authKind: 'pro', identityHash: `pro:${await sha256Hex(rawLicense)}` };
          }
        } catch (err) {
          if (err instanceof ConfigurationError) {
            return { ok: false, status: 503, code: 'misconfigured', error: 'License verification is unavailable.' };
          }
          throw err;
        }
      }
    }
    return {
      ok: false,
      status: 403,
      code: 'invite_required',
      error: 'License key could not be verified. Enter a valid Pro license key or continue with free trial.',
    };
  }

  const rawInvite = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
  const configuredCodes = parseCsvList(env.URL_KIT_INVITE_CODES);
  if (rawInvite) {
    if (rawInvite.length <= 128 && configuredCodes.length > 0) {
      const candidateHash = await sha256Hex(rawInvite);
      let matched = false;
      for (const code of configuredCodes) {
        const expectedHash = await sha256Hex(code);
        if (constantTimeEqualHex(expectedHash, candidateHash)) {
          matched = true;
        }
      }
      if (matched) {
        return { ok: true, authKind: 'invite', identityHash: `invite:${candidateHash}` };
      }
    }
    return {
      ok: false,
      status: 403,
      code: 'invite_required',
      error: 'Invite code could not be verified. Clear it to use the free AI trial instead.',
    };
  }

  const freeTrial = await resolveOrMintFreeTrialIdentity(request, env);
  if (!freeTrial.ok) return freeTrial;
  return {
    ok: true,
    authKind: 'free',
    identityHash: freeTrial.identityHash,
    ...(freeTrial.setCookie ? { setCookie: freeTrial.setCookie } : {}),
  };
}

export function validateClientPayload(
  body: any
):
  | { ok: true; url: string; idempotencyKey: string; turnstileToken: string }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be JSON.' };
  }
  if (typeof body.url !== 'string' || !body.url.trim() || body.url.length > 2048) {
    return { ok: false, error: 'Please provide a valid website URL (max 2048 chars).' };
  }
  if (typeof body.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey)) {
    return { ok: false, error: 'Valid idempotencyKey is required.' };
  }
  if (
    body.turnstileToken !== undefined &&
    (typeof body.turnstileToken !== 'string' || body.turnstileToken.length > 2048)
  ) {
    return { ok: false, error: 'Verification token must be a valid string.' };
  }
  return {
    ok: true,
    url: body.url.trim(),
    idempotencyKey: body.idempotencyKey,
    turnstileToken: typeof body.turnstileToken === 'string' ? body.turnstileToken : '',
  };
}

const URL_KIT_TELEMETRY_KEYS = new Set([
  'status',
  'errorCode',
  'latencyBucket',
  'degraded',
  'extractor',
  'hasImage',
  'replacedImage',
  'canvasAspect',
  'method',
]);

export function sanitizeUrlKitMetadata(metadata: unknown): Record<string, string | number | boolean> | undefined {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
    if (!URL_KIT_TELEMETRY_KEYS.has(key)) continue;
    if (typeof value === 'boolean') clean[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value;
    else if (typeof value === 'string') clean[key] = value.slice(0, 48);
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}
