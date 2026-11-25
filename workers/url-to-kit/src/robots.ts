import { validateEntryUrl } from './security';
import type { ExtractedSignals, UrlKitErrorCode } from './types';

export interface RobotsCheckResult {
  allowed: boolean;
  matchedRule?: string;
}

export type PreflightResult =
  | {
      ok: true;
      finalUrl: URL;
      matchedApex: string;
      redirects: number;
      signals: ExtractedSignals;
    }
  | {
      ok: false;
      code: Extract<
        UrlKitErrorCode,
        'invalid_url' | 'ssrf_blocked' | 'domain_not_allowed' | 'outbound_blocked' | 'redirect_limit_exceeded' | 'redirect_loop' | 'login_or_challenge_wall' | 'capture_timeout' | 'capture_failed'
      >;
      httpStatus: 400 | 403 | 422 | 502 | 504;
      error: string;
    };

function robotPatternMatches(pattern: string, pathAndQuery: string): boolean {
  if (!pattern) return false;
  let regexStr = '^';
  let endAnchor = false;
  let body = pattern;
  if (body.endsWith('$')) {
    endAnchor = true;
    body = body.slice(0, -1);
  }
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '*') regexStr += '.*';
    else regexStr += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  if (endAnchor) regexStr += '$';
  try {
    return new RegExp(regexStr).test(pathAndQuery);
  } catch {
    return pathAndQuery.startsWith(pattern);
  }
}

