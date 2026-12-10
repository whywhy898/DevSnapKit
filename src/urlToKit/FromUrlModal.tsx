import { useI18n } from '../i18n/context';
import type { MessageKey } from '../i18n/messages/en';
import { DEFAULT_LOCALE } from '../i18n/config';
import { localizeUrlKitError, urlKitLayoutCopy } from '../i18n/urlKitErrors';
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, RefreshCw, ShieldAlert, Sparkles, Upload, X } from 'lucide-react';
import { Modal } from '../Modal';
import { trackEvent } from '../telemetry';
import { AiLaunchIcon } from './AiLaunchIcon';
import { resolveUrlKitPalette, URL_KIT_STYLE_OPTIONS } from './applyDraft';
import { latencyBucket, normalizeClientUrl, requestUrlKitDraft } from './client';
import type { UrlKitConfig, UrlKitDraft, UrlKitQuotaInfo, UrlKitStylePreset } from './types';

const sourceLabels: Record<string, MessageKey> = {
  None: 'urlSourceNone', 'From <h1>': 'urlSourceH1', 'From og:title': 'urlSourceOgTitle',
  'From <title>': 'urlSourceTitle', 'From hostname': 'urlSourceHost', 'From hero subtitle': 'urlSourceHeroSubtitle',
  'From og:description': 'urlSourceOgDescription', 'From <meta description>': 'urlSourceMetaDescription',
};
const candidateLabels = { hero_top: 'websiteHero', product_ui: 'urlCandidateProduct', feature_section: 'urlCandidateFeature' } as const;

declare global {
  interface Window {
    turnstile?: {
      render(container: HTMLElement, options: Record<string, unknown>): string;
      reset(widgetId?: string): void;
      remove(widgetId?: string): void;
    };
  }
}

interface FromUrlModalProps {
  config: UrlKitConfig;
  initialUrl?: string;
  autoStart?: boolean;
  isCheckingLicense?: boolean;
  isProUnlocked: boolean;
  storedLicenseKey: string;
  onClose: () => void;
  onRequestPro?: () => void;
  onUploadLocalScreenshot: () => void;
  onCaptureStarted: () => number;
  hasCanvasConflict: () => boolean;
  isRequestActive: (serial: number) => boolean;
  onApplyDraft: (draft: UrlKitDraft, serial: number, allowOverwrite: boolean) => Promise<{ applied: boolean; error?: string }>;
}

const INVITE_STORAGE_KEY = 'devsnapkit_url_kit_invite';

