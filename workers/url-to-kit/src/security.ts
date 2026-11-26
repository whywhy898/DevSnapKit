import type { UrlKitErrorCode } from './types';

export interface EntryUrlValidationOk {
  ok: true;
  url: URL;
  hostname: string;
  matchedApex: string;
}

export interface EntryUrlValidationErr {
  ok: false;
  code: Extract<UrlKitErrorCode, 'invalid_url' | 'ssrf_blocked' | 'domain_not_allowed'>;
  httpStatus: 400 | 403;
  error: string;
}

export type EntryUrlValidationResult = EntryUrlValidationOk | EntryUrlValidationErr;

export interface GuardrailsPolicy {
  allowedDomains: string[];
}

export type OutboundDecision = 'allow' | 'silent_block' | 'hard_violation';

export const PUBLIC_WILDCARD = '*';

const DEFAULT_SILENT_ANALYTICS_HOSTS = new Set([
  'static.cloudflareinsights.com',
  'cloudflareinsights.com',
]);

const PUBLIC_SILENT_TRACKER_DOMAINS = [
  'cloudflareinsights.com',
  'google-analytics.com',
  'googletagmanager.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'facebook.net',
  'facebook.com',
  'tiktok.com',
  'plausible.io',
  'posthog.com',
  'segment.com',
  'segment.io',
  'clarity.ms',
  'hotjar.com',
  'intercom.io',
  'intercomcdn.com',
  'crisp.chat',
  'sentry.io',
  'mixpanel.com',
  'amplitude.com',
  'vercel-insights.com',
  'vercel-scripts.com',
  'fullstory.com',
  'logrocket.io',
  'hubspot.com',
  'hs-scripts.com',
  'hs-analytics.net',
  'linkedin.com',
  'ads-twitter.com',
  'twitter.com',
  't.co',
  'bing.com',
  'datadoghq.com',
  'newrelic.com',
  'heap.io',
  'heapanalytics.com',
  'koala.com',
  'rb2b.com',
] as const;

function matchesDomainSuffix(host: string, domains: readonly string[]): boolean {
  for (const domain of domains) {
    if (host === domain || host.endsWith(`.${domain}`)) {
      return true;
    }
  }
  return false;
}

export function isPublicWildcardAllowlist(allowedDomains: readonly string[]): boolean {
  return allowedDomains.includes(PUBLIC_WILDCARD);
}

export function extractPublicApex(rawHostname: string): string {
  const host = normalizeHost(rawHostname);
  if (host.startsWith('www.') && host.slice(4).includes('.')) {
    return host.slice(4);
  }
  return host;
}

export function parseAllowlist(csv?: string): string[] {
  if (!csv) return [];
  const seen = new Set<string>();
  for (const part of csv.split(',')) {
    const trimmed = part.trim();
    if (trimmed === PUBLIC_WILDCARD) {
      seen.add(PUBLIC_WILDCARD);
      continue;
    }
    const cleaned = trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^\*\./, '')
      .replace(/\.+$/, '');
    if (cleaned && /^[a-z0-9.-]+$/.test(cleaned) && cleaned.includes('.')) {
      seen.add(cleaned);
    }
  }
  return [...seen];
}

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
}

function parseDottedIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

export function isPrivateOrReservedIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / IMDS
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return true; // benchmark / TEST-NET-2
  if (a === 203 && b === 0 && octets[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved
  return false;
}

export function isIpOrLocalHost(rawHostname: string): boolean {
  const raw = rawHostname.trim().toLowerCase();
  if (!raw) return true;
  if (raw.includes('[') || raw.includes(']') || raw.includes(':')) return true; // IPv6 or bracketed host
  const host = normalizeHost(raw);
  if (!host || !host.includes('.')) return true; // single-label host such as localhost / intranet

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.lan') ||
    host.endsWith('.invalid')
  ) {
    return true;
  }

  // Reject any dotted decimal IPv4 literal as well as octal/hex/integer IPv4 obfuscations
  if (parseDottedIpv4(host)) return true;
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)(?:\.(?:0x[0-9a-f]+|0[0-7]+|\d+)){0,3}$/i.test(host)) {
    return true;
  }
  return false;
}