export function parseRobotsTxt(
  text: string,
  pathAndQuery: string,
  userAgents: readonly string[] = ['devsnapkitbot', '*']
): RobotsCheckResult {
  const lines = text.split(/\r?\n/);
  interface Group {
    agents: string[];
    rules: Array<{ type: 'allow' | 'disallow'; pattern: string }>;
  }
  const groups: Group[] = [];
  let current: Group | null = null;
  let seenRuleInGroup = false;

  for (const rawLine of lines) {
    const clean = rawLine.replace(/#.*$/, '').trim();
    if (!clean) {
      if (current && seenRuleInGroup) {
        current = null;
        seenRuleInGroup = false;
      }
      continue;
    }
    const colon = clean.indexOf(':');
    if (colon <= 0) continue;
    const field = clean.slice(0, colon).trim().toLowerCase();
    const value = clean.slice(colon + 1).trim();

    if (field === 'user-agent') {
      if (!current || seenRuleInGroup) {
        current = { agents: [], rules: [] };
        groups.push(current);
        seenRuleInGroup = false;
      }
      current.agents.push(value.toLowerCase());
    } else if ((field === 'disallow' || field === 'allow') && current) {
      seenRuleInGroup = true;
      current.rules.push({ type: field, pattern: value });
    }
  }

  for (const ua of userAgents.map(u => u.toLowerCase())) {
    const matchedGroups = groups.filter(g =>
      g.agents.some(agent => agent === ua || (ua !== '*' && agent !== '*' && ua.startsWith(agent)))
    );
    if (!matchedGroups.length) continue;

    let best: { type: 'allow' | 'disallow'; pattern: string; specificity: number } | null = null;
    for (const group of matchedGroups) {
      for (const rule of group.rules) {
        if (!rule.pattern) continue; // empty Disallow means allow all
        if (!robotPatternMatches(rule.pattern, pathAndQuery)) continue;
        const specificity = rule.pattern.length;
        if (
          !best ||
          specificity > best.specificity ||
          (specificity === best.specificity && rule.type === 'allow' && best.type === 'disallow')
        ) {
          best = { ...rule, specificity };
        }
      }
    }
    if (best?.type === 'disallow') {
      return { allowed: false, matchedRule: best.pattern };
    }
    return { allowed: true };
  }

  return { allowed: true };
}

export async function checkRobotsTxt(
  finalUrl: URL,
  allowedDomains: readonly string[],
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<RobotsCheckResult> {
  let targetUrl = new URL('/robots.txt', finalUrl.origin);
  const robotsTimeout = AbortSignal.timeout(2500);
  const combinedSignal =
    typeof (AbortSignal as any).any === 'function' ? (AbortSignal as any).any([signal, robotsTimeout]) : signal;

  try {
    for (let hop = 0; hop <= 2; hop++) {
      const res = await fetchImpl(targetUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: combinedSignal,
        headers: {
          'User-Agent': 'DevSnapKitBot/1.0 (+https://devsnapkit.com)',
          Accept: 'text/plain,*/*;q=0.5',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === 2) return { allowed: true };
        const nextCheck = validateEntryUrl(new URL(location, targetUrl).toString(), allowedDomains);
        if (!nextCheck.ok) return { allowed: true };
        targetUrl = nextCheck.url;
        continue;
      }

      if (res.status !== 200) return { allowed: true };
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) return { allowed: true };

      const text = (await res.text()).slice(0, 65_536);
      const trimmedLower = text.trimStart().toLowerCase();
      // Single-page apps often serve index.html as 200 for /robots.txt
      if (trimmedLower.startsWith('<!doctype') || trimmedLower.startsWith('<html')) {
        return { allowed: true };
      }
      return parseRobotsTxt(text, `${finalUrl.pathname}${finalUrl.search}`);
    }
  } catch {
    return { allowed: true };
  }
  return { allowed: true };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function matchMetaContent(html: string, attrName: 'property' | 'name', attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const forward = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*(["'])([\\s\\S]*?)\\1`,
    'i'
  );
  const reverse = new RegExp(
    `<meta[^>]*\\bcontent\\s*=\\s*(["'])([\\s\\S]*?)\\1[^>]*\\b${attrName}\\s*=\\s*["']${escaped}["']`,
    'i'
  );
  const match = html.match(forward) || html.match(reverse);
  return match ? decodeHtmlEntities(match[2]).replace(/\s+/g, ' ').trim() : '';
}

export function extractHtmlPreflightSignals(html: string, hostname: string, httpStatus: number): ExtractedSignals {
  const headAndBody = html.slice(0, 131_072);
  const langMatch = headAndBody.match(/<html[^>]*\blang\s*=\s*["']([^"']+)["']/i);
  const titleMatch = headAndBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = headAndBody.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const bodyMatch = headAndBody.match(/<body[^>]*>([\s\S]*)$/i);
  const bodyHtml = (bodyMatch ? bodyMatch[1] : headAndBody)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');

  const subtitleMatch = bodyHtml.match(/<p[^>]*class\s*=\s*["'][^"']*(?:subtitle|lead|hero|desc)[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)
    || bodyHtml.match(/<h1[^>]*>[\s\S]*?<\/h1>\s*<p[^>]*>([\s\S]*?)<\/p>/i);

  const hasPasswordInput = /<input[^>]*\btype\s*=\s*["']password["']/i.test(bodyHtml);
  const title = titleMatch ? stripTags(titleMatch[1]) : '';
  const h1 = h1Match ? stripTags(h1Match[1]) : '';
  const bodyTextSample = stripTags(bodyHtml).slice(0, 1000);
  const challengeCombined = `${title}\n${h1}\n${bodyTextSample}`.toLowerCase();
  const hasChallengeMarker =
    challengeCombined.includes('just a moment') ||
    challengeCombined.includes('verify you are human') ||
    challengeCombined.includes('checking your browser') ||
    challengeCombined.includes('attention required') ||
    challengeCombined.includes('enable javascript and cookies to continue');

  return {
    httpStatus,
    finalHostname: hostname,
    lang: langMatch ? langMatch[1].trim() : 'en',
    title,
    ogSiteName: matchMetaContent(headAndBody, 'property', 'og:site_name'),
    ogTitle: matchMetaContent(headAndBody, 'property', 'og:title'),
    ogDescription: matchMetaContent(headAndBody, 'property', 'og:description'),
    metaDescription: matchMetaContent(headAndBody, 'name', 'description'),
    h1,
    heroSubtitle: subtitleMatch ? stripTags(subtitleMatch[1]) : '',
    hasPasswordInput,
    hasChallengeMarker,
    bodyTextSample,
    isBlankCanvas: bodyTextSample.length === 0,
  };
}

export async function preflightAndResolveRedirects(
  entryUrl: URL,
  allowedDomains: readonly string[],
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<PreflightResult> {
  const MAX_HOPS = 3;
  const visited = new Set<string>([entryUrl.toString()]);
  let currentUrl = entryUrl;
  let matchedApex = validateEntryUrl(entryUrl.toString(), allowedDomains);
  if (!matchedApex.ok) {
    return { ok: false, code: matchedApex.code, httpStatus: matchedApex.httpStatus, error: matchedApex.error };
  }

  const preflightTimeout = AbortSignal.timeout(5500);
  const combinedSignal =
    typeof (AbortSignal as any).any === 'function' ? (AbortSignal as any).any([signal, preflightTimeout]) : signal;

  try {
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const res = await fetchImpl(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: combinedSignal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; DevSnapKitPreview/1.0; +https://devsnapkit.com)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!location) {
          return {
            ok: false,
            code: 'capture_failed',
            httpStatus: 502,
            error: 'Target site returned an incomplete redirect response.',
          };
        }
        if (hop >= MAX_HOPS) {
          return {
            ok: false,
            code: 'redirect_limit_exceeded',
            httpStatus: 422,
            error: 'Target URL exceeded the maximum of 3 redirects.',
          };
        }
        let resolvedNext: URL;
        try {
          resolvedNext = new URL(location, currentUrl);
        } catch {
          return {
            ok: false,
            code: 'outbound_blocked',
            httpStatus: 403,
            error: 'Redirect destination URL was invalid.',
          };
        }
        const nextValidation = validateEntryUrl(resolvedNext.toString(), allowedDomains);
        if (!nextValidation.ok) {
          return {
            ok: false,
            code: 'outbound_blocked',
            httpStatus: 403,
            error:
              nextValidation.code === 'ssrf_blocked'
                ? 'Redirect points to a blocked private or non-standard address.'
                : 'Redirect points outside the allowlisted public domains and was blocked.',
          };
        }
        const normalizedNext = nextValidation.url.toString();
        if (visited.has(normalizedNext)) {
          return {
            ok: false,
            code: 'redirect_loop',
            httpStatus: 422,
            error: 'Target URL redirected in a loop.',
          };
        }
        visited.add(normalizedNext);
        currentUrl = nextValidation.url;
        matchedApex = nextValidation;
        continue;
      }

      if (res.status === 401 || res.status === 403 || res.status === 429) {
        await res.body?.cancel().catch(() => {});
        return {
          ok: false,
          code: 'login_or_challenge_wall',
          httpStatus: 422,
          error: `Site returned HTTP ${res.status} (restricted or rate-protected). Upload your screenshot locally instead.`,
        };
      }

      if (res.status >= 400) {
        await res.body?.cancel().catch(() => {});
        return {
          ok: false,
          code: 'capture_failed',
          httpStatus: 422,
          error: `Target URL returned HTTP ${res.status}. Check the address or upload a local screenshot.`,
        };
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        await res.body?.cancel().catch(() => {});
        return {
          ok: false,
          code: 'invalid_url',
          httpStatus: 400,
          error: 'Target URL must point to a public web page (HTML).',
        };
      }

      let html = '';
      if (res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let bytes = 0;
        while (bytes < 131_072) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          html += decoder.decode(value, { stream: true });
        }
        html += decoder.decode();
        await reader.cancel().catch(() => {});
      }

      return {
        ok: true,
        finalUrl: currentUrl,
        matchedApex: matchedApex.matchedApex,
        redirects: hop,
        signals: extractHtmlPreflightSignals(html, currentUrl.hostname.toLowerCase(), res.status),
      };
    }
  } catch (err: any) {
    if (signal.aborted) {
      return { ok: false, code: 'capture_timeout', httpStatus: 504, error: 'Request cancelled or timed out.' };
    }
    if (err?.name === 'TimeoutError' || preflightTimeout.aborted) {
      return {
        ok: false,
        code: 'capture_timeout',
        httpStatus: 504,
        error: 'Target website took too long to respond (>5.5s preflight timeout).',
      };
    }
    return {
      ok: false,
      code: 'capture_failed',
      httpStatus: 502,
      error: 'Could not reach the target website. Upload a local screenshot instead.',
    };
  }

  return {
    ok: false,
    code: 'redirect_limit_exceeded',
    httpStatus: 422,
    error: 'Target URL exceeded the maximum redirect hops.',
  };
}