let turnstileScriptPromise: Promise<void> | null = null;
function loadTurnstileScript(timeoutMs = 15000): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;
  turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-url-kit-turnstile-script]');
    const script = existing || document.createElement('script');
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      turnstileScriptPromise = null;
      reject(new Error('Human verification took too long to load.'));
    }, timeoutMs);
    script.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    script.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      turnstileScriptPromise = null;
      reject(new Error('Could not load human verification check.'));
    };
    if (!existing) {
      script.dataset.urlKitTurnstileScript = 'true';
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
  return turnstileScriptPromise;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `uk_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `uk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function FromUrlModal({
  config,
  initialUrl,
  autoStart = false,
  isCheckingLicense = false,
  isProUnlocked,
  storedLicenseKey,
  onClose,
  onRequestPro,
  onUploadLocalScreenshot,
  onCaptureStarted,
  hasCanvasConflict,
  isRequestActive,
  onApplyDraft,
}: FromUrlModalProps) {
  const { locale, t } = useI18n();
  const sourceLabel = (source: string) => locale === DEFAULT_LOCALE ? source
    : t(Object.prototype.hasOwnProperty.call(sourceLabels, source) ? sourceLabels[source] : 'urlSourceOther');
  const hasProCredential = isProUnlocked && Boolean(storedLicenseKey.trim());
  const [urlInput, setUrlInput] = useState(() => initialUrl || '');
  useEffect(() => {
    if (initialUrl) {
      setUrlInput(initialUrl);
    }
  }, [initialUrl]);
  const [inviteInput, setInviteInput] = useState(() => {
    try {
      return sessionStorage.getItem(INVITE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [useInviteInsteadOfPro, setUseInviteInsteadOfPro] = useState(false);
  const [showInviteField, setShowInviteField] = useState(false);
  const usingPro = hasProCredential && !useInviteInsteadOfPro;
  const needsTurnstile = Boolean(config.turnstileSiteKey) && !usingPro && !isCheckingLicense;

  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileError, setTurnstileError] = useState('');
  const [turnstileStatus, setTurnstileStatus] = useState<'idle' | 'loading' | 'ready' | 'timed_out' | 'error'>('idle');
  const [turnstileRetryKey, setTurnstileRetryKey] = useState(0);
  const [isWaitingForTurnstile, setIsWaitingForTurnstile] = useState(false);
  const turnstileHostRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const turnstileAppearanceRef = useRef<'interaction-only' | 'always'>('interaction-only');
  const turnstileTokenRef = useRef('');
  const turnstileWaitersRef = useRef<Array<(token: string) => void>>([]);

  useEffect(() => {
    turnstileTokenRef.current = turnstileToken;
  }, [turnstileToken]);

  const flushTurnstileWaiters = (token: string) => {
    const waiters = turnstileWaitersRef.current.splice(0);
    for (const resolve of waiters) resolve(token);
  };

  const awaitSilentTurnstileToken = async (timeoutMs = 15000): Promise<string> => {
    if (turnstileTokenRef.current) return turnstileTokenRef.current;
    return new Promise(resolve => {
      let done = false;
      const finish = (token: string) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(token);
      };
      const timer = setTimeout(() => {
        const idx = turnstileWaitersRef.current.indexOf(finish);
        if (idx >= 0) turnstileWaitersRef.current.splice(idx, 1);
        finish('');
      }, timeoutMs);
      turnstileWaitersRef.current.push(finish);
    });
  };

  const [phase, setPhase] = useState<'input' | 'loading' | 'preview' | 'error'>('input');
  const [errorMessage, setErrorMessage] = useState('');
  const [lastErrorCode, setLastErrorCode] = useState('');
  const [quotaInfo, setQuotaInfo] = useState<UrlKitQuotaInfo | null>(null);
  const displayedError = lastErrorCode && errorMessage ? localizeUrlKitError(lastErrorCode, errorMessage, t) : errorMessage;
  const quotaText = quotaInfo && t(quotaInfo.tier === 'pro' || quotaInfo.period === 'daily'
    ? 'urlProQuota' : quotaInfo.tier === 'free' ? 'urlFreeQuota' : 'urlRemainingQuota', {
    remaining: quotaInfo.userRemaining, total: quotaInfo.userLimit,
  });

  const [draft, setDraft] = useState<UrlKitDraft | null>(null);
  const [editedHeadline, setEditedHeadline] = useState('');
  const [editedDescription, setEditedDescription] = useState('');
  const [editedEyebrow, setEditedEyebrow] = useState('');
  const [editedCtaText, setEditedCtaText] = useState('');
  const [editedHighlightsText, setEditedHighlightsText] = useState('');
  const [selectedStyle, setSelectedStyle] = useState<UrlKitStylePreset>('brand');
  const [selectedMainShotId, setSelectedMainShotId] = useState<string | null>(null);
  const [selectedDetailShotId, setSelectedDetailShotId] = useState<string | null>(null);
  const [needsOverwriteConfirm, setNeedsOverwriteConfirm] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const activeSerialRef = useRef<number>(0);
  const captureAttemptRef = useRef<number>(0);
  const autoStartTriggeredRef = useRef<boolean>(false);
  const [autoStartConsumed, setAutoStartConsumed] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      activeSerialRef.current += 1;
      captureAttemptRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!needsTurnstile || phase !== 'input') {
      setTurnstileError('');
      setTurnstileStatus('idle');
      setTurnstileToken('');
      turnstileTokenRef.current = '';
      flushTurnstileWaiters('');
      return;
    }
    let cancelled = false;
    setTurnstileError('');
    setTurnstileStatus('loading');
    setTurnstileToken('');
    turnstileTokenRef.current = '';

    const mountWidget = async () => {
      try {
        await loadTurnstileScript(15000);
        if (cancelled || !turnstileHostRef.current || !window.turnstile) return;
        turnstileHostRef.current.innerHTML = '';
        const widgetId = window.turnstile.render(turnstileHostRef.current, {
          sitekey: config.turnstileSiteKey,
          appearance: turnstileAppearanceRef.current,
          theme: document.documentElement.classList.contains('theme-light') ? 'light' : 'dark',
          language: locale,
          callback: (token: string) => {
            if (!cancelled) {
              turnstileTokenRef.current = token;
              setTurnstileToken(token);
              setTurnstileStatus('ready');
              setTurnstileError('');
              flushTurnstileWaiters(token);
            }
          },
          'expired-callback': () => {
            if (!cancelled) {
              turnstileTokenRef.current = '';
              setTurnstileToken('');
              setTurnstileStatus('loading');
            }
          },
          'error-callback': () => {
            if (!cancelled) {
              turnstileTokenRef.current = '';
              setTurnstileToken('');
              setTurnstileStatus('error');
              turnstileAppearanceRef.current = 'always';
              setTurnstileError(t('securityCheckDidNotCompleteRetryVerificationOr'));
              flushTurnstileWaiters('');
            }
          },
        });
        turnstileWidgetIdRef.current = widgetId;
      } catch {
        if (!cancelled) {
          setTurnstileStatus('error');
          turnstileAppearanceRef.current = 'always';
          setTurnstileError(t('couldNotLoadSecurityCheckOnASlow'));
          flushTurnstileWaiters('');
        }
      }
    };

    void mountWidget();
    return () => {
      cancelled = true;
      flushTurnstileWaiters('');
      if (turnstileWidgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {}
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [needsTurnstile, config.turnstileSiteKey, phase, turnstileRetryKey]);

  const handleRetryTurnstile = () => {
    setErrorMessage('');
    setTurnstileError('');
    setTurnstileToken('');
    turnstileTokenRef.current = '';
    setTurnstileStatus('loading');
    turnstileAppearanceRef.current = 'always';
    setTurnstileRetryKey(k => k + 1);
  };

  const handleCancelCapture = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    activeSerialRef.current += 1;
    captureAttemptRef.current += 1;
    setIsWaitingForTurnstile(false);
    setAutoStartConsumed(true);
    setPhase('input');
    setErrorMessage('');
  };

  const executeCapture = async (rawUrl: string) => {
    const attemptId = ++captureAttemptRef.current;
    const isAttemptStale = () => captureAttemptRef.current !== attemptId;

    setErrorMessage('');
    setLastErrorCode('');

    const normalized = normalizeClientUrl(rawUrl);
    if (!normalized.ok) {
      setAutoStartConsumed(true);
      setLastErrorCode(normalized.errorCode);
      setErrorMessage(normalized.error);
      return;
    }

    const cleanInvite = inviteInput.trim();
    if (!usingPro && config.inviteRequired && !cleanInvite) {
      setAutoStartConsumed(true);
      setErrorMessage(t('enterAPreviewInviteCodeToContinue'));
      return;
    }
    let resolvedTurnstileToken = '';
    if (needsTurnstile) {
      if (turnstileStatus === 'error' || turnstileStatus === 'timed_out') {
        handleRetryTurnstile();
      }
      resolvedTurnstileToken = turnstileTokenRef.current || turnstileToken;
      if (!resolvedTurnstileToken) {
        setIsWaitingForTurnstile(true);
        resolvedTurnstileToken = await awaitSilentTurnstileToken(15000);
        if (isAttemptStale()) return;
        setIsWaitingForTurnstile(false);
      }
      if (!resolvedTurnstileToken) {
        setAutoStartConsumed(true);
        setTurnstileStatus(prev => (prev === 'error' ? 'error' : 'timed_out'));
        turnstileAppearanceRef.current = 'always';
        setErrorMessage(t('securityCheckIsTakingLongerThanUsualClick'));
        return;
      }
    }

    if (isAttemptStale()) return;

    if (cleanInvite) {
      try {
        sessionStorage.setItem(INVITE_STORAGE_KEY, cleanInvite);
      } catch {}
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const serial = onCaptureStarted();
    activeSerialRef.current = serial;

    setPhase('loading');
    setDraft(null);
    setNeedsOverwriteConfirm(false);
    trackEvent('url_kit_start', { status: 'started' });

    const startedAt = performance.now();
    try {
      const result = await requestUrlKitDraft({
        url: normalized.url,
        idempotencyKey: makeIdempotencyKey(),
        turnstileToken: usingPro ? '' : resolvedTurnstileToken || 'none',
        ...(usingPro ? { licenseKey: storedLicenseKey } : cleanInvite ? { inviteCode: cleanInvite } : {}),
        signal: controller.signal,
      });

      if (controller.signal.aborted || activeSerialRef.current !== serial || !isRequestActive(serial)) {
        return;
      }

      const elapsedMs = Math.round(performance.now() - startedAt);

      if (!result.ok) {
        if (result.quota) setQuotaInfo(result.quota);
        setLastErrorCode(result.code);
        setErrorMessage(result.error);
        setPhase('error');
        trackEvent('url_kit_failed', {
          errorCode: result.code,
          latencyBucket: latencyBucket(elapsedMs),
        });
        return;
      }

      if (result.quota) setQuotaInfo(result.quota);
      setDraft(result);
      setEditedHeadline(result.headline || '');
      setEditedDescription(result.description || '');
      setEditedEyebrow(result.eyebrow || '');
      setEditedCtaText(result.ctaText || '');
      setEditedHighlightsText((result.highlights || []).join(', '));
      setSelectedStyle(result.recommendedStyle || 'brand');
      const candidates = result.screenshotCandidates || [];
      const mainCand = candidates.find(c => c.dataUrl === result.screenshotDataUrl) || candidates[0] || null;
      const secCand = result.secondaryScreenshotDataUrl
        ? (candidates.find(c => c.dataUrl === result.secondaryScreenshotDataUrl) || null)
        : null;
      setSelectedMainShotId(mainCand ? mainCand.id : null);
      setSelectedDetailShotId(secCand ? secCand.id : result.secondaryScreenshotDataUrl ? 'default_secondary' : 'none');
      setNeedsOverwriteConfirm(hasCanvasConflict());
      setPhase('preview');
      trackEvent('url_kit_draft_ready', {
        status: result.status,
        degraded: result.status === 'degraded',
        extractor: result.extractor,
        hasImage: Boolean(result.screenshotDataUrl),
        latencyBucket: latencyBucket(elapsedMs),
      });
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError' || activeSerialRef.current !== serial) {
        return;
      }
      setErrorMessage(t('networkErrorWhileCapturingWebsiteDraftPleaseRetry'));
      setPhase('error');
      trackEvent('url_kit_failed', {
        errorCode: 'network_error',
        latencyBucket: latencyBucket(Math.round(performance.now() - startedAt)),
      });
    }
  };

  useEffect(() => {
    if (!autoStart || !initialUrl?.trim() || autoStartTriggeredRef.current || isCheckingLicense || phase !== 'input') {
      return;
    }
    if (!usingPro && config.inviteRequired && !inviteInput.trim()) {
      autoStartTriggeredRef.current = true;
      setAutoStartConsumed(true);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || autoStartTriggeredRef.current) return;
      autoStartTriggeredRef.current = true;
      setAutoStartConsumed(true);
      void executeCapture(initialUrl);
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [autoStart, initialUrl, isCheckingLicense, phase, usingPro, config.inviteRequired, inviteInput]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeCapture(urlInput);
  };

  const commitDraft = async (allowOverwrite: boolean) => {
    if (!draft || isApplying) return;
    if (!allowOverwrite && hasCanvasConflict()) {
      setNeedsOverwriteConfirm(true);
      return;
    }

    setIsApplying(true);
    setErrorMessage('');
    try {
      const parsedHighlights = editedHighlightsText
        .split(/[,，|·]+/)
        .map(item => item.trim())
        .filter(Boolean)
        .slice(0, 3);
      const candidates = draft.screenshotCandidates || [];
      const chosenMain =
        (selectedMainShotId ? candidates.find(c => c.id === selectedMainShotId) : null) ||
        candidates.find(c => c.dataUrl === draft.screenshotDataUrl) ||
        null;
      const chosenDetail =
        selectedDetailShotId === 'none'
          ? null
          : selectedDetailShotId && selectedDetailShotId !== 'default_secondary'
            ? candidates.find(c => c.id === selectedDetailShotId) || null
            : null;
      const nextMainSrc = chosenMain ? chosenMain.dataUrl : draft.screenshotDataUrl;
      const nextMainKind = chosenMain ? (chosenMain.kind === 'hero_top' ? 'website_hero' : 'product_ui') : draft.captureKind;
      const nextMainLabel =
        chosenMain ? (chosenMain.kind === 'hero_top' ? 'Website hero' : 'Product UI preview') : draft.screenshotLabel;
      const nextSecondarySrc =
        selectedDetailShotId === 'none'
          ? null
          : chosenDetail
            ? chosenDetail.dataUrl
            : selectedDetailShotId === 'default_secondary' || !chosenMain || chosenMain.dataUrl === draft.screenshotDataUrl
              ? draft.secondaryScreenshotDataUrl ?? null
              : candidates.find(c => c.id !== chosenMain.id && c.kind !== 'hero_top')?.dataUrl ?? null;

      const finalDraft: UrlKitDraft = {
        ...draft,
        screenshotDataUrl: nextMainSrc,
        ...(chosenMain ? { screenshotWidth: chosenMain.width, screenshotHeight: chosenMain.height } : {}),
        captureKind: nextMainKind,
        screenshotLabel: nextMainLabel,
        secondaryScreenshotDataUrl: nextSecondarySrc,
        ...(chosenDetail
          ? { secondaryScreenshotWidth: chosenDetail.width, secondaryScreenshotHeight: chosenDetail.height }
          : {}),
        headline: editedHeadline.trim() || draft.headline,
        description: editedDescription.trim(),
        eyebrow: editedEyebrow.trim() || undefined,
        ctaText: editedCtaText.trim() || draft.ctaText,
        highlights: parsedHighlights.length > 0 ? parsedHighlights : undefined,
        stylePreset: selectedStyle,
      };
      const outcome = await onApplyDraft(finalDraft, activeSerialRef.current, allowOverwrite);
      if (outcome.applied) {
        onClose();
      } else if (outcome.error) {
        setLastErrorCode('');
        setErrorMessage(outcome.error);
      }
    } catch (err: any) {
      setLastErrorCode('');
      setErrorMessage((locale === DEFAULT_LOCALE ? err?.message : '') || t('couldNotDecodeScreenshotOrApplyDraftTo'));
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <Modal
      onClose={() => {
        abortRef.current?.abort();
        onClose();
      }}
      data-url-kit-modal
      aria-label={t('aiLaunchFromUrl')}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className={`bg-slate-900 border border-slate-700/80 rounded-t-2xl rounded-b-none sm:rounded-2xl w-full shadow-2xl relative text-slate-100 max-h-[90dvh] sm:max-h-[92vh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
          phase === 'preview' ? 'max-w-5xl p-4 sm:p-5 space-y-3.5' : 'max-w-xl p-5 sm:p-6 space-y-4 sm:space-y-5'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            abortRef.current?.abort();
            onClose();
          }}
          data-modal-close
          aria-label={t('closeAiLaunchFromUrlDialog')}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5 pr-8">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-[11px] font-bold">
            <AiLaunchIcon className="w-3.5 h-3.5" />
            <span>{t('aiLaunchFromUrl')}</span>
          </div>
          <h3 className="text-lg font-extrabold text-white">{t('turnYourWebsiteIntoALaunchVisualWith')}</h3>
          {phase !== 'preview' && (
            <p className="text-xs text-slate-300 leading-relaxed">
              {t('capturesThePublicWebsiteHeroScreenshotAndExtracts')}
            </p>
          )}
        </div>

        {phase === 'input' && (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="url-kit-input" className="block text-xs font-semibold text-slate-300">
                {t('publicWebsiteUrl')}
              </label>
              <input
                id="url-kit-input"
                data-url-kit-input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                value={urlInput}
                onChange={e => {
                  setUrlInput(e.target.value);
                  setErrorMessage('');
                }}
                placeholder={config.allowAnyPublicDomain ? t('yourproductComOrHttpsYourproductCom') : 'https://habitquests.org'}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
              />
              {config.allowAnyPublicDomain ? (
                <p className="text-[11px] text-slate-400">
                  {t('supportsAnyPublicHttpHttpsWebsitePrivateIps')}
                </p>
              ) : (
                config.allowedDomains.length > 0 && (
                  <p className="text-[11px] text-slate-400">
                    {t('previewAllowlist') + ' '}<span className="font-mono text-slate-300">{config.allowedDomains.join(', ')}</span>
                  </p>
                )
              )}
            </div>

            {usingPro ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
                <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{t('urlVerifiedLicense', { count: config.proDailyLimit ?? 20 })}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setUseInviteInsteadOfPro(true)}
                  className="text-slate-300 hover:text-white underline text-[11px] cursor-pointer"
                >
                  {t('useInviteCode')}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {!config.inviteRequired && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-500/10 border border-indigo-400/25 text-xs">
                    <span className="flex items-center gap-1.5 text-indigo-200 font-semibold">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                      <span>{t('urlFreeTrial', { count: config.freeTrialLimit ?? 3 })}</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowInviteField(v => !v)}
                        className="text-slate-300 hover:text-white underline text-[11px] cursor-pointer"
                      >
                        {showInviteField ? t('hideInvite') : t('inviteCode')}
                      </button>
                      {hasProCredential && (
                        <button
                          type="button"
                          onClick={() => setUseInviteInsteadOfPro(false)}
                          className="text-[11px] text-indigo-300 hover:underline cursor-pointer"
                        >
                          {t('useProLicenseInstead')}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(config.inviteRequired || showInviteField) && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="url-kit-invite" className="block text-xs font-semibold text-slate-300">
                        {config.inviteRequired ? t('previewInviteCode') : t('optionalInviteCode')}
                      </label>
                      {hasProCredential && config.inviteRequired && (
                        <button
                          type="button"
                          onClick={() => setUseInviteInsteadOfPro(false)}
                          className="text-[11px] text-indigo-300 hover:underline cursor-pointer"
                        >
                          {t('useProLicenseInstead')}
                        </button>
                      )}
                    </div>
                    <input
                      id="url-kit-invite"
                      data-url-kit-invite
                      type="text"
                      value={inviteInput}
                      onChange={e => {
                        setInviteInput(e.target.value);
                        setErrorMessage('');
                      }}
                      placeholder={t('enterInviteCodeOptional')}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                  </div>
                )}
              </div>
            )}

            {needsTurnstile && (
              <div className="space-y-1.5">
                <div ref={turnstileHostRef} data-url-kit-turnstile className="empty:hidden" />
                {isWaitingForTurnstile && !turnstileError && (
                  <p data-url-kit-turnstile-status className="text-[11px] text-indigo-300 flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span>{t('completingQuickSecurityCheck')}</span>
                  </p>
                )}
                {(turnstileError || turnstileStatus === 'timed_out') && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                    <span>{turnstileError || t('securityCheckIsStillLoading')}</span>
                    <button
                      type="button"
                      data-url-kit-turnstile-retry
                      onClick={handleRetryTurnstile}
                      className="shrink-0 inline-flex items-center gap-1 font-semibold underline hover:text-amber-100 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t('retryVerification')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {quotaInfo && (
              <p className="text-[11px] text-slate-300" data-url-kit-quota>
                {quotaText}
              </p>
            )}

            {errorMessage && (
              <p role="alert" data-url-kit-error className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {displayedError}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onUploadLocalScreenshot();
                }}
                className="text-xs text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer"
              >
                {t('uploadLocalScreenshotInstead')}
              </button>
              {(() => {
                const isAutoStartPending =
                  Boolean(autoStart && initialUrl?.trim()) &&
                  !autoStartConsumed &&
                  phase === 'input' &&
                  (isCheckingLicense || usingPro || !config.inviteRequired || Boolean(inviteInput.trim()));
                return (
                  <button
                    type="submit"
                    data-url-kit-submit
                    disabled={Boolean(isWaitingForTurnstile || isAutoStartPending)}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                  >
                    {isWaitingForTurnstile ? t('verifyingSecurityCheck') : isAutoStartPending ? t('startingCapture') : t('captureDraft')}
                  </button>
                );
              })()}
            </div>
          </form>
        )}

        {phase === 'loading' && (
          <div className="py-8 text-center space-y-4" data-url-kit-loading>
            <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">{t('capturingWebsiteHeroExtractingCopy')}</p>
              <p className="text-xs text-slate-400">{t('yourCurrentCanvasRemainsSafeUntilYouReview')}</p>
            </div>
            <button
              type="button"
              data-url-kit-cancel
              onClick={handleCancelCapture}
              className="px-4 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              {t('cancel')}
            </button>
          </div>
        )}

        {phase === 'preview' && draft && (() => {
          const previewPalette = resolveUrlKitPalette(draft.brandTheme?.accentColor, selectedStyle);
          const previewHighlights = editedHighlightsText
            .split(/[,，|·]+/)
            .map(item => item.trim())
            .filter(Boolean)
            .slice(0, 3);
          const activeHeadline = editedHeadline.trim() || draft.headline;
          const highlightPhrase = draft.highlightPhrase?.trim() || '';
          const hiIdx =
            highlightPhrase && highlightPhrase.length < activeHeadline.length
              ? activeHeadline.toLowerCase().indexOf(highlightPhrase.toLowerCase())
              : -1;
          const isEditorialPreview = selectedStyle === 'brand';
          const isPaperPreview = selectedStyle === 'paper';
          const isSpotlightPreview = selectedStyle === 'spotlight';
          const isDarkShowcase = selectedStyle === 'dark';
          const hasItalicHighlight = hiIdx !== -1 && (isEditorialPreview || isPaperPreview || isSpotlightPreview || isDarkShowcase);
          const previewBgStyle =
            isEditorialPreview || isPaperPreview
              ? {
                  backgroundColor: previewPalette.surfaceBg,
                  backgroundImage: isEditorialPreview
                    ? `radial-gradient(circle at 82% 24%, ${previewPalette.haloColor}, transparent 58%)`
                    : undefined,
                }
              : isSpotlightPreview
                ? { backgroundColor: previewPalette.surfaceBg }
                : isDarkShowcase
                  ? {
                      backgroundColor: previewPalette.surfaceBg,
                      backgroundImage: `radial-gradient(circle at 80% 10%, ${previewPalette.haloColor}, transparent 55%)`,
                    }
                  : {
                      backgroundImage: `linear-gradient(${previewPalette.gradAngle}deg, ${previewPalette.gradColor1}, ${previewPalette.gradColor2})`,
                    };

          const candidates = draft.screenshotCandidates || [];
          const aiPrimaryCand = candidates.find(c => c.dataUrl === draft.screenshotDataUrl) || candidates[0] || null;
          const activeMainShot =
            (selectedMainShotId ? candidates.find(c => c.id === selectedMainShotId) : null) || aiPrimaryCand;
          const activeMainSrc = activeMainShot?.dataUrl ?? draft.screenshotDataUrl;
          const activeMainLabel = activeMainShot
            ? activeMainShot.kind === 'hero_top'
              ? t('websiteHero')
              : t('productUiPreview')
            : draft.captureKind === 'product_ui' ? t('productUiPreview') : t('websiteHero');
          const activeDetailShot =
            selectedDetailShotId === 'none'
              ? null
              : selectedDetailShotId && selectedDetailShotId !== 'default_secondary'
                ? candidates.find(c => c.id === selectedDetailShotId) || null
                : null;
          const activeDetailSrc =
            selectedDetailShotId === 'none'
              ? null
              : activeDetailShot?.dataUrl ??
                (selectedDetailShotId === 'default_secondary' || !activeMainShot || activeMainShot.dataUrl === draft.screenshotDataUrl
                  ? draft.secondaryScreenshotDataUrl || null
                  : candidates.find(c => c.id !== activeMainShot.id && c.kind !== 'hero_top')?.dataUrl || null);

          const baseModelLabel =
            draft.extractor === 'rules'
              ? t('rulesBaseline')
              : draft.extractor === 'gemini-4-hydrogen'
                ? 'Gemini 4 Hydrogen'
                : draft.extractor === 'gemini-3.8-flash'
                  ? 'Gemini 3.8 Flash'
                  : draft.extractor === 'gemini-3.7-flash'
                    ? 'Gemini 3.7 Flash'
                    : draft.extractor === 'gemini-3.5-flash-lite'
                      ? 'Gemini 3.5 Flash-Lite'
                      : draft.extractor;
          const modelLabel =
            draft.extractor !== 'rules' && draft.fallbackUsed ? `${baseModelLabel} (fallback)` : baseModelLabel;

          return (
          <div className="space-y-3.5" data-url-kit-preview>
            {draft.status === 'degraded' && (
              <div data-url-kit-degraded-banner className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <div>
                  <strong className="block font-bold">{t('textOnlyDraftWebsiteScreenshotUnavailable')}</strong>
                  <span>{draft.degradedReason || t('verifiedPageCopyWasExtractedYouCanApply')}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-3 min-w-0">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-slate-300">{t('chooseLayoutArchetype')}</span>
                <div className="flex items-center gap-1.5">
                  <span data-url-kit-hero-badge className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{activeMainLabel}</span>
                  </span>
                  <span data-url-kit-model-badge className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 font-medium">
                    {modelLabel}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {URL_KIT_STYLE_OPTIONS.map(opt => {
                  const optPalette = resolveUrlKitPalette(draft.brandTheme?.accentColor, opt.id);
                  const active = selectedStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-url-kit-style={opt.id}
                      title={urlKitLayoutCopy(opt.id, t).hint}
                      onClick={() => setSelectedStyle(opt.id)}
                      className={`group rounded-xl p-1.5 border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-indigo-400 bg-indigo-600/20 ring-1 ring-indigo-400/60 shadow-sm'
                          : 'border-slate-700/80 bg-slate-900/80 hover:border-slate-500 hover:bg-slate-800/80'
                      }`}
                    >
                      <div
                        className="h-9 rounded-md border border-black/15 overflow-hidden p-1 relative mb-1"
                        style={{ backgroundColor: optPalette.surfaceBg }}
                      >
                        {opt.id === 'brand' && (
                          <div className="h-full grid grid-cols-12 gap-1 items-center">
                            <div className="col-span-5 space-y-1">
                              <div className="h-1 w-4 rounded-full" style={{ backgroundColor: optPalette.headlineColor }} />
                              <div className="h-1.5 w-6 rounded-sm" style={{ backgroundColor: optPalette.highlightBgColor }} />
                              <div className="h-2.5 w-5 rounded-[2px] border border-black/10" style={{ backgroundColor: '#ffffff' }} />
                            </div>
                            <div className="col-span-7 h-6 rounded-[3px] border border-black/15 bg-white shadow-xs" style={{ transform: 'rotate(-4deg)' }} />
                          </div>
                        )}
                        {opt.id === 'minimal' && (
                          <div className="h-full flex flex-col items-center justify-between pt-0.5">
                            <div className="flex flex-col items-center gap-0.5">
                              <div className="h-1 w-8 rounded-full" style={{ backgroundColor: optPalette.headlineColor }} />
                              <div className="h-0.5 w-6 rounded-full" style={{ backgroundColor: optPalette.descriptionColor }} />
                            </div>
                            <div className="h-4.5 w-11/12 rounded-t-[3px] border border-black/15 bg-white shadow-xs" />
                          </div>
                        )}
                        {opt.id === 'dark' && (
                          <div className="h-full flex flex-col justify-between">
                            <div className="h-1 w-9 rounded-full" style={{ backgroundColor: optPalette.headlineColor }} />
                            <div className="relative h-5 w-full">
                              <div className="h-4.5 w-9 rounded-[2px] border border-white/20 bg-slate-800" />
                              <div className="absolute right-0 bottom-0 h-3 w-5 rounded-[2px] border border-white/30 bg-slate-700" />
                            </div>
                          </div>
                        )}
                        {opt.id === 'spotlight' && (
                          <div className="h-full -m-1 grid grid-cols-12">
                            <div className="col-span-5 p-1 flex flex-col justify-center gap-0.5" style={{ backgroundColor: optPalette.ctaFill }}>
                              <div className="h-1 w-4 rounded-full bg-white/90" />
                              <div className="h-0.5 w-3 rounded-full bg-white/50" />
                            </div>
                            <div className="col-span-7 p-1 flex items-center">
                              <div className="h-5 w-full rounded-[2px] border border-black/15 bg-white" style={{ transform: 'rotate(-3deg)' }} />
                            </div>
                          </div>
                        )}
                        {opt.id === 'paper' && (
                          <div className="h-full flex flex-col justify-between">
                            <div className="h-1 w-8 rounded-full" style={{ backgroundColor: optPalette.headlineColor }} />
                            <div className="grid grid-cols-2 gap-1 h-4.5">
                              <div className="rounded-[2px] border border-black/15 bg-white" />
                              <div className="rounded-[2px] border border-black/15 bg-white" />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className={`text-[10px] font-bold truncate ${active ? 'text-white' : 'text-slate-200'}`}>
                        {urlKitLayoutCopy(opt.id, t).label}
                      </div>
                      <div className="text-[8px] text-slate-400 truncate leading-tight">
                        {opt.shortLabel === 'Editorial'
                          ? t('tiltDetail')
                          : opt.shortLabel === 'Center'
                            ? t('heroWide')
                            : opt.shortLabel === 'Dark'
                              ? t('glowStage')
                              : opt.shortLabel === 'Split'
                                ? t('colorPanel')
                                : t('label2UpSquare')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeMainSrc ? (
              isSpotlightPreview ? (
                <div
                  data-url-kit-visual-preview
                  className="rounded-xl border border-slate-700/70 overflow-hidden grid grid-cols-12 relative"
                  style={previewBgStyle}
                >
                  <div
                    className="col-span-5 p-3.5 space-y-1.5 flex flex-col justify-between"
                    style={{ backgroundColor: previewPalette.ctaFill }}
                  >
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold text-[#FFFDF7] truncate">{draft.brandName}</div>
                      <div
                        className="text-[8px] font-bold uppercase tracking-wider truncate"
                        style={{ color: previewPalette.highlightBgColor }}
                      >
                        {(draft.topBadge || editedEyebrow.trim() || t('launchPreview')).slice(0, 22)}
                      </div>
                      <div className="text-sm font-extrabold leading-tight line-clamp-3 text-[#FFFDF7]">
                        {hasItalicHighlight ? (
                          <>
                            {activeHeadline.slice(0, hiIdx)}
                            <span
                              style={{
                                fontFamily: 'Gelasio, Georgia, serif',
                                fontStyle: 'italic',
                                fontWeight: 400,
                                color: previewPalette.highlightBgColor,
                              }}
                            >
                              {activeHeadline.slice(hiIdx, hiIdx + highlightPhrase.length)}
                            </span>
                            {activeHeadline.slice(hiIdx + highlightPhrase.length)}
                          </>
                        ) : (
                          activeHeadline
                        )}
                      </div>
                      {editedDescription.trim() && (
                        <div className="text-[10px] leading-snug line-clamp-2" style={{ color: previewPalette.descriptionColor }}>
                          {editedDescription.trim()}
                        </div>
                      )}
                    </div>
                    <div className="text-[8px] opacity-70 text-[#FFFDF7] truncate">{t('productPreview') + ' '}{draft.hostname}</div>
                  </div>
                  <div className="col-span-7 p-3 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between text-[8px] font-bold uppercase tracking-wider text-slate-600">
                      <span className="truncate">{editedEyebrow.trim() || t('productLaunch')}</span>
                      <span className="text-slate-900 normal-case font-semibold">{draft.hostname}</span>
                    </div>
                    <div className="relative pb-1">
                      <div
                        className="rounded-lg overflow-hidden shadow-lg border border-black/10 bg-white"
                        style={{ transform: 'rotate(-2deg)' }}
                      >
                        <div className="h-2.5 px-1.5 flex items-center gap-1 bg-slate-100 border-b border-black/5">
                          <span className="w-1 h-1 rounded-full bg-rose-400/80" />
                          <span className="w-1 h-1 rounded-full bg-amber-400/80" />
                          <span className="w-1 h-1 rounded-full bg-emerald-400/80" />
                        </div>
                        <img
                          src={activeMainSrc}
                          alt={t('capturedPreview')}
                          className="w-full h-32 object-cover object-top block"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : selectedStyle === 'minimal' ? (
                <div
                  data-url-kit-visual-preview
                  className="rounded-xl border border-slate-700/70 overflow-hidden px-4 pt-3.5 pb-0 relative space-y-2.5 text-center"
                  style={previewBgStyle}
                >
                  <div className="space-y-1 max-w-md mx-auto">
                    {editedEyebrow.trim() && (
                      <div
                        className="text-[9px] font-extrabold uppercase tracking-wider truncate"
                        style={{ color: previewPalette.eyebrowColor }}
                      >
                        {editedEyebrow.trim()}
                      </div>
                    )}
                    <div
                      className="text-[15px] font-extrabold leading-tight line-clamp-2"
                      style={{ color: previewPalette.headlineColor }}
                    >
                      {hasItalicHighlight ? (
                        <>
                          {activeHeadline.slice(0, hiIdx)}
                          <span
                            className="px-1 rounded-[2px]"
                            style={{
                              fontFamily: 'Gelasio, Georgia, serif',
                              fontStyle: 'italic',
                              fontWeight: 400,
                              backgroundColor: previewPalette.highlightBgColor,
                            }}
                          >
                            {activeHeadline.slice(hiIdx, hiIdx + highlightPhrase.length)}
                          </span>
                          {activeHeadline.slice(hiIdx + highlightPhrase.length)}
                        </>
                      ) : (
                        activeHeadline
                      )}
                    </div>
                    {editedDescription.trim() && (
                      <div
                        className="text-[10px] leading-snug line-clamp-2 mx-auto max-w-sm"
                        style={{ color: previewPalette.descriptionColor }}
                      >
                        {editedDescription.trim()}
                      </div>
                    )}
                  </div>
                  <div className="mx-auto w-[90%] rounded-t-lg overflow-hidden shadow-xl border border-b-0 border-black/15 bg-white">
                    <div className="h-3 px-2 flex items-center gap-1 bg-slate-100 border-b border-black/5">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
                    </div>
                    <img
                      src={activeMainSrc}
                      alt={t('capturedPreview')}
                      className="w-full h-32 object-cover object-top block"
                    />
                  </div>
                </div>
              ) : isPaperPreview ? (
                <div
                  data-url-kit-visual-preview
                  className="rounded-xl border border-slate-700/70 overflow-hidden p-4 relative space-y-2.5"
                  style={previewBgStyle}
                >
                  <div className="flex items-center justify-between text-[9px]">
                    <div className="flex items-center gap-1.5 font-extrabold" style={{ color: previewPalette.headlineColor }}>
                      {draft.logoDataUrl && (
                        <img src={draft.logoDataUrl} alt="" className="w-3.5 h-3.5 rounded-sm object-contain" />
                      )}
                      <span>{draft.brandName}</span>
                    </div>
                    <span className="font-bold uppercase tracking-wider" style={{ color: previewPalette.eyebrowColor }}>
                      {editedEyebrow.trim() || t('duoShowcase')}
                    </span>
                  </div>
                  <div
                    className="text-[15px] font-extrabold leading-tight line-clamp-2"
                    style={{ color: previewPalette.headlineColor }}
                  >
                    {hasItalicHighlight ? (
                      <>
                        {activeHeadline.slice(0, hiIdx)}
                        <span
                          className="px-1 rounded-[2px]"
                          style={{
                            fontFamily: 'Gelasio, Georgia, serif',
                            fontStyle: 'italic',
                            fontWeight: 400,
                            backgroundColor: previewPalette.highlightBgColor,
                          }}
                        >
                          {activeHeadline.slice(hiIdx, hiIdx + highlightPhrase.length)}
                        </span>
                        {activeHeadline.slice(hiIdx + highlightPhrase.length)}
                      </>
                    ) : (
                      activeHeadline
                    )}
                  </div>
                  <div className={`grid gap-2 ${activeDetailSrc ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <div className="rounded-lg overflow-hidden shadow-md border border-black/10 bg-white">
                      <div className="h-2.5 px-1.5 flex items-center gap-1 bg-slate-100 border-b border-black/5">
                        <span className="w-1 h-1 rounded-full bg-rose-400/80" />
                        <span className="w-1 h-1 rounded-full bg-amber-400/80" />
                        <span className="w-1 h-1 rounded-full bg-emerald-400/80" />
                      </div>
                      <img src={activeMainSrc} alt={t('capturedPrimary')} className="w-full h-24 object-cover object-top block" />
                    </div>
                    {activeDetailSrc && (
                      <div className="rounded-lg overflow-hidden shadow-md border border-black/10 bg-white">
                        <div className="h-2.5 px-1.5 flex items-center gap-1 bg-slate-100 border-b border-black/5">
                          <span className="w-1 h-1 rounded-full bg-rose-400/80" />
                          <span className="w-1 h-1 rounded-full bg-amber-400/80" />
                          <span className="w-1 h-1 rounded-full bg-emerald-400/80" />
                        </div>
                        <img src={activeDetailSrc} alt={t('capturedDetail')} className="w-full h-24 object-cover object-top block" />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-0.5 text-[9px]">
                    <span
                      className="inline-flex items-center gap-1 font-bold px-2.5 py-0.5 rounded"
                      style={{ backgroundColor: previewPalette.ctaFill, color: previewPalette.ctaTextColor }}
                    >
                      {(editedCtaText.trim() || t('exploreProduct')).slice(0, 22)}
                    </span>
                    <span className="font-semibold" style={{ color: previewPalette.descriptionColor }}>
                      {draft.hostname} ↗
                    </span>
                  </div>
                </div>
              ) : isDarkShowcase ? (
                <div
                  data-url-kit-visual-preview
                  className="rounded-xl border border-slate-700/70 overflow-hidden p-4 relative space-y-2.5"
                  style={previewBgStyle}
                >
                  <div className="flex items-center justify-between text-[9px]">
                    <div className="flex items-center gap-1.5 font-extrabold" style={{ color: previewPalette.headlineColor }}>
                      {draft.logoDataUrl && (
                        <img src={draft.logoDataUrl} alt="" className="w-3.5 h-3.5 rounded-sm object-contain" />
                      )}
                      <span>{draft.brandName}</span>
                    </div>
                    <span className="font-bold uppercase tracking-wider" style={{ color: previewPalette.eyebrowColor }}>
                      {editedEyebrow.trim() || t('launchPreview')}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div
                      className="text-[15px] font-extrabold leading-tight line-clamp-2"
                      style={{ color: previewPalette.headlineColor }}
                    >
                      {hasItalicHighlight ? (
                        <>
                          {activeHeadline.slice(0, hiIdx)}
                          <span
                            style={{
                              fontFamily: 'Gelasio, Georgia, serif',
                              fontStyle: 'italic',
                              fontWeight: 400,
                              color: previewPalette.eyebrowColor,
                            }}
                          >
                            {activeHeadline.slice(hiIdx, hiIdx + highlightPhrase.length)}
                          </span>
                          {activeHeadline.slice(hiIdx + highlightPhrase.length)}
                        </>
                      ) : (
                        activeHeadline
                      )}
                    </div>
                    {editedDescription.trim() && (
                      <div className="text-[10px] leading-snug line-clamp-1" style={{ color: previewPalette.descriptionColor }}>
                        {editedDescription.trim()}
                      </div>
                    )}
                  </div>
                  <div className="relative pb-1">
                    <div className="w-[82%] rounded-lg overflow-hidden shadow-xl border border-slate-700 bg-slate-900">
                      <div className="h-2.5 px-2 flex items-center gap-1 bg-slate-800">
                        <span className="w-1 h-1 rounded-full bg-rose-400/80" />
                        <span className="w-1 h-1 rounded-full bg-amber-400/80" />
                        <span className="w-1 h-1 rounded-full bg-emerald-400/80" />
                      </div>
                      <img src={activeMainSrc} alt={t('capturedPreview')} className="w-full h-28 object-cover object-top block" />
                    </div>
                    {activeDetailSrc && (
                      <div className="absolute right-0 bottom-0 w-[34%] rounded-md overflow-hidden shadow-2xl border border-slate-600 bg-slate-900">
                        <img src={activeDetailSrc} alt={t('productDetailPreview')} className="w-full h-14 object-cover object-top block" />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
              <div
                data-url-kit-visual-preview
                className="rounded-xl border border-slate-700/70 overflow-hidden p-4 relative space-y-3"
                style={previewBgStyle}
              >
                <div
                  className="flex items-center justify-between pb-2 border-b text-[10px]"
                  style={{ borderColor: previewPalette.ruleColor }}
                >
                  <div className="flex items-center gap-1.5 font-extrabold tracking-tight" style={{ color: previewPalette.headlineColor }}>
                    {draft.logoDataUrl && (
                      <img src={draft.logoDataUrl} alt="" className="w-3.5 h-3.5 rounded-sm object-contain" />
                    )}
                    <span>{draft.brandName}</span>
                  </div>
                  <span
                    className="text-[8px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border"
                    style={{ color: previewPalette.eyebrowColor, borderColor: previewPalette.ruleColor }}
                  >
                    {(draft.topBadge || editedCtaText.trim() || t('launchPreview')).slice(0, 22)}
                  </span>
                </div>

                <div className="grid grid-cols-12 gap-3.5 items-center">
                  <div className="col-span-6 space-y-1.5 min-w-0">
                    {editedEyebrow.trim() && (
                      <div
                        className="text-[9px] font-extrabold uppercase tracking-wider truncate"
                        style={{ color: previewPalette.eyebrowColor }}
                      >
                        {editedEyebrow.trim()}
                      </div>
                    )}
                    <div
                      className="text-[15px] font-extrabold leading-tight line-clamp-3"
                      style={{ color: previewPalette.headlineColor }}
                    >
                      {hasItalicHighlight ? (
                        <>
                          {activeHeadline.slice(0, hiIdx)}
                          <span
                            className="px-1 rounded-[2px]"
                            style={{
                              fontFamily: 'Gelasio, Georgia, serif',
                              fontStyle: 'italic',
                              fontWeight: 400,
                              backgroundColor: previewPalette.highlightBgColor,
                            }}
                          >
                            {activeHeadline.slice(hiIdx, hiIdx + highlightPhrase.length)}
                          </span>
                          {activeHeadline.slice(hiIdx + highlightPhrase.length)}
                        </>
                      ) : (
                        activeHeadline
                      )}
                    </div>
                    {editedDescription.trim() && (
                      <div
                        className="text-[11px] leading-snug line-clamp-2"
                        style={{ color: previewPalette.descriptionColor }}
                      >
                        {editedDescription.trim()}
                      </div>
                    )}
                    <div className="pt-1 flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 text-[9px] font-bold px-2.5 py-1 rounded-md shadow-xs"
                        style={{ backgroundColor: previewPalette.ctaFill, color: previewPalette.ctaTextColor }}
                      >
                        <span>{(editedCtaText.trim() || t('exploreProduct')).slice(0, 22)}</span>
                        <span>↗</span>
                      </span>
                    </div>
                    {activeDetailSrc ? (
                      <div className="pt-1">
                        <img
                          src={activeDetailSrc}
                          alt={t('productDetailPreview')}
                          className="w-28 h-14 object-cover object-top rounded-md shadow-md border border-black/10"
                        />
                      </div>
                    ) : (
                      previewHighlights.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {previewHighlights.map(tag => (
                            <span
                              key={tag}
                              className="text-[9px] font-semibold px-1.5 py-0.5 rounded"
                              style={{
                                color: previewPalette.highlightsColor,
                                backgroundColor: 'rgba(15, 23, 42, 0.06)',
                              }}
                            >
                              ✦ {tag}
                            </span>
                          ))}
                        </div>
                      )
                    )}
                  </div>
                  <div className="col-span-6">
                    <div
                      className="rounded-lg overflow-hidden shadow-xl border border-black/10 bg-white"
                      style={{ transform: 'rotate(-2.5deg)' }}
                    >
                      <div className="h-3 px-2 flex items-center gap-1 bg-slate-100 border-b border-black/5">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
                      </div>
                      <img
                        src={activeMainSrc}
                        alt={t('capturedPreview')}
                        className="w-full h-36 object-cover object-top block"
                      />
                    </div>
                  </div>
                </div>
              </div>
              )
            ) : (
              <div
                data-url-kit-no-shot
                className="rounded-xl border border-dashed border-slate-700 bg-slate-950/70 p-4 text-center space-y-1"
              >
                <span className="text-xs font-semibold text-slate-200 block">
                  {t('noHeroScreenshotCaptured')}
                </span>
                <span className="text-[11px] text-slate-400 block">
                  {t('aStyledPosterCleanUploadPlaceholderWillAppear')}
                </span>
              </div>
            )}

            {candidates.length > 1 && (
              <div data-url-kit-shots className="rounded-xl border border-slate-700/80 bg-slate-950/60 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-slate-200 shrink-0">{t('capturedSections')}</span>
                    {draft.visualReason && (
                      <span data-url-kit-visual-reason className="text-slate-400 truncate" title={draft.visualReason}>
                        · {draft.visualReason}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    data-url-kit-detail-toggle
                    onClick={() => {
                      if (selectedDetailShotId !== 'none') {
                        setSelectedDetailShotId('none');
                      } else {
                        const alt =
                          candidates.find(c => c.id !== (activeMainShot?.id || '') && c.kind !== 'hero_top') ||
                          candidates.find(c => c.id !== (activeMainShot?.id || ''));
                        setSelectedDetailShotId(
                          alt ? alt.id : draft.secondaryScreenshotDataUrl ? 'default_secondary' : 'none'
                        );
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                      activeDetailSrc
                        ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t('detailCard') + ' '}{activeDetailSrc ? t('on') : t('off')}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {candidates.map(cand => {
                    const isSelected = (activeMainShot?.id || '') === cand.id;
                    const isAiPick = aiPrimaryCand?.id === cand.id;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        data-url-kit-candidate={cand.id}
                        onClick={() => {
                          setSelectedMainShotId(cand.id);
                          if (selectedDetailShotId === cand.id) {
                            const fallbackDetail = candidates.find(c => c.id !== cand.id && c.kind !== 'hero_top');
                            setSelectedDetailShotId(fallbackDetail ? fallbackDetail.id : 'none');
                          }
                        }}
                        className={`group relative rounded-lg overflow-hidden border text-left transition-all cursor-pointer bg-slate-900 ${
                          isSelected
                            ? 'border-indigo-400 ring-2 ring-indigo-400/50'
                            : 'border-slate-700/80 hover:border-slate-500 opacity-85 hover:opacity-100'
                        }`}
                      >
                        <div className="relative h-12 bg-slate-950 overflow-hidden">
                          <img src={cand.dataUrl} alt={locale === DEFAULT_LOCALE ? cand.label : t(candidateLabels[cand.kind])} className="w-full h-full object-cover object-top" />
                          {isAiPick && (
                            <span className="absolute top-1 left-1 px-1 py-[1px] rounded bg-emerald-500/90 text-[8px] font-extrabold text-slate-950 leading-none">
                              {t('ai')}
                            </span>
                          )}
                        </div>
                        <div className="px-1.5 py-1 text-[9px] font-semibold text-slate-200 truncate">
                          {locale === DEFAULT_LOCALE ? cand.label : t(candidateLabels[cand.kind])}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
              </div>

              <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="url-kit-headline" className="text-xs font-semibold text-slate-300">
                    {t('headline')}
                  </label>
                  <span data-url-kit-headline-source className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-indigo-300 border border-slate-700">
                    {sourceLabel(draft.headlineSource)}
                  </span>
                </div>
                <input
                  id="url-kit-headline"
                  data-url-kit-headline-input
                  type="text"
                  maxLength={200}
                  value={editedHeadline}
                  onChange={e => setEditedHeadline(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="url-kit-description" className="text-xs font-semibold text-slate-300">
                    {t('description')}
                  </label>
                  <span data-url-kit-description-source className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {sourceLabel(draft.descriptionSource)}
                  </span>
                </div>
                <textarea
                  id="url-kit-description"
                  data-url-kit-description-input
                  rows={2}
                  maxLength={320}
                  value={editedDescription}
                  onChange={e => setEditedDescription(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-400 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label htmlFor="url-kit-eyebrow" className="text-xs font-semibold text-slate-300">
                    {t('eyebrowBadge')}
                  </label>
                  <input
                    id="url-kit-eyebrow"
                    data-url-kit-eyebrow-input
                    type="text"
                    maxLength={40}
                    value={editedEyebrow}
                    onChange={e => setEditedEyebrow(e.target.value)}
                    placeholder={draft.brandName}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="url-kit-cta" className="text-xs font-semibold text-slate-300">
                    {t('ctaButton')}
                  </label>
                  <input
                    id="url-kit-cta"
                    data-url-kit-cta-input
                    type="text"
                    maxLength={24}
                    value={editedCtaText}
                    onChange={e => setEditedCtaText(e.target.value)}
                    placeholder={t('exploreProduct')}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="url-kit-highlights" className="text-xs font-semibold text-slate-300">
                  {t('featurePills')}
                </label>
                <input
                  id="url-kit-highlights"
                  data-url-kit-highlights-input
                  type="text"
                  maxLength={120}
                  value={editedHighlightsText}
                  onChange={e => setEditedHighlightsText(e.target.value)}
                  placeholder={t('fastSetupPrivacyFirst')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-400"
                />
              </div>

            {quotaInfo && (
              <p className="text-[11px] text-slate-400" data-url-kit-quota>
                {quotaText}
              </p>
            )}

            {needsOverwriteConfirm && (
              <div data-url-kit-conflict-warning className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 space-y-2.5 text-xs">
                <p className="text-amber-100 font-semibold">
                  {t('yourCanvasChangedWhileThisDraftWasBeing')}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    data-url-kit-keep
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800 font-semibold cursor-pointer"
                  >
                    {t('keepCurrentCanvas')}
                  </button>
                  <button
                    type="button"
                    data-url-kit-overwrite
                    disabled={isApplying}
                    onClick={() => void commitDraft(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isApplying ? t('applying') : t('overwriteCanvas')}
                  </button>
                </div>
              </div>
            )}

            {errorMessage && (
              <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {displayedError}
              </p>
            )}

            {!needsOverwriteConfirm && (
              <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-3">
                <button
                  type="button"
                  data-url-kit-discard
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  {t('discard')}
                </button>
                <button
                  type="button"
                  data-url-kit-apply
                  disabled={isApplying}
                  onClick={() => void commitDraft(false)}
                  className="flex-1 bg-gradient-to-r from-indigo-600 via-indigo-500 to-blue-600 hover:from-indigo-500 hover:via-indigo-400 hover:to-blue-500 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-md shadow-indigo-500/25 transition-all cursor-pointer"
                >
                  {isApplying ? t('applying') : t('applyToCanvas')}
                </button>
              </div>
            )}
              </div>
            </div>
          </div>
          );
        })()}

        {phase === 'error' && (
          <div className="space-y-4" data-url-kit-error-view>
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <div className="space-y-1">
                <strong className="block font-bold">{t('couldNotGenerateUrlDraft')}</strong>
                <p data-url-kit-error className="m-0 leading-relaxed">{displayedError}</p>
              </div>
            </div>
            <p className="text-xs text-slate-400">
              {t('yourExistingCanvasHasNotBeenTouchedYou')}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                data-url-kit-retry
                onClick={() => {
                  setPhase('input');
                  setErrorMessage('');
                  setLastErrorCode('');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('tryAnotherUrl')}</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-url-kit-upload-fallback
                  onClick={() => {
                    onClose();
                    onUploadLocalScreenshot();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('uploadScreenshot')}</span>
                </button>
                {lastErrorCode === 'quota_exceeded' && !isProUnlocked && onRequestPro && (
                  <button
                    type="button"
                    data-url-kit-upgrade-pro
                    onClick={onRequestPro}
                    className="inline-flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 via-indigo-500 to-blue-600 hover:from-indigo-500 hover:via-indigo-400 hover:to-blue-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-md shadow-indigo-500/25 transition-all cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t('urlUpgradeQuota', { count: config.proDailyLimit ?? 20 })}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
