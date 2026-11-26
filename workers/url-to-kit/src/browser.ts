import puppeteer, { type Browser, type BrowserContext, type HTTPRequest, type Page } from '@cloudflare/puppeteer';
import { buildGuardrailsPolicy, classifyOutboundRequest } from './security';
import { detectLoginOrChallenge, extractCopyByRules } from './extract';
import type { CapturedVisualCandidate, ExtractedSignals, UrlKitErrorCode, WorkerEnv } from './types';

export interface RawVisualCandidate {
  id: string;
  pageX: number;
  pageY: number;
  width: number;
  height: number;
  baseBonus: number;
  hasShadow: boolean;
  hasRounded: boolean;
  loadedImageCount: number;
  videoCount: number;
  canvasCount: number;
  svgIllustrationCount: number;
  uiWidgetCount: number;
  textLen: number;
  containsH1: boolean;
  hasStrongMedia: boolean;
  isInteractiveDemo: boolean;
  captionHint?: string;
  computedScore?: number;
}

export function isVisuallyBlankJpeg(base64: string, width: number, height: number): boolean {
  if (!base64 || width <= 0 || height <= 0) return true;
  const approxBytes = (base64.length * 3) / 4;
  const bytesPerPixel = approxBytes / (width * height);
  return bytesPerPixel < 0.032;
}