const PUBLIC_DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const PUBLIC_TLD_RE = /\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/;

export function matchesAllowlist(rawHostname: string, allowedDomains: readonly string[]): string | null {
  const host = normalizeHost(rawHostname);
  if (!host || isIpOrLocalHost(host)) return null;
  if (isPublicWildcardAllowlist(allowedDomains)) {
    if (PUBLIC_DOMAIN_LABEL_RE.test(host) && PUBLIC_TLD_RE.test(host)) {
      return extractPublicApex(host);
    }
    return null;
  }
  for (const apex of allowedDomains) {
    if (host === apex || host.endsWith(`.${apex}`)) {
      return apex;
    }
  }
  return null;
}

export function validateEntryUrl(rawUrl: unknown, allowedDomains: readonly string[]): EntryUrlValidationResult {
  if (typeof rawUrl !== 'string') {
    return { ok: false, code: 'invalid_url', httpStatus: 400, error: 'Please enter a valid website URL.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, code: 'invalid_url', httpStatus: 400, error: 'Please enter a valid http or https URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, code: 'invalid_url', httpStatus: 400, error: 'URL syntax could not be parsed. Include https://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'ssrf_blocked',
      httpStatus: 403,
      error: 'Only standard http and https URLs are permitted.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'ssrf_blocked',
      httpStatus: 403,
      error: 'Embedded URL credentials are not permitted.',
    };
  }

  const defaultPort = parsed.protocol === 'https:' ? '443' : '80';
  if (parsed.port && parsed.port !== defaultPort) {
    return {
      ok: false,
      code: 'ssrf_blocked',
      httpStatus: 403,
      error: 'Only standard HTTP (80) and HTTPS (443) ports are permitted.',
    };
  }

  const hostname = normalizeHost(parsed.hostname);
  if (isIpOrLocalHost(hostname)) {
    return {
      ok: false,
      code: 'ssrf_blocked',
      httpStatus: 403,
      error: 'Private, loopback, and local network addresses are blocked.',
    };
  }

  if (!PUBLIC_DOMAIN_LABEL_RE.test(hostname)) {
    return {
      ok: false,
      code: 'invalid_url',
      httpStatus: 400,
      error: 'Please enter a valid public domain URL.',
    };
  }

  const matchedApex = matchesAllowlist(hostname, allowedDomains);
  if (!matchedApex) {
    return {
      ok: false,
      code: 'domain_not_allowed',
      httpStatus: 403,
      error: isPublicWildcardAllowlist(allowedDomains)
        ? 'Please enter a valid public domain URL.'
        : `Controlled preview only permits allowlisted domains (${allowedDomains.join(', ')}).`,
    };
  }

  return { ok: true, url: parsed, hostname, matchedApex };
}

export function isValidGuardrailHostPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 253) return false;
  if (pattern.includes('://') || pattern.includes('/') || pattern.includes(':')) return false;
  const wildcards = pattern.split('*').length - 1;
  if (wildcards > 1) return false;
  return /^[a-z0-9.*-]+$/.test(pattern);
}

export function buildGuardrailsPolicy(matchedApex: string, allowedStaticAssetDomains: readonly string[]): GuardrailsPolicy {
  const candidates = [
    matchedApex,
    `*.${matchedApex}`,
    ...allowedStaticAssetDomains.map(d => d.trim().toLowerCase()).filter(Boolean),
  ];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    if (seen.has(item)) continue;
    if (!isValidGuardrailHostPattern(item)) {
      throw new Error(`Invalid guardrail host pattern: ${item}`);
    }
    seen.add(item);
    unique.push(item);
    if (unique.length >= 50) break;
  }
  return { allowedDomains: unique };
}

