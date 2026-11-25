import puppeteer, { type Browser, type BrowserContext, type HTTPRequest, type Page } from '@cloudflare/puppeteer';
import { buildGuardrailsPolicy, classifyOutboundRequest } from './security';
import { detectLoginOrChallenge, extractCopyByRules } from './extract';
import type { ExtractedSignals, UrlKitErrorCode, WorkerEnv } from './types';

export type BrowserCaptureResult =
  | {
      ok: true;
      status: 'ready' | 'degraded';
      degradedReason?: string;
      captureKind?: 'product_ui' | 'website_hero';
      screenshotDataUrl: string | null;
      screenshotWidth?: number;
      screenshotHeight?: number;
      secondaryScreenshotDataUrl?: string | null;
      secondaryScreenshotWidth?: number;
      secondaryScreenshotHeight?: number;
      logoDataUrl?: string | null;
      signals: ExtractedSignals;
    }
  | {
      ok: false;
      code: Extract<
        UrlKitErrorCode,
        'outbound_blocked' | 'login_or_challenge_wall' | 'capture_timeout' | 'capture_failed' | 'cancelled' | 'rate_limited'
      >;
      httpStatus: 403 | 422 | 429 | 499 | 502 | 504;
      error: string;
    };

export interface CaptureOptions {
  finalUrl: URL;
  matchedApex: string;
  allowedStaticAssetDomains: readonly string[];
  publicWebMode?: boolean;
  preflightSignals: ExtractedSignals;
  env: WorkerEnv;
  signal: AbortSignal;
}

const SAFE_KNOWN_COOKIE_SELECTORS = [
  '#onetrust-banner-sdk',
  '#onetrust-consent-sdk',
  '#CybotCookiebotDialog',
  '.cc-window',
  '[data-cookiebanner]',
  '#cookie-law-info-bar',
];

const ALLOWED_LOGO_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function fetchSafeLogoDataUrl(
  logoUrl: string | undefined,
  matchedApex: string,
  staticSet: ReadonlySet<string>,
  publicWebMode: boolean,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  if (!logoUrl) return null;
  if (classifyOutboundRequest(logoUrl, 'image', matchedApex, staticSet, { publicWebMode }) !== 'allow') {
    return null;
  }
  const logoTimeout = AbortSignal.timeout(1500);
  const combinedSignal =
    typeof (AbortSignal as any).any === 'function' ? (AbortSignal as any).any([signal, logoTimeout]) : signal;
  try {
    const res = await fetchImpl(logoUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: combinedSignal,
      headers: { Accept: 'image/svg+xml,image/png,image/webp,image/*;q=0.8' },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_LOGO_CONTENT_TYPES.includes(contentType)) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 65_536) return null;
    return `data:${contentType};base64,${uint8ToBase64(buf)}`;
  } catch {
    return null;
  }
}

