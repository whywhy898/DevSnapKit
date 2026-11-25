export type UrlKitAiMode =
  | 'rules'
  | 'auto'
  | 'gemini-4-hydrogen'
  | 'gemini-3.8-flash'
  | 'gemini-3.7-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.1-flash-lite'
  | (string & {});

export type UrlKitStylePreset = 'brand' | 'dark' | 'minimal';

export interface BrandTheme {
  accentColor: string;
  backgroundColor: string;
  surfaceMode: 'light' | 'dark';
}

export interface CapturedVisualCandidate {
  id: string;
  kind: 'hero_top' | 'product_ui' | 'feature_section';
  label: string;
  pageY: number;
  width: number;
  height: number;
  dataUrl: string;
  heuristicScore: number;
  bytesPerPixel: number;
  captionHint?: string;
}

export interface ScreenshotCandidatePublic {
  id: string;
  kind: 'hero_top' | 'product_ui' | 'feature_section';
  label: string;
  dataUrl: string;
  width: number;
  height: number;
}

export type UrlKitErrorCode =
  | 'invalid_url'
  | 'ssrf_blocked'
  | 'domain_not_allowed'
  | 'outbound_blocked'
  | 'robots_disallowed'
  | 'redirect_limit_exceeded'
  | 'redirect_loop'
  | 'login_or_challenge_wall'
  | 'quota_exceeded'
  | 'daily_quota_exceeded'
  | 'rate_limited'
  | 'concurrency_limited'
  | 'service_disabled'
  | 'idempotency_conflict'
  | 'in_progress'
  | 'capture_timeout'
  | 'capture_failed'
  | 'untrustworthy_page'
  | 'cancelled'
  | 'unauthorized'
  | 'misconfigured';

export interface WorkerEnv {
  MYBROWSER?: any;
  QUOTA_DO: DurableObjectNamespace;
  ALLOWED_TARGET_DOMAINS?: string;
  ALLOWED_STATIC_ASSET_DOMAINS?: string;
  URL_KIT_INTERNAL_SECRET?: string;
  GEMINI_API_KEY?: string;
  URL_KIT_DEFAULT_USER_LIMIT?: string;
  URL_KIT_DEFAULT_DAILY_LIMIT?: string;
  URL_KIT_FREE_TRIAL_LIMIT?: string;
  URL_KIT_FREE_IP_30D_LIMIT?: string;
  URL_KIT_PRO_DAILY_LIMIT?: string;
  URL_KIT_MAX_CONCURRENT?: string;
  URL_KIT_CAPTURE_TIMEOUT_MS?: string;
  URL_KIT_MAX_REQUESTS?: string;
  URL_KIT_MAX_BYTES?: string;
  URL_KIT_AI_MODE?: string;
  AI_PROVIDER?: string;
  AI_BASE_URL?: string;
  AI_PRIMARY_MODEL?: string;
  AI_FALLBACK_MODEL?: string;
  COMMAND_CODE_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_FALLBACK_MODEL?: string;
}

export interface ExtractedSignals {
  httpStatus: number;
  finalHostname: string;
  lang: string;
  title: string;
  ogSiteName: string;
  ogTitle: string;
  ogDescription: string;
  metaDescription: string;
  h1: string;
  heroSubtitle: string;
  hasPasswordInput: boolean;
  hasChallengeMarker: boolean;
  bodyTextSample: string;
  isBlankCanvas: boolean;
  featureHighlights?: string[];
  ctaText?: string;
  eyebrowHint?: string;
  brandTheme?: BrandTheme;
  logoUrl?: string;
  inlineLogoSvgDataUrl?: string;
}

export interface UrlKitCopyDraft {
  trustworthy: boolean;
  reason?: string;
  brandName: string;
  hostname: string;
  headline: string;
  headlineSource: string;
  description: string;
  descriptionSource: string;
  eyebrow?: string;
  highlightPhrase?: string;
  ctaText?: string;
  topBadge?: string;
  highlights?: string[];
  recommendedStyle?: UrlKitStylePreset;
  brandTheme?: BrandTheme;
  primaryCandidateIndex?: number;
  secondaryCandidateIndex?: number;
  visualReason?: string;
  extractor: UrlKitAiMode;
  modelId?: string;
  fallbackUsed?: boolean;
  tokenUsage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  estimatedCostUsd?: number;
}

export interface QuotaSnapshot {
  userUsed: number;
  userLimit: number;
  userRemaining: number;
  dailyUsed: number;
  dailyLimit: number;
  tier?: 'free' | 'invite' | 'pro';
  period?: 'total' | 'daily';
}

export interface InternalCaptureRequest {
  url: string;
  idempotencyKey: string;
  identityHash: string;
  clientIpHash: string;
  authKind: 'free' | 'invite' | 'pro';
  aiMode?: string;
}

export interface UrlKitSuccessResponse {
  ok: true;
  status: 'ready' | 'degraded';
  degradedReason?: string;
  hostname: string;
  captureKind?: 'product_ui' | 'website_hero';
  screenshotDataUrl: string | null;
  screenshotLabel: 'Product UI preview' | 'Website hero';
  screenshotWidth?: number;
  screenshotHeight?: number;
  secondaryScreenshotDataUrl?: string | null;
  secondaryScreenshotWidth?: number;
  secondaryScreenshotHeight?: number;
  screenshotCandidates?: ScreenshotCandidatePublic[];
  visualReason?: string;
  logoDataUrl?: string | null;
  headline: string;
  headlineSource: string;
  description: string;
  descriptionSource: string;
  eyebrow?: string;
  highlightPhrase?: string;
  ctaText?: string;
  topBadge?: string;
  highlights?: string[];
  recommendedStyle?: UrlKitStylePreset;
  brandTheme?: BrandTheme;
  brandName: string;
  extractor: UrlKitAiMode;
  modelId?: string;
  fallbackUsed?: boolean;
  tokenUsage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  estimatedCostUsd?: number;
  timingsMs: {
    total: number;
    preflight: number;
    robots: number;
    browser: number;
    extract: number;
  };
  quota?: QuotaSnapshot;
}

export interface UrlKitErrorResponse {
  ok: false;
  code: UrlKitErrorCode;
  error: string;
  quota?: QuotaSnapshot;
}