const ALLOWED_DATA_URI_PREFIX = /^data:(?:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)|font\/(?:woff2|woff|ttf|otf)|application\/(?:font-woff|font-woff2|x-font-ttf))[;,]/i;

export function classifyOutboundRequest(
  rawUrl: string,
  resourceType: string,
  matchedApex: string,
  allowedStaticDomains: ReadonlySet<string>,
  options?: { publicWebMode?: boolean }
): OutboundDecision {
  const publicWebMode = Boolean(options?.publicWebMode);
  if (!rawUrl || rawUrl === 'about:blank') return 'allow';

  if (rawUrl.startsWith('data:')) {
    return rawUrl.length <= 524_288 && ALLOWED_DATA_URI_PREFIX.test(rawUrl) ? 'allow' : 'hard_violation';
  }

  if (rawUrl.startsWith('blob:')) {
    const inner = rawUrl.slice(5);
    try {
      const innerUrl = new URL(inner);
      const innerHost = normalizeHost(innerUrl.hostname);
      if (!innerHost || isIpOrLocalHost(innerHost)) return 'hard_violation';
      if (innerHost === matchedApex || innerHost.endsWith(`.${matchedApex}`)) return 'allow';
      return publicWebMode ? 'silent_block' : 'hard_violation';
    } catch {
      return 'hard_violation';
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return 'hard_violation';
  }

  if (publicWebMode && (parsed.protocol === 'ws:' || parsed.protocol === 'wss:')) {
    if (parsed.username || parsed.password) return 'hard_violation';
    const defaultWsPort = parsed.protocol === 'wss:' ? '443' : '80';
    if (parsed.port && parsed.port !== defaultWsPort) return 'hard_violation';
    const wsHost = normalizeHost(parsed.hostname);
    if (!wsHost || isIpOrLocalHost(wsHost)) return 'hard_violation';
    return 'silent_block';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'hard_violation';
  if (parsed.username || parsed.password) return 'hard_violation';
  const defaultPort = parsed.protocol === 'https:' ? '443' : '80';
  if (parsed.port && parsed.port !== defaultPort) return 'hard_violation';

  const host = normalizeHost(parsed.hostname);
  if (!host || isIpOrLocalHost(host)) return 'hard_violation';

  if (publicWebMode && resourceType === 'media') {
    return 'silent_block';
  }

  if (host === matchedApex || host.endsWith(`.${matchedApex}`)) {
    return 'allow';
  }

  if (publicWebMode) {
    if (matchesDomainSuffix(host, PUBLIC_SILENT_TRACKER_DOMAINS)) {
      return 'silent_block';
    }
    if (['ping', 'beacon', 'cspreport', 'websocket', 'eventsource', 'document'].includes(resourceType)) {
      return 'silent_block';
    }
    return 'allow';
  }

  if (allowedStaticDomains.has(host) && ['stylesheet', 'font', 'image'].includes(resourceType)) {
    return 'allow';
  }

  if (DEFAULT_SILENT_ANALYTICS_HOSTS.has(host) && ['script', 'xhr', 'fetch', 'ping', 'image', 'other'].includes(resourceType)) {
    return 'silent_block';
  }

  return 'hard_violation';
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyInternalAuth(request: Request, configuredSecret?: string): Promise<boolean> {
  const expected = configuredSecret?.trim();
  if (!expected || expected.length < 32) return false;
  const provided = request.headers.get('X-Url-Kit-Internal-Auth')?.trim();
  if (!provided) return false;
  const [aHex, bHex] = await Promise.all([sha256Hex(expected), sha256Hex(provided)]);
  let diff = 0;
  for (let i = 0; i < aHex.length; i++) diff |= aHex.charCodeAt(i) ^ bHex.charCodeAt(i);
  return diff === 0;
}