function rectIou(a: RawVisualCandidate, b: RawVisualCandidate): number {
  const x1 = Math.max(a.pageX, b.pageX);
  const y1 = Math.max(a.pageY, b.pageY);
  const x2 = Math.min(a.pageX + a.width, b.pageX + b.width);
  const y2 = Math.min(a.pageY + a.height, b.pageY + b.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

export function rankVisualCandidates(rawCandidates: RawVisualCandidate[], limit = 3): RawVisualCandidate[] {
  const scored: Array<RawVisualCandidate & { computedScore: number }> = [];
  for (const c of rawCandidates) {
    if (c.width < 340 || c.height < 200 || c.width > 1280 || c.height > 840) continue;
    const hasRealVisual =
      c.loadedImageCount > 0 ||
      c.videoCount > 0 ||
      c.canvasCount > 0 ||
      c.svgIllustrationCount > 0 ||
      c.uiWidgetCount >= 2 ||
      c.isInteractiveDemo;

    if (c.textLen < 8 && !hasRealVisual) continue;
    if (c.textLen > 1200 && c.loadedImageCount === 0 && c.videoCount === 0 && c.canvasCount === 0) continue;
    if (c.containsH1 && !c.hasStrongMedia) continue;

    let score = hasRealVisual ? c.baseBonus : Math.min(c.baseBonus, 14);
    score += Math.min(48, c.loadedImageCount * 22);
    if (c.videoCount > 0) score += 44;
    if (c.canvasCount > 0) score += 38;
    score += Math.min(28, c.svgIllustrationCount * 14);
    score += Math.min(28, c.uiWidgetCount * 6);
    if (c.isInteractiveDemo) score += 24;
    if (c.hasShadow) score += 12;
    if (c.hasRounded) score += 8;

    const ar = c.width / Math.max(1, c.height);
    if (ar >= 1.2 && ar <= 2.05) score += 14;
    else if (ar < 0.85 || ar > 2.45) score -= 18;

    if (c.width >= 820 && c.height >= 460) score += 32;
    else if (c.width >= 520 && c.width <= 1220) score += 14;
    if (c.pageY >= 240 && c.pageY <= 2800) score += 16;
    else if (c.pageY > 3600) score -= 15;

    if (c.textLen > 650 && !c.hasStrongMedia) score -= 22;

    if (score >= 42) {
      scored.push({ ...c, computedScore: score });
    }
  }

  scored.sort((a, b) => b.computedScore - a.computedScore || a.pageY - b.pageY);

  const selected: Array<RawVisualCandidate & { computedScore: number }> = [];
  for (const cand of scored) {
    const cyCand = cand.pageY + cand.height / 2;
    const overlapsExisting = selected.some(prev => {
      const cyPrev = prev.pageY + prev.height / 2;
      const xOverlap = Math.min(cand.pageX + cand.width, prev.pageX + prev.width) > Math.max(cand.pageX, prev.pageX);
      if (Math.abs(cyCand - cyPrev) < 260 && xOverlap) return true;
      return rectIou(cand, prev) > 0.35;
    });
    if (!overlapsExisting) {
      selected.push(cand);
      if (selected.length >= limit) break;
    }
  }
  return selected;
}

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
      visualCandidates?: CapturedVisualCandidate[];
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

  const timeoutMs = Math.min(20_000, Math.max(3_000, Number(env.URL_KIT_CAPTURE_TIMEOUT_MS || 18_000)));
  const maxRequests = Math.max(10, Number(env.URL_KIT_MAX_REQUESTS || 60));
  const maxBytes = Math.max(512_000, Number(env.URL_KIT_MAX_BYTES || 16_777_216));
  const publicWebMode = Boolean(options.publicWebMode);
  const staticSet = new Set(allowedStaticAssetDomains.map(d => d.trim().toLowerCase()).filter(Boolean));
  const browserLaunchOptions = publicWebMode ? undefined : { guardrails: buildGuardrailsPolicy(matchedApex, allowedStaticAssetDomains) };

  const sessionController = new AbortController();
  let timedOut = false;
  let hardViolation: string | null = null;
  let resourceLimitError: string | null = null;
  let byteBudgetExceeded = false;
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
        if (publicWebMode) {
          req.abort('blockedbyclient').catch(() => {});
          return;
        }
        resourceLimitError = 'Page exceeded maximum subresource request limit.';
        req.abort('failed').catch(() => {});
        sessionController.abort(new Error('resource_limit'));
        return;
      }

      const decision = classifyOutboundRequest(req.url(), req.resourceType(), matchedApex, staticSet, { publicWebMode });
      if (decision === 'allow') {
        if (publicWebMode && byteBudgetExceeded && req.resourceType() !== 'document') {
          req.abort('blockedbyclient').catch(() => {});
          return;
        }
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
        if (!bytes) {
          const cr = res.headers()['content-range'];
          const rangeMatch = cr ? cr.match(/bytes\s+(\d+)-(\d+)\//i) : null;
          if (rangeMatch) {
            const span = Number(rangeMatch[2]) - Number(rangeMatch[1]) + 1;
            if (Number.isFinite(span) && span > 0) bytes = span;
          }
        }
        if (!bytes && !publicWebMode && res.status() >= 200 && res.status() < 300) {
          const buf = await res.buffer().catch(() => null);
          bytes = buf ? buf.byteLength : 0;
        }
        totalBytes += bytes;
        if (totalBytes > maxBytes) {
          if (publicWebMode) {
            byteBudgetExceeded = true;
            return;
          }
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

    // 1. Inspect auth/challenge wall & basic metadata FIRST (never mask login modals!)
    const rawAuthSignals = await raceWithAbort(
      page.evaluate(() => {
        const win = globalThis as any;
        const doc = win.document;
        const getStyle = win.getComputedStyle;
        const HtmlEl = win.HTMLElement;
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
        return {
          lang: doc.documentElement?.lang || 'en',
          title: doc.title || '',
          ogSiteName: meta('property', 'og:site_name'),
          ogTitle: meta('property', 'og:title'),
          ogDescription: meta('property', 'og:description'),
          metaDescription: meta('name', 'description'),
          h1: visibleH1 ? ((visibleH1.innerText as string) || '').trim() : '',
          hasPasswordInput,
          hasChallengeMarker,
          bodyTextSample: bodyText.slice(0, 1000),
          isBlankCanvas,
        };
      })
    );

    const earlySignals: ExtractedSignals = {
      httpStatus: navigationHttpStatus,
      finalHostname: finalUrl.hostname.toLowerCase(),
      lang: rawAuthSignals.lang || preflightSignals.lang,
      title: rawAuthSignals.title || preflightSignals.title,
      ogSiteName: rawAuthSignals.ogSiteName || preflightSignals.ogSiteName,
      ogTitle: rawAuthSignals.ogTitle || preflightSignals.ogTitle,
      ogDescription: rawAuthSignals.ogDescription || preflightSignals.ogDescription,
      metaDescription: rawAuthSignals.metaDescription || preflightSignals.metaDescription,
      h1: rawAuthSignals.h1 || preflightSignals.h1,
      heroSubtitle: preflightSignals.heroSubtitle,
      hasPasswordInput: rawAuthSignals.hasPasswordInput,
      hasChallengeMarker: rawAuthSignals.hasChallengeMarker,
      bodyTextSample: rawAuthSignals.bodyTextSample || preflightSignals.bodyTextSample,
      isBlankCanvas: rawAuthSignals.isBlankCanvas,
    };

    const earlyChallenge = detectLoginOrChallenge(earlySignals);
    if (earlyChallenge.blocked) {
      return {
        ok: false,
        code: 'login_or_challenge_wall',
        httpStatus: 422,
        error: `${earlyChallenge.reason}. DevSnapKit never bypasses login walls or human checks — upload a local screenshot instead.`,
      };
    }

    if (earlySignals.isBlankCanvas) {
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

    // 2. Helper to dismiss ONLY non-auth visual clutter (cookie banners, delayed promo modals, blur backdrops)
    const dismissNonAuthOverlays = async () => {
      await raceWithAbort(
        page!.evaluate((cookieSelectors: string[]) => {
          const win = globalThis as any;
          const doc = win.document;
          const getStyle = win.getComputedStyle;
          const hideEl = (el: any) => {
            if (!el || el.querySelector?.('input[type="password"]')) return;
            el.style.setProperty('display', 'none', 'important');
          };

          // Force instant scroll so programmatic jumps are never delayed by CSS smooth-scroll
          doc.documentElement?.style?.setProperty('scroll-behavior', 'auto', 'important');
          doc.body?.style?.setProperty('scroll-behavior', 'auto', 'important');

          // Click explicit dismiss buttons and close native HTML5 <dialog open> / ARIA modals
          for (const dlg of Array.from(doc.querySelectorAll('dialog, [role="dialog"], [aria-modal="true"]')) as any[]) {
            if (!dlg || dlg.querySelector?.('input[type="password"], main, header nav')) continue;
            const st = getStyle(dlg);
            const isOpenDialog = dlg.tagName === 'DIALOG' && (dlg.hasAttribute?.('open') || dlg.open === true);
            if (!isOpenDialog && (!st || st.display === 'none' || st.visibility === 'hidden')) continue;
            const closeBtn = dlg.querySelector?.(
              'button[aria-label*="close" i], button[aria-label*="dismiss" i], [data-dismiss], button:has(svg)'
            ) as any;
            if (closeBtn && typeof closeBtn.click === 'function') {
              try {
                closeBtn.click();
              } catch {}
            }
            if (typeof dlg.close === 'function') {
              try {
                dlg.close();
              } catch {}
            }
            dlg.removeAttribute?.('open');
            hideEl(dlg);
          }

          for (const selector of cookieSelectors) {
            for (const el of Array.from(doc.querySelectorAll(selector)) as any[]) {
              const style = getStyle(el);
              if (style.position === 'fixed' || style.position === 'sticky' || style.zIndex !== 'auto') {
                hideEl(el);
              }
            }
          }

          // Generic fixed/sticky consent cards & non-auth promo/announcement dialogs
          const consentRe = /\b(?:cookie|consent|privacy\s+preferences|analytics\s+cookies|accept\s+all|manage\s+cookies)\b/i;
          const promoModalRe = /\b(?:new\s+feature|spotlight|announcement|changelog|what['’]s\s+new|subscribe|newsletter|special\s+offer|discount|try\s+[\w\s]{2,24}|close)\b/i;
          for (const el of Array.from(doc.querySelectorAll('section, aside, div[role="dialog"], div[aria-modal="true"], body > div, body > aside')) as any[]) {
            if (!el || el.querySelector?.('input[type="password"]')) continue;
            const st = getStyle(el);
            if (!st || st.display === 'none' || st.visibility === 'hidden') continue;
            const r = el.getBoundingClientRect();
            const isFloating =
              st.position === 'fixed' ||
              st.position === 'sticky' ||
              el.getAttribute?.('aria-modal') === 'true' ||
              el.getAttribute?.('role') === 'dialog';
            if (!isFloating) continue;

            const cls = `${String(el.className || '')} ${String(el.id || '')} ${String(el.getAttribute?.('aria-label') || '')}`.toLowerCase();
            const txt = ((el.innerText as string | undefined) || '').trim();
            const z = parseFloat(st.zIndex || '0');
            const hasBlurOrBackdrop =
              (st.backdropFilter && st.backdropFilter !== 'none') ||
              (st.position === 'fixed' && r.width >= 900 && r.height >= 550 && z >= 20);
            const hasDismissBtn = Boolean(
              el.querySelector?.('button[aria-label*="close" i], button[aria-label*="dismiss" i], [data-dismiss], button svg')
            );

            if ((cls.includes('consent') || cls.includes('cookie') || consentRe.test(txt.slice(0, 320))) && r.height <= 440) {
              hideEl(el);
              continue;
            }
            if (hasBlurOrBackdrop && !el.querySelector?.('main, header nav')) {
              hideEl(el);
              continue;
            }
            if (
              (el.getAttribute?.('role') === 'dialog' || el.getAttribute?.('aria-modal') === 'true' || (st.position === 'fixed' && z >= 30)) &&
              r.width >= 260 &&
              r.width <= 960 &&
              r.height <= 780 &&
              (hasDismissBtn || promoModalRe.test(txt.slice(0, 400)))
            ) {
              hideEl(el);
            }
          }

          // Remove standalone fixed backdrop/blur siblings left open by portals anywhere in body
          for (const el of Array.from(doc.querySelectorAll('body > div, body > aside, [data-portal] > div')) as any[]) {
            if (!el || el.querySelector?.('input[type="password"], main, header, nav')) continue;
            const st = getStyle(el);
            if (!st || st.position !== 'fixed') continue;
            const r = el.getBoundingClientRect();
            const z = parseFloat(st.zIndex || '0');
            if (
              r.width >= 900 &&
              r.height >= 550 &&
              z >= 20 &&
              ((st.backdropFilter && st.backdropFilter !== 'none') || parseFloat(st.opacity || '1') < 0.99 || !((el.innerText || '').trim()))
            ) {
              hideEl(el);
            }
          }

          // Clear accidental blur filters and restore scroll if modal locked it
          for (const el of [doc.documentElement, doc.body, doc.querySelector('main'), ...Array.from(doc.querySelectorAll('body > div'))] as any[]) {
            if (!el) continue;
            const st = getStyle(el);
            if (st?.filter && st.filter.includes('blur')) {
              el.style.setProperty('filter', 'none', 'important');
            }
          }
          if (getStyle(doc.documentElement)?.overflow === 'hidden') {
            doc.documentElement.style.setProperty('overflow', 'auto', 'important');
          }
          if (getStyle(doc.body)?.overflow === 'hidden') {
            doc.body.style.setProperty('overflow', 'auto', 'important');
          }

          // Hide slim top announcement / promo bars above the navbar so hero captures start cleanly
          const promoRe = /\b(?:\d+%\s*off|first\s+\d+\s+users|use\s+code|launch\s+offer|we['’]re\s+live|new\s+feature)\b/i;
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
                hideEl(el);
              }
            }
          }
        }, SAFE_KNOWN_COOKIE_SELECTORS)
      );
    };

    await dismissNonAuthOverlays();

    // 3. Bounded instant scroll-reveal & lazy-media warmup
    if (timeoutMs - (Date.now() - startedAt) >= 4200) {
      const scrollCheckpoints = await raceWithAbort(
        page.evaluate(() => {
          const doc = (globalThis as any).document;
          const maxScroll = Math.max(0, (doc.documentElement?.scrollHeight || 900) - 900);
          return [700, 1450, 2250].filter(y => y <= maxScroll && y > 80);
        })
      );
      for (const targetY of scrollCheckpoints as number[]) {
        await raceWithAbort(
          page.evaluate((y: number) => (globalThis as any).scrollTo({ top: y, left: 0, behavior: 'instant' }), targetY)
        );
        await raceWithAbort(new Promise(resolve => setTimeout(resolve, 110)));
      }
      await raceWithAbort(
        page
          .evaluate(() => {
            const doc = (globalThis as any).document;
            const pendingImgs = (Array.from(doc.querySelectorAll('img')) as any[])
              .filter(img => !img.complete && img.getBoundingClientRect().top < 2600)
              .slice(0, 8);
            if (pendingImgs.length === 0) return Promise.resolve();
            return Promise.race([
              Promise.all(
                pendingImgs.map(
                  img =>
                    new Promise(res => {
                      img.addEventListener('load', res, { once: true });
                      img.addEventListener('error', res, { once: true });
                    })
                )
              ),
              new Promise(res => setTimeout(res, 500)),
            ]);
          })
          .catch(() => {})
      );
      await raceWithAbort(page.evaluate(() => (globalThis as any).scrollTo({ top: 0, left: 0, behavior: 'instant' })));
      await raceWithAbort(new Promise(resolve => setTimeout(resolve, 250)));
      // Second sweep catches delayed promotional modals hydrated after scroll/network settle
      await dismissNonAuthOverlays();
      await raceWithAbort(new Promise(resolve => setTimeout(resolve, 100)));
    }

    const domSignals = await raceWithAbort(
      page.evaluate(() => {
        const win = globalThis as any;
        const doc = win.document;
        const getStyle = win.getComputedStyle;
        const HtmlEl = win.HTMLElement;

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

        // Evaluate whether the initial Hero top (y < 860) already displays a non-text product UI/media showcase
        let heroTopMediaCount = 0;
        for (const img of Array.from(doc.querySelectorAll('main img, section img')) as any[]) {
          if (!isVisible(img) || img.closest('header, nav, footer')) continue;
          const ir = img.getBoundingClientRect();
          if (ir.top >= 60 && ir.bottom <= 920 && ir.width >= 260 && ir.height >= 160 && img.complete && img.naturalWidth >= 220) {
            heroTopMediaCount++;
          }
        }
        const heroTopUiCount = (Array.from(doc.querySelectorAll('.hero-showcase, [class*="app-card"], [class*="dashboard"], [class*="mockup"], main video, main canvas')) as any[])
          .filter(el => {
            if (!isVisible(el) || el.closest('header, nav')) return false;
            const r = el.getBoundingClientRect();
            return r.top >= 60 && r.top <= 760 && r.width >= 360 && r.height >= 200;
          }).length;
        const heroTopVisualScore = heroTopMediaCount * 35 + heroTopUiCount * 40;

        // Multi-region visual showcase scanner (returned raw to Worker TS for unified ranking)
        const containsH1 = (el: any) => Boolean(visibleH1 && (el === visibleH1 || el.contains(visibleH1)));
        const candidateMap = new Map<any, number>();
        const addCandidate = (el: any, bonus: number) => {
          if (!el || !isVisible(el) || containsH1(el)) return;
          if (el.closest('header, nav, footer, [role="dialog"], [aria-modal="true"]')) return;
          candidateMap.set(el, (candidateMap.get(el) || 0) + bonus);
        };

        const uiSelectors = [
          '[class*="hero-showcase"]',
          '[class*="showcase"]',
          '[class*="app-card"]',
          '[class*="dashboard"]',
          '[class*="overview"]',
          '[class*="mockup"]',
          '[class*="preview"]',
          '[class*="editor"]',
          '[class*="studio"]',
          '[class*="demo"]',
          '[class*="widget"]',
          '[class*="quest"]',
          '[class*="workflow"]',
          '[class*="metric"]',
          'main figure',
        ];
        for (const sel of uiSelectors) {
          for (const el of Array.from(doc.querySelectorAll(sel)) as any[]) {
            addCandidate(el, 32);
          }
        }
        for (const el of Array.from(doc.querySelectorAll('main img, main video, main canvas, section img, section video, section canvas')) as any[]) {
          addCandidate(el, 26);
          const container = el.closest('div, figure, article, section');
          if (container && container !== doc.body) {
            addCandidate(container, 18);
          }
        }
        if (visibleH1) {
          let ancestor = visibleH1.parentElement;
          for (let depth = 0; depth < 4 && ancestor && ancestor !== doc.body; depth++) {
            const st = getStyle(ancestor);
            if (st && (st.display.includes('grid') || st.display.includes('flex'))) {
              const kids = (Array.from(ancestor.children) as any[]).filter(k => isVisible(k) && !containsH1(k));
              for (const kid of kids) {
                addCandidate(kid, 20);
              }
            }
            ancestor = ancestor.parentElement;
          }
        }

        const rawCandidates: Array<{
          id: string;
          pageX: number;
          pageY: number;
          width: number;
          height: number;
          baseBonus: number;
          hasShadow: boolean;
          hasRounded: boolean;
          loadedImageCount: number;
          videoCount: number;
          canvasCount: number;
          svgIllustrationCount: number;
          uiWidgetCount: number;
          textLen: number;
          containsH1: boolean;
          hasStrongMedia: boolean;
          isInteractiveDemo: boolean;
          captionHint?: string;
        }> = [];
        const scrollX = win.scrollX || 0;
        const scrollY = win.scrollY || 0;
        let candSeq = 0;
        for (const [el, baseBonus] of candidateMap.entries()) {
          const r = el.getBoundingClientRect();
          const pageTop = r.top + scrollY;
          const pageLeft = r.left + scrollX;
          if (pageTop < 40 || pageTop > 4200 || pageLeft < 0 || pageLeft + r.width > 1445) continue;
          if (r.width < 340 || r.height < 200 || r.width > 1280 || r.height > 840) continue;

          const loadedImageCount = (el.tagName === 'IMG' ? [el] : Array.from(el.querySelectorAll('img')) as any[]).filter(
            (img: any) => isVisible(img) && img.complete && img.naturalWidth >= 180 && img.naturalHeight >= 110
          ).length;
          const videoCount = (el.tagName === 'VIDEO' ? [el] : Array.from(el.querySelectorAll('video')) as any[]).filter(
            (v: any) => isVisible(v) && (v.readyState >= 2 || Boolean(v.getAttribute?.('poster')))
          ).length;
          const canvasCount = (el.tagName === 'CANVAS' ? [el] : Array.from(el.querySelectorAll('canvas')) as any[]).filter(
            (cv: any) => isVisible(cv) && cv.width >= 150 && cv.height >= 100
          ).length;
          const svgIllustrationCount = (Array.from(el.querySelectorAll('svg')) as any[]).filter((svg: any) => {
            if (!isVisible(svg)) return false;
            const sr = svg.getBoundingClientRect();
            return sr.width >= 120 && sr.height >= 80 && svg.querySelectorAll('path, rect, circle, line, polygon').length >= 6;
          }).length;
          const uiWidgetCount = (Array.from(el.querySelectorAll('button, input, select, [role="slider"], [role="tablist"], [role="switch"]')) as any[]).filter(isVisible).length;

          const txt = ((el.innerText as string | undefined) || '').replace(/\s+/g, ' ').trim();
          const st = getStyle(el);
          const hasShadow = Boolean(st?.boxShadow && st.boxShadow !== 'none');
          const hasRounded = parseFloat(st?.borderRadius || '0') >= 8;
          const clsLower = String(el.className || '').toLowerCase();
          const isInteractiveDemo =
            uiWidgetCount >= 3 ||
            clsLower.includes('showcase') ||
            clsLower.includes('dashboard') ||
            clsLower.includes('editor') ||
            clsLower.includes('studio');
          const hasStrongMedia = loadedImageCount > 0 || videoCount > 0 || canvasCount > 0 || uiWidgetCount >= 3;

          const nearestHeading =
            el.querySelector?.('h2, h3')?.innerText ||
            el.closest?.('section')?.querySelector?.('h2, h3')?.innerText ||
            '';
          const captionHint = String(nearestHeading).replace(/\s+/g, ' ').trim().slice(0, 52) || undefined;

          const id = `cand_${++candSeq}`;
          el.setAttribute('data-dsk-cand-id', id);
          rawCandidates.push({
            id,
            pageX: Math.round(pageLeft),
            pageY: Math.round(pageTop),
            width: Math.round(r.width),
            height: Math.round(r.height),
            baseBonus,
            hasShadow,
            hasRounded,
            loadedImageCount,
            videoCount,
            canvasCount,
            svgIllustrationCount,
            uiWidgetCount,
            textLen: txt.length,
            containsH1: containsH1(el),
            hasStrongMedia,
            isInteractiveDemo,
            ...(captionHint ? { captionHint } : {}),
          });
        }

        return {
          heroSubtitle,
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
          heroTopVisualScore,
          rawCandidates,
        };
      })
    );

    const mergedSignals: ExtractedSignals = {
      ...earlySignals,
      heroSubtitle: domSignals.heroSubtitle || earlySignals.heroSubtitle,
      featureHighlights: domSignals.featureHighlights,
      ctaText: domSignals.ctaText,
      eyebrowHint: domSignals.eyebrowHint,
      brandTheme: domSignals.brandTheme,
    };

    const visualCandidates: CapturedVisualCandidate[] = [];
    const heroBase64 = (await raceWithAbort(
      page.screenshot({
        type: 'jpeg',
        quality: 74,
        fullPage: false,
        encoding: 'base64',
      })
    )) as string;
    if (heroBase64 && !isVisuallyBlankJpeg(heroBase64, 1440, 900)) {
      const heroApproxBytes = (heroBase64.length * 3) / 4;
      visualCandidates.push({
        id: 'hero_top',
        kind: 'hero_top',
        label: 'Hero top',
        pageY: 0,
        width: 1440,
        height: 900,
        dataUrl: `data:image/jpeg;base64,${heroBase64}`,
        heuristicScore: domSignals.heroTopVisualScore || 30,
        bytesPerPixel: Number((heroApproxBytes / (1440 * 900)).toFixed(4)),
      });
    }

    const rankedRegions = rankVisualCandidates(domSignals.rawCandidates as RawVisualCandidate[], 2);
    if (rankedRegions.length > 0 && !hardViolation && !signal.aborted) {
      // Hide sticky/fixed top navbars while capturing scrolled showcase clips so they never slice product cards
      await raceWithAbort(
        page.evaluate(() => {
          const win = globalThis as any;
          const doc = win.document;
          const getStyle = win.getComputedStyle;
          for (const el of Array.from(doc.querySelectorAll('header, nav, [class*="sticky"], [class*="navbar"], body > div')) as any[]) {
            if (el.hasAttribute?.('data-dsk-cand-id')) continue;
            const st = getStyle(el);
            if (!st || st.display === 'none') continue;
            if (st.position !== 'fixed' && st.position !== 'sticky') continue;
            const r = el.getBoundingClientRect();
            if (r.top <= 24 && r.height >= 24 && r.height <= 125 && r.width >= 700) {
              el.setAttribute('data-dsk-prev-display', el.style.display || '');
              el.style.setProperty('display', 'none', 'important');
            }
          }
        })
      ).catch(() => {});

      for (const region of rankedRegions) {
        const remainingBudgetMs = timeoutMs - (Date.now() - startedAt);
        if (remainingBudgetMs < 2400 || hardViolation || signal.aborted) break;
        try {
          const targetScrollY = Math.max(0, Math.floor(region.pageY - (region.height < 640 ? 90 : 40)));
          await raceWithAbort(
            page.evaluate((y: number) => (globalThis as any).scrollTo({ top: y, left: 0, behavior: 'instant' }), targetScrollY)
          );
          await raceWithAbort(new Promise(resolve => setTimeout(resolve, 160)));
          // Re-sweep delayed non-auth promo modals right before each showcase shutter
          await dismissNonAuthOverlays();
          await raceWithAbort(new Promise(resolve => setTimeout(resolve, 60)));

          const clipRect = await raceWithAbort(
            page.evaluate((candId: string) => {
              const win = globalThis as any;
              const doc = win.document;
              const el = doc.querySelector(`[data-dsk-cand-id="${candId}"]`);
              if (!el) return null;
              const r = el.getBoundingClientRect();
              if (r.top < -40 || r.top >= 700 || r.bottom <= 180 || r.width < 340 || r.height < 200) return null;
              const pad = 16;
              const vx = Math.max(0, Math.floor(r.left - pad));
              const vy = Math.max(0, Math.floor(r.top - pad));
              const width = Math.min(1440 - vx, Math.ceil(r.width + pad * 2));
              const height = Math.min(860, 900 - vy, Math.ceil(r.height + pad * 2));
              if (width < 340 || height < 200) return null;
              const scrollX = Math.max(0, Math.floor(win.scrollX || 0));
              const scrollY = Math.max(0, Math.floor(win.scrollY || 0));
              // Puppeteer CDP clip coordinates are document-relative, not viewport-relative
              return { x: scrollX + vx, y: scrollY + vy, width, height };
            }, region.id)
          );

          if (clipRect && !hardViolation && !signal.aborted) {
            const clipBase64 = (await raceWithAbort(
              page.screenshot({
                type: 'jpeg',
                quality: 74,
                clip: clipRect,
                encoding: 'base64',
              })
            )) as string;
            if (clipBase64 && !isVisuallyBlankJpeg(clipBase64, clipRect.width, clipRect.height)) {
              const approxBytes = (clipBase64.length * 3) / 4;
              const kind =
                region.isInteractiveDemo || region.uiWidgetCount >= 3 || region.videoCount > 0 || region.canvasCount > 0 || region.loadedImageCount >= 2
                  ? 'product_ui'
                  : 'feature_section';
              visualCandidates.push({
                id: region.id,
                kind,
                label: kind === 'product_ui' ? 'Product UI' : 'Feature section',
                pageY: region.pageY,
                width: clipRect.width,
                height: clipRect.height,
                dataUrl: `data:image/jpeg;base64,${clipBase64}`,
                heuristicScore: region.computedScore || 50,
                bytesPerPixel: Number((approxBytes / (clipRect.width * clipRect.height)).toFixed(4)),
                ...(region.captionHint ? { captionHint: region.captionHint } : {}),
              });
            }
          }
        } catch {
          // Optional showcase capture failure must never break overall capture
        }
      }

      // Restore any temporarily hidden sticky navbars
      await raceWithAbort(
        page.evaluate(() => {
          const doc = (globalThis as any).document;
          for (const el of Array.from(doc.querySelectorAll('[data-dsk-prev-display]')) as any[]) {
            const prev = el.getAttribute('data-dsk-prev-display');
            if (prev) el.style.display = prev;
            else el.style.removeProperty('display');
            el.removeAttribute('data-dsk-prev-display');
          }
          (globalThis as any).scrollTo({ top: 0, left: 0, behavior: 'instant' });
        })
      ).catch(() => {});
    }

    const defaultPrimary =
      visualCandidates.find(c => c.kind !== 'hero_top' && c.heuristicScore >= 70 && (domSignals.heroTopVisualScore || 0) < 50) ||
      visualCandidates[0] ||
      null;
    const defaultSecondary =
      visualCandidates.find(c => defaultPrimary && c.id !== defaultPrimary.id && c.kind !== 'hero_top' && c.heuristicScore >= 65) ||
      null;
    const captureKind: 'product_ui' | 'website_hero' =
      defaultPrimary && defaultPrimary.kind !== 'hero_top' ? 'product_ui' : 'website_hero';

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
      screenshotDataUrl: defaultPrimary ? defaultPrimary.dataUrl : null,
      ...(defaultPrimary ? { screenshotWidth: defaultPrimary.width, screenshotHeight: defaultPrimary.height } : {}),
      ...(defaultSecondary
        ? {
            secondaryScreenshotDataUrl: defaultSecondary.dataUrl,
            secondaryScreenshotWidth: defaultSecondary.width,
            secondaryScreenshotHeight: defaultSecondary.height,
          }
        : {}),
      visualCandidates,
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