export async function captureWithBrowserRun(options: CaptureOptions): Promise<BrowserCaptureResult> {
  const { finalUrl, matchedApex, allowedStaticAssetDomains, preflightSignals, env, signal } = options;

  if (!env.MYBROWSER) {
    return {
      ok: false,
      code: 'capture_failed',
      httpStatus: 503 as any,
      error: 'Browser Rendering binding (MYBROWSER) is not configured.',
    };
  }

  const startedAt = Date.now();

  const timeoutMs = Math.min(10_000, Math.max(3_000, Number(env.URL_KIT_CAPTURE_TIMEOUT_MS || 10_000)));
  const maxRequests = Math.max(10, Number(env.URL_KIT_MAX_REQUESTS || 60));
  const maxBytes = Math.max(512_000, Number(env.URL_KIT_MAX_BYTES || 8_388_608));
  const publicWebMode = Boolean(options.publicWebMode);
  const staticSet = new Set(allowedStaticAssetDomains.map(d => d.trim().toLowerCase()).filter(Boolean));
  const browserLaunchOptions = publicWebMode ? undefined : { guardrails: buildGuardrailsPolicy(matchedApex, allowedStaticAssetDomains) };

  const sessionController = new AbortController();
  let timedOut = false;
  let hardViolation: string | null = null;
  let resourceLimitError: string | null = null;
  let navigationHttpStatus = preflightSignals.httpStatus;

  const timer = setTimeout(() => {
    timedOut = true;
    sessionController.abort(new Error('capture_timeout'));
  }, timeoutMs);

  const onCallerAbort = () => sessionController.abort(new Error('cancelled'));
  if (signal.aborted) onCallerAbort();
  else signal.addEventListener('abort', onCallerAbort, { once: true });

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;
  let launchRateLimited = false;

  try {
    const raceWithAbort = <T>(promise: Promise<T>): Promise<T> => {
      if (sessionController.signal.aborted) {
        return Promise.reject(sessionController.signal.reason || new Error('aborted'));
      }
      return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(sessionController.signal.reason || new Error('aborted'));
        sessionController.signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
          value => {
            sessionController.signal.removeEventListener('abort', onAbort);
            resolve(value);
          },
          err => {
            sessionController.signal.removeEventListener('abort', onAbort);
            reject(err);
          }
        );
      });
    };

    try {
      browser = await raceWithAbort(
        browserLaunchOptions ? puppeteer.launch(env.MYBROWSER, browserLaunchOptions) : puppeteer.launch(env.MYBROWSER)
      );
    } catch (launchErr: any) {
      const msg = String(launchErr?.message || launchErr || '');
      if (/\b429\b|rate\s*limit|too\s+many/i.test(msg)) {
        launchRateLimited = true;
      }
      throw launchErr;
    }
    context = await raceWithAbort(browser.createBrowserContext());
    page = await raceWithAbort(context.newPage());
    await raceWithAbort(page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 }));
    await raceWithAbort(page.setRequestInterception(true));

    let totalIntercepted = 0;
    let allowedRequestCount = 0;
    let totalBytes = 0;

    page.on('request', (req: HTTPRequest) => {
      totalIntercepted += 1;
      if (totalIntercepted > maxRequests * 3) {
        resourceLimitError = 'Page exceeded maximum subresource request limit.';
        req.abort('failed').catch(() => {});
        sessionController.abort(new Error('resource_limit'));
        return;
      }

      const decision = classifyOutboundRequest(req.url(), req.resourceType(), matchedApex, staticSet, { publicWebMode });
      if (decision === 'allow') {
        allowedRequestCount += 1;
        if (allowedRequestCount > maxRequests) {
          if (publicWebMode) {
            req.abort('blockedbyclient').catch(() => {});
            return;
          }
          resourceLimitError = 'Page exceeded maximum subresource request limit.';
          req.abort('failed').catch(() => {});
          sessionController.abort(new Error('resource_limit'));
          return;
        }
        req.continue().catch(() => {});
        return;
      }
      if (decision === 'silent_block') {
        req.abort('blockedbyclient').catch(() => {});
        return;
      }

      hardViolation = 'Blocked disallowed outbound network request during page capture.';
      req.abort('accessdenied').catch(() => {});
      sessionController.abort(new Error('outbound_blocked'));
    });

    page.on('requestfailed', (req: HTTPRequest) => {
      const decision = classifyOutboundRequest(req.url(), req.resourceType(), matchedApex, staticSet, { publicWebMode });
      if (decision === 'hard_violation') {
        hardViolation = 'Blocked disallowed outbound network request during page capture.';
        sessionController.abort(new Error('outbound_blocked'));
      }
    });

    page.on('response', async res => {
      try {
        if (res.url() === finalUrl.toString()) {
          navigationHttpStatus = res.status();
        }
        const cl = Number(res.headers()['content-length'] || 0);
        let bytes = Number.isFinite(cl) && cl > 0 ? cl : 0;
        if (!bytes && res.status() >= 200 && res.status() < 300) {
          const buf = await res.buffer().catch(() => null);
          bytes = buf ? buf.byteLength : 0;
        }
        totalBytes += bytes;
        if (totalBytes > maxBytes) {
          resourceLimitError = 'Page exceeded maximum downloaded byte limit.';
          sessionController.abort(new Error('resource_limit'));
        }
      } catch {
        // Ignore streaming / aborted response inspection errors
      }
    });

    const navResponse = await raceWithAbort(
      page.goto(finalUrl.toString(), { waitUntil: 'domcontentloaded', timeout: Math.max(2000, timeoutMs - 1000) })
    );
    if (navResponse) {
      navigationHttpStatus = navResponse.status();
    }

    if (hardViolation) {
      return { ok: false, code: 'outbound_blocked', httpStatus: 403, error: hardViolation };
    }
    if ([401, 403, 429].includes(navigationHttpStatus)) {
      return {
        ok: false,
        code: 'login_or_challenge_wall',
        httpStatus: 422,
        error: `Target site returned HTTP ${navigationHttpStatus}. Upload your screenshot locally instead.`,
      };
    }

    // Bounded wait for client-side SPA hydration (up to 2.2s) and fonts (up to 1.2s)
    await raceWithAbort(
      page
        .waitForFunction(
          () => {
            const doc = (globalThis as any).document;
            const h1 = doc?.querySelector('h1');
            const bodyLen = ((doc?.body?.innerText as string | undefined) || '').trim().length;
            return Boolean(h1 && ((h1.textContent as string | undefined) || '').trim().length > 0) || bodyLen > 40;
          },
          { timeout: 2200 }
        )
        .catch(() => {})
    );

    await raceWithAbort(
      page
        .evaluate(() => {
          const doc = (globalThis as any).document;
          return Promise.race([
            doc?.fonts ? doc.fonts.ready : Promise.resolve(),
            new Promise(resolve => setTimeout(resolve, 1200)),
          ]);
        })
        .catch(() => {})
    );

    // Small settle delay for post-hydration paint + queued subresource probes
    await raceWithAbort(new Promise(resolve => setTimeout(resolve, 250)));

    if (hardViolation) {
      return { ok: false, code: 'outbound_blocked', httpStatus: 403, error: hardViolation };
    }

    const domSignals = await raceWithAbort(
      page.evaluate((cookieSelectors: string[]) => {
        const win = globalThis as any;
        const doc = win.document;
        const getStyle = win.getComputedStyle;
        const HtmlEl = win.HTMLElement;

        for (const selector of cookieSelectors) {
          for (const el of Array.from(doc.querySelectorAll(selector)) as any[]) {
            const style = getStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky' || style.zIndex !== 'auto') {
              el.style.setProperty('display', 'none', 'important');
            }
          }
        }

        // Hide slim top announcement / promo bars above the navbar so hero captures start cleanly
        const promoRe = /\b(?:\d+%\s*off|first\s+\d+\s+users|use\s+code|launch\s+offer|we['’]re\s+live)\b/i;
        for (const el of Array.from(doc.querySelectorAll('body > div, body > aside, header > div, header > a')) as any[]) {
          if (el.querySelector('nav, h1, input')) continue;
          const r = el.getBoundingClientRect();
          if (r.top <= 12 && r.height >= 24 && r.height <= 68 && r.width >= 900) {
            const cls = String(el.className || '').toLowerCase();
            const txt = ((el.innerText as string | undefined) || '').trim();
            if (
              (cls.includes('announcement') || cls.includes('promo') || cls.includes('top-bar') || cls.includes('topbar')) ||
              (txt.length > 0 && txt.length <= 140 && promoRe.test(txt))
            ) {
              el.style.setProperty('display', 'none', 'important');
            }
          }
        }

        const isVisible = (el: any): boolean => {
          if (!el || (HtmlEl && !(el instanceof HtmlEl))) return false;
          const style = getStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 1 && rect.height > 1;
        };

        const meta = (attr: 'name' | 'property', val: string) =>
          (doc.querySelector(`meta[${attr}="${val}"]`)?.getAttribute('content') || '').trim();

        const visibleH1 = (Array.from(doc.querySelectorAll('h1')) as any[]).find(isVisible);
        const subtitleSelectors = [
          'main h1 + p',
          'section h1 + p',
          '.hero-subtitle',
          '[class*="subtitle"]',
          '[class*="lead"]',
          'main p',
        ];
        let heroSubtitle = '';
        for (const sel of subtitleSelectors) {
          const candidate = (Array.from(doc.querySelectorAll(sel)) as any[]).find(el => {
            if (!isVisible(el)) return false;
            const t = ((el.innerText as string | undefined) || '').trim();
            return t.length >= 16 && t.length <= 360;
          });
          if (candidate) {
            heroSubtitle = (candidate.innerText as string).trim();
            break;
          }
        }

        const hasPasswordInput = (Array.from(doc.querySelectorAll('input[type="password"]')) as any[]).some(isVisible);
        const bodyText = ((doc.body?.innerText as string | undefined) || '').trim();
        const bodyLower = `${doc.title || ''}\n${bodyText.slice(0, 1200)}`.toLowerCase();
        const hasChallengeMarker =
          bodyLower.includes('just a moment') ||
          bodyLower.includes('verify you are human') ||
          bodyLower.includes('checking your browser') ||
          bodyLower.includes('attention required');

        const rect = doc.body?.getBoundingClientRect();
        const isBlankCanvas = bodyText.length === 0 && (!rect || rect.height < 16);

        const parseColor = (raw: string | null | undefined): [number, number, number] | null => {
          if (!raw) return null;
          const clean = raw.trim().toLowerCase();
          if (clean.startsWith('#')) {
            let hex = clean.slice(1);
            if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
            if (hex.length >= 6) {
              const r = parseInt(hex.slice(0, 2), 16);
              const g = parseInt(hex.slice(2, 4), 16);
              const b = parseInt(hex.slice(4, 6), 16);
              if ([r, g, b].every(Number.isFinite)) return [r, g, b];
            }
          }
          const m = clean.match(/rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)(?:\s*[,/]\s*([0-9.]+))?/);
          if (!m) return null;
          const alpha = m[4] !== undefined ? Number(m[4]) : 1;
          if (Number.isFinite(alpha) && alpha < 0.2) return null;
          return [Number(m[1]), Number(m[2]), Number(m[3])];
        };

        const toHex = ([r, g, b]: [number, number, number]) =>
          '#' + [r, g, b].map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');

        const rgbMetrics = ([r, g, b]: [number, number, number]) => {
          const max = Math.max(r, g, b) / 255;
          const min = Math.min(r, g, b) / 255;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const sat = max === 0 ? 0 : (max - min) / max;
          return { lum, sat };
        };

        const bodyBgRgb =
          parseColor(getStyle(doc.body)?.backgroundColor) ||
          parseColor(getStyle(doc.documentElement)?.backgroundColor) ||
          [255, 255, 255];
        const backgroundColor = toHex(bodyBgRgb);
        const surfaceMode: 'light' | 'dark' = rgbMetrics(bodyBgRgb).lum < 0.42 ? 'dark' : 'light';

        let accentColor = '';
        const themeMetaRgb = parseColor(meta('name', 'theme-color'));
        if (themeMetaRgb) {
          const m = rgbMetrics(themeMetaRgb);
          if (m.sat >= 0.2 && m.lum > 0.08 && m.lum < 0.85) accentColor = toHex(themeMetaRgb);
        }
        if (!accentColor) {
          const accentSelectors = [
            'main a[class*="btn"]',
            'main a[class*="button"]',
            'main button',
            '.btn',
            '.button',
            '[class*="cta"]',
            '.badge',
            '.pill',
            '[class*="eyebrow"]',
            '[class*="brand-badge"]',
          ];
          for (const sel of accentSelectors) {
            for (const el of (Array.from(doc.querySelectorAll(sel)) as any[]).slice(0, 12)) {
              if (!isVisible(el)) continue;
              const st = getStyle(el);
              for (const candidateRaw of [st?.backgroundColor, st?.borderColor, st?.color]) {
                const rgb = parseColor(candidateRaw);
                if (!rgb) continue;
                const m = rgbMetrics(rgb);
                if (m.sat >= 0.25 && m.lum >= 0.08 && m.lum <= 0.82) {
                  accentColor = toHex(rgb);
                  break;
                }
              }
              if (accentColor) break;
            }
            if (accentColor) break;
          }
        }
        if (!accentColor) accentColor = '#4f46e5';

        const eyebrowEl = (Array.from(doc.querySelectorAll('main .eyebrow, section .eyebrow, main [class*="eyebrow"], main .badge, main [class*="pill"]')) as any[]).find(isVisible);
        const eyebrowHint = eyebrowEl ? (((eyebrowEl.innerText as string) || '').replace(/\s+/g, ' ').trim().slice(0, 40)) : '';

        const SKIP_CTA_RE = /^(?:log\s*in|sign\s*in|login|pricing|docs|blog|features|about|resources|product|free\s*tools|contact)$/i;
        const ctaEl = (
          Array.from(doc.querySelectorAll('main a[class*="btn"], main a[class*="button"], main button, .hero a[href], section button, section a[class*="cta"], header a[class*="btn"], header button')) as any[]
        ).find(el => {
          if (!isVisible(el)) return false;
          const t = ((el.innerText as string) || '').replace(/\s+/g, ' ').trim();
          return t.length >= 3 && t.length <= 26 && !SKIP_CTA_RE.test(t);
        });
        const ctaText = ctaEl ? ((ctaEl.innerText as string) || '').replace(/\s+/g, ' ').trim() : '';

        // Brand SVG / Logo / Favicon candidate extraction
        let inlineLogoSvg = '';
        for (const svgEl of (Array.from(doc.querySelectorAll('header svg, nav svg')) as any[]).slice(0, 8)) {
          if (!isVisible(svgEl)) continue;
          const r = svgEl.getBoundingClientRect();
          if (r.width >= 16 && r.width <= 72 && r.height >= 16 && r.height <= 72) {
            const ar = Math.max(r.width, r.height) / Math.max(1, Math.min(r.width, r.height));
            if (ar <= 1.8) {
              const rawSvg = String(svgEl.outerHTML || '');
              if (rawSvg.length > 0 && rawSvg.length <= 8192 && !/<script/i.test(rawSvg)) {
                inlineLogoSvg = rawSvg.includes('xmlns=') ? rawSvg : rawSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
                break;
              }
            }
          }
        }

        let logoUrl = '';
        const absUrl = (raw: string | null | undefined): string => {
          if (!raw) return '';
          try {
            return new URL(raw, win.location.href).href;
          } catch {
            return '';
          }
        };
        const headerImg = (Array.from(doc.querySelectorAll('header img[src], nav img[src]')) as any[]).find(img => {
          if (!isVisible(img)) return false;
          const r = img.getBoundingClientRect();
          const ar = Math.max(r.width, r.height) / Math.max(1, Math.min(r.width, r.height));
          return r.width >= 16 && r.width <= 160 && r.height >= 16 && r.height <= 80 && ar <= 2.2;
        });
        const iconCandidates = [
          doc.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
          doc.querySelector('link[rel="icon"][type="image/svg+xml"]')?.getAttribute('href'),
          doc.querySelector('link[rel="icon"][type="image/png"]')?.getAttribute('href'),
          doc.querySelector('link[rel*="icon"]')?.getAttribute('href'),
          headerImg?.getAttribute('src'),
        ];
        for (const cand of iconCandidates) {
          const resolved = absUrl(cand);
          if (resolved && !resolved.startsWith('data:')) {
            logoUrl = resolved;
            break;
          }
        }

        const highlightSet = new Set<string>();
        const highlightEls = Array.from(
          doc.querySelectorAll('.quest-item span:first-child, [class*="feature"] h3, .card h3, main li, section h2, section h3')
        ) as any[];
        for (const el of highlightEls) {
          if (!isVisible(el)) continue;
          if (el.closest('nav, footer')) continue;
          const t = ((el.innerText as string) || '').replace(/\s+/g, ' ').trim();
          if (t.length >= 5 && t.length <= 56 && t !== visibleH1?.innerText?.trim()) {
            highlightSet.add(t);
          }
          if (highlightSet.size >= 8) break;
        }

        // Secondary Product UI / Dashboard / Workflow Card detector in page coordinates
        let secondaryVisualClip: { pageX: number; pageY: number; width: number; height: number } | null = null;
        const containsH1 = (el: any) => Boolean(visibleH1 && (el === visibleH1 || el.contains(visibleH1)));
        const candidateMap = new Map<any, number>();
        const addCandidate = (el: any, bonus: number) => {
          if (!el || !isVisible(el) || containsH1(el)) return;
          if (el.closest('header, nav, footer')) return;
          candidateMap.set(el, (candidateMap.get(el) || 0) + bonus);
        };

        const uiSelectors = [
          '.app-card',
          '[class*="app-card"]',
          '[class*="dashboard"]',
          '[class*="overview"]',
          '[class*="mockup"]',
          '[class*="preview"]',
          '[class*="showcase"]',
          '[class*="demo"]',
          '[class*="widget"]',
          '[class*="quest"]',
          '[class*="workflow"]',
          '[class*="metric"]',
          'main figure',
        ];
        for (const sel of uiSelectors) {
          for (const el of Array.from(doc.querySelectorAll(sel)) as any[]) {
            addCandidate(el, 45);
          }
        }
        for (const el of Array.from(doc.querySelectorAll('main img, main canvas, section img, section canvas')) as any[]) {
          addCandidate(el, 30);
        }
        if (visibleH1) {
          let ancestor = visibleH1.parentElement;
          for (let depth = 0; depth < 4 && ancestor && ancestor !== doc.body; depth++) {
            const st = getStyle(ancestor);
            if (st && (st.display.includes('grid') || st.display.includes('flex'))) {
              const kids = (Array.from(ancestor.children) as any[]).filter(k => isVisible(k) && !containsH1(k));
              for (const kid of kids) {
                addCandidate(kid, 28);
              }
            }
            ancestor = ancestor.parentElement;
          }
        }

        let bestScore = -1;
        let bestRect: { pageX: number; pageY: number; width: number; height: number } | null = null;
        const scrollX = win.scrollX || 0;
        const scrollY = win.scrollY || 0;
        for (const [el, baseScore] of candidateMap.entries()) {
          const r = el.getBoundingClientRect();
          const pageTop = r.top + scrollY;
          const pageLeft = r.left + scrollX;
          if (pageTop < 40 || pageTop > 1700 || pageLeft < 0 || r.right > 1440) continue;
          if (r.width < 300 || r.height < 200 || r.width > 1160 || r.height > 760) continue;
          const ar = r.width / r.height;
          if (ar < 0.85 || ar > 2.35) continue;

          const st = getStyle(el);
          let score = baseScore;
          if (st?.boxShadow && st.boxShadow !== 'none') score += 16;
          if (parseFloat(st?.borderRadius || '0') >= 8) score += 10;
          if (pageTop >= 350 && pageTop <= 1300) score += 10;
          if (r.width >= 420 && r.width <= 1040) score += 8;
          const pad = 16;
          const pageX = Math.max(0, Math.floor(pageLeft - pad));
          const pageY = Math.max(0, Math.floor(pageTop - pad));
          const width = Math.min(1440 - pageX, Math.ceil(r.width + pad * 2));
          const height = Math.min(860, Math.ceil(r.height + pad * 2));
          if (width >= 280 && height >= 180 && score >= 40 && score > bestScore) {
            bestScore = score;
            bestRect = { pageX, pageY, width, height };
          }
        }
        secondaryVisualClip = bestRect;

        return {
          lang: doc.documentElement?.lang || 'en',
          title: doc.title || '',
          ogSiteName: meta('property', 'og:site_name'),
          ogTitle: meta('property', 'og:title'),
          ogDescription: meta('property', 'og:description'),
          metaDescription: meta('name', 'description'),
          h1: visibleH1 ? ((visibleH1.innerText as string) || '').trim() : '',
          heroSubtitle,
          hasPasswordInput,
          hasChallengeMarker,
          bodyTextSample: bodyText.slice(0, 1000),
          isBlankCanvas,
          featureHighlights: [...highlightSet],
          ctaText,
          eyebrowHint,
          inlineLogoSvg,
          logoUrl,
          brandTheme: {
            accentColor,
            backgroundColor,
            surfaceMode,
          },
          secondaryVisualClip,
        };
      }, SAFE_KNOWN_COOKIE_SELECTORS)
    );

    const mergedSignals: ExtractedSignals = {
      httpStatus: navigationHttpStatus,
      finalHostname: finalUrl.hostname.toLowerCase(),
      lang: domSignals.lang || preflightSignals.lang,
      title: domSignals.title || preflightSignals.title,
      ogSiteName: domSignals.ogSiteName || preflightSignals.ogSiteName,
      ogTitle: domSignals.ogTitle || preflightSignals.ogTitle,
      ogDescription: domSignals.ogDescription || preflightSignals.ogDescription,
      metaDescription: domSignals.metaDescription || preflightSignals.metaDescription,
      h1: domSignals.h1 || preflightSignals.h1,
      heroSubtitle: domSignals.heroSubtitle || preflightSignals.heroSubtitle,
      hasPasswordInput: domSignals.hasPasswordInput,
      hasChallengeMarker: domSignals.hasChallengeMarker,
      bodyTextSample: domSignals.bodyTextSample || preflightSignals.bodyTextSample,
      isBlankCanvas: domSignals.isBlankCanvas,
      featureHighlights: domSignals.featureHighlights,
      ctaText: domSignals.ctaText,
      eyebrowHint: domSignals.eyebrowHint,
      brandTheme: domSignals.brandTheme,
    };

    const challenge = detectLoginOrChallenge(mergedSignals);
    if (challenge.blocked) {
      return {
        ok: false,
        code: 'login_or_challenge_wall',
        httpStatus: 422,
        error: `${challenge.reason}. DevSnapKit never bypasses login walls or human checks — upload a local screenshot instead.`,
      };
    }

    if (mergedSignals.isBlankCanvas) {
      const fallback = extractCopyByRules(preflightSignals);
      if (fallback.trustworthy) {
        return {
          ok: true,
          status: 'degraded',
          degradedReason: 'Website rendered a blank viewport; returning verified text draft only.',
          screenshotDataUrl: null,
          signals: preflightSignals,
        };
      }
      return {
        ok: false,
        code: 'capture_failed',
        httpStatus: 422,
        error: 'Website rendered an empty viewport. Upload a local screenshot instead.',
      };
    }

    const captureKind: 'product_ui' | 'website_hero' = 'website_hero';
    const screenshotWidth = 1440;
    const screenshotHeight = 900;

    const base64 = (await raceWithAbort(
      page.screenshot({
        type: 'jpeg',
        quality: 88,
        fullPage: false,
        encoding: 'base64',
      })
    )) as string;

    let secondaryScreenshotDataUrl: string | null = null;
    let secondaryScreenshotWidth: number | undefined;
    let secondaryScreenshotHeight: number | undefined;

    const secClip = domSignals.secondaryVisualClip;
    const remainingBudgetMs = timeoutMs - (Date.now() - startedAt);
    if (secClip && remainingBudgetMs >= 2200 && !hardViolation && !signal.aborted) {
      try {
        const scrollTargetY = Math.max(0, Math.floor(secClip.pageY - 60));
        const clipRect = await raceWithAbort(
          page.evaluate(
            (targetScrollY: number, pageX: number, pageY: number, width: number, height: number) => {
              const win = globalThis as any;
              win.scrollTo(0, targetScrollY);
              const actualY = win.scrollY || 0;
              const viewX = Math.max(0, Math.min(1440 - 280, pageX));
              const viewY = Math.max(0, Math.min(900 - 180, pageY - actualY));
              const clampedW = Math.min(1440 - viewX, width);
              const clampedH = Math.min(900 - viewY, height);
              if (clampedW < 280 || clampedH < 180) return null;
              return { x: viewX, y: viewY, width: clampedW, height: clampedH };
            },
            scrollTargetY,
            secClip.pageX,
            secClip.pageY,
            secClip.width,
            secClip.height
          )
        );
        await raceWithAbort(new Promise(resolve => setTimeout(resolve, 100)));
        if (clipRect && !hardViolation && !signal.aborted) {
          const secBase64 = (await raceWithAbort(
            page.screenshot({
              type: 'jpeg',
              quality: 86,
              clip: clipRect,
              encoding: 'base64',
            })
          )) as string;
          if (secBase64) {
            secondaryScreenshotDataUrl = `data:image/jpeg;base64,${secBase64}`;
            secondaryScreenshotWidth = clipRect.width;
            secondaryScreenshotHeight = clipRect.height;
          }
        }
      } catch {
        // Optional secondary detail card capture must never break primary hero capture
      }
    }

    let logoDataUrl: string | null = null;
    if (domSignals.inlineLogoSvg) {
      try {
        logoDataUrl = `data:image/svg+xml;base64,${uint8ToBase64(new TextEncoder().encode(domSignals.inlineLogoSvg))}`;
      } catch {
        logoDataUrl = null;
      }
    }
    if (!logoDataUrl && domSignals.logoUrl && !hardViolation && !signal.aborted) {
      logoDataUrl = await fetchSafeLogoDataUrl(domSignals.logoUrl, matchedApex, staticSet, publicWebMode, signal);
    }

    if (hardViolation) {
      return { ok: false, code: 'outbound_blocked', httpStatus: 403, error: hardViolation };
    }
    if (signal.aborted) {
      return { ok: false, code: 'cancelled', httpStatus: 499, error: 'Request was cancelled.' };
    }

    return {
      ok: true,
      status: 'ready',
      captureKind,
      screenshotDataUrl: `data:image/jpeg;base64,${base64}`,
      screenshotWidth,
      screenshotHeight,
      ...(secondaryScreenshotDataUrl
        ? {
            secondaryScreenshotDataUrl,
            secondaryScreenshotWidth,
            secondaryScreenshotHeight,
          }
        : {}),
      ...(logoDataUrl ? { logoDataUrl } : {}),
      signals: mergedSignals,
    };
  } catch (err: any) {
    if (hardViolation) {
      return { ok: false, code: 'outbound_blocked', httpStatus: 403, error: hardViolation };
    }
    if (signal.aborted) {
      return { ok: false, code: 'cancelled', httpStatus: 499, error: 'Request was cancelled.' };
    }
    if (launchRateLimited) {
      return {
        ok: false,
        code: 'rate_limited',
        httpStatus: 429,
        error: 'Browser service is temporarily rate-limited. Retry in 20 seconds or upload a local screenshot.',
      };
    }

    const preflightChallenge = detectLoginOrChallenge(preflightSignals);
    if (preflightChallenge.blocked) {
      return {
        ok: false,
        code: 'login_or_challenge_wall',
        httpStatus: 422,
        error: `${preflightChallenge.reason}. Upload a local screenshot instead.`,
      };
    }

    const preflightCopy = extractCopyByRules(preflightSignals);
    if (preflightCopy.trustworthy && (timedOut || resourceLimitError || err)) {
      return {
        ok: true,
        status: 'degraded',
        degradedReason: timedOut
          ? 'Website rendering timed out, so verified page copy is ready with a local screenshot placeholder.'
          : 'Website screenshot could not finish cleanly, so verified page copy is ready with a local screenshot placeholder.',
        screenshotDataUrl: null,
        signals: preflightSignals,
      };
    }

    if (timedOut) {
      return {
        ok: false,
        code: 'capture_timeout',
        httpStatus: 504,
        error: 'Capturing the website hero timed out (>10s). Upload a local screenshot instead.',
      };
    }

    return {
      ok: false,
      code: 'capture_failed',
      httpStatus: 502,
      error: resourceLimitError || 'Could not capture website hero. Upload a local screenshot instead.',
    };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onCallerAbort);
    await page?.close().catch(() => {});
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}
