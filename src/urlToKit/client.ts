import type { UrlKitCaptureFailure, UrlKitCaptureSuccess, UrlKitConfig } from './types';

export function latencyBucket(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return 'unknown';
  if (ms < 2000) return 'lt_2s';
  if (ms < 5000) return '2s_5s';
  if (ms < 9000) return '5s_9s';
  if (ms < 12000) return '9s_12s';
  return 'gt_12s';
}

export function normalizeClientUrl(rawInput: string): { ok: true; url: string } | { ok: false; error: string; errorCode: ClientUrlErrorCode } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, errorCode: 'url_empty', error: 'Enter your product website URL (e.g. https://habitquests.org).' };
  }
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (withScheme.length > 2048) {
    return { ok: false, errorCode: 'url_too_long', error: 'URL is too long (max 2048 characters).' };
  }
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, errorCode: 'url_invalid_syntax', error: 'That does not look like a valid website URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, errorCode: 'url_unsupported_protocol', error: 'Only http:// and https:// website URLs are supported.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, errorCode: 'url_embedded_credentials', error: 'URLs with embedded usernames or passwords are not permitted.' };
  }
  const defaultPort = parsed.protocol === 'https:' ? '443' : '80';
  if (parsed.port && parsed.port !== defaultPort) {
    return { ok: false, errorCode: 'url_non_standard_port', error: 'Only standard ports (80 / 443) are permitted.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return { ok: false, errorCode: 'url_private_or_ip', error: 'Localhost, private addresses, and raw IP URLs are not allowed.' };
  }
  return { ok: true, url: parsed.toString() };
}

export async function fetchUrlKitConfig(signal?: AbortSignal): Promise<UrlKitConfig> {
  try {
    const res = await fetch('/api/url-to-kit/config', {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (!res.ok) {
      return { enabled: false, turnstileSiteKey: null, allowedDomains: [], defaultPerUserLimit: 3, freeTrialLimit: 3, proDailyLimit: 20, inviteRequired: false };
    }
    const data = await res.json();
    if (!data || data.enabled !== true) {
      return { enabled: false, turnstileSiteKey: null, allowedDomains: [], defaultPerUserLimit: 3, freeTrialLimit: 3, proDailyLimit: 20, inviteRequired: false };
    }
    return {
      enabled: true,
      turnstileSiteKey: typeof data.turnstileSiteKey === 'string' ? data.turnstileSiteKey : null,
      allowAnyPublicDomain: data.allowAnyPublicDomain === true,
      allowedDomains: Array.isArray(data.allowedDomains) ? data.allowedDomains.filter((d: unknown) => typeof d === 'string') : [],
      defaultPerUserLimit: Number(data.defaultPerUserLimit) || 3,
      freeTrialLimit: Number(data.freeTrialLimit) || 3,
      proDailyLimit: Number(data.proDailyLimit) || 20,
      inviteRequired: data.inviteRequired === true,
    };
  } catch {
    return { enabled: false, turnstileSiteKey: null, allowedDomains: [], defaultPerUserLimit: 3, freeTrialLimit: 3, proDailyLimit: 20, inviteRequired: false };
  }
}

export interface RequestUrlKitDraftParams {
  url: string;
  idempotencyKey: string;
  turnstileToken: string;
  inviteCode?: string;
  licenseKey?: string;
  signal: AbortSignal;
}

export async function requestUrlKitDraft(
  params: RequestUrlKitDraftParams
): Promise<UrlKitCaptureSuccess | UrlKitCaptureFailure> {
  const res = await fetch('/api/url-to-kit', {
    method: 'POST',
    signal: params.signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: params.url,
      idempotencyKey: params.idempotencyKey,
      turnstileToken: params.turnstileToken,
      ...(params.inviteCode ? { inviteCode: params.inviteCode } : {}),
      ...(params.licenseKey ? { licenseKey: params.licenseKey } : {}),
    }),
  });

  const payload = await res.json().catch(() => null);
  if (!payload || typeof payload !== 'object') {
    return {
      ok: false,
      code: 'capture_failed',
      error: `Unexpected server response (${res.status}). Upload a local screenshot instead.`,
    };
  }
  if (!res.ok || payload.ok !== true) {
    return {
      ok: false,
      code: typeof payload.code === 'string' ? payload.code : 'capture_failed',
      error: typeof payload.error === 'string' ? payload.error : 'Could not capture website draft.',
      ...(payload.quota ? { quota: payload.quota } : {}),
    };
  }
  return payload as UrlKitCaptureSuccess;
}
import type { ClientUrlErrorCode } from '../i18n/urlKitErrors';
