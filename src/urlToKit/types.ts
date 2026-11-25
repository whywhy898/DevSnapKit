export type UrlKitStylePreset = 'brand' | 'dark' | 'spotlight' | 'paper' | 'minimal';

export interface UrlKitBrandTheme {
  accentColor: string;
  backgroundColor: string;
  surfaceMode: 'light' | 'dark';
}

export interface UrlKitConfig {
  enabled: boolean;
  turnstileSiteKey: string | null;
  allowAnyPublicDomain?: boolean;
  allowedDomains: string[];
  defaultPerUserLimit: number;
  freeTrialLimit?: number;
  proDailyLimit?: number;
  inviteRequired: boolean;
}

export interface UrlKitQuotaInfo {
  userUsed: number;
  userLimit: number;
  userRemaining: number;
  dailyUsed: number;
  dailyLimit: number;
  tier?: 'free' | 'invite' | 'pro';
  period?: 'total' | 'daily';
}

export interface UrlKitScreenshotCandidate {
  id: string;
  kind: 'hero_top' | 'product_ui' | 'feature_section';
  label: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface UrlKitDraft {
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
  screenshotCandidates?: UrlKitScreenshotCandidate[];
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
  stylePreset?: UrlKitStylePreset;
  brandTheme?: UrlKitBrandTheme;
  brandName: string;
  extractor: string;
  modelId?: string;
  fallbackUsed?: boolean;
  quota?: UrlKitQuotaInfo;
}

export interface UrlKitCaptureFailure {
  ok: false;
  code: string;
  error: string;
  quota?: UrlKitQuotaInfo;
}

export interface UrlKitCaptureSuccess extends UrlKitDraft {
  ok: true;
  timingsMs?: {
    total: number;
    preflight: number;
    robots: number;
    browser: number;
    extract: number;
  };
}
