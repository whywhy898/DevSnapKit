import type { ObjectFrame, SlotPresentation } from '../composition/types';
import type { EditorSnapshot } from '../useHistory';
import { buildCuratedSnapshot } from '../templates/collection/apply';
import { adaptCuratedLayoutToCanvas, type TargetCanvasSize } from '../templates/collection/responsive';
import { validateText } from '../text/document';
import type { TextRun } from '../text/types';
import type { UrlKitDraft, UrlKitStylePreset } from './types';

export interface UrlKitStyleOption {
  id: UrlKitStylePreset;
  label: string;
  shortLabel: string;
  hint: string;
}

export const URL_KIT_STYLE_OPTIONS: readonly UrlKitStyleOption[] = [
  { id: 'brand', label: 'Editorial', shortLabel: 'Editorial', hint: 'Left copy + tilted showcase' },
  { id: 'minimal', label: 'Center Stage', shortLabel: 'Center', hint: 'Top centered + full-width UI' },
  { id: 'dark', label: 'Dark Stage', shortLabel: 'Dark', hint: 'Obsidian glow + stacked card' },
  { id: 'spotlight', label: 'Bold Split', shortLabel: 'Split', hint: 'Left accent bar + angled UI' },
  { id: 'paper', label: 'Duo Grid', shortLabel: 'Duo', hint: 'Square 2-column showcase' },
];

export interface BuildUrlKitSnapshotOptions {
  preserveAspectRatioId?: string;
  targetCanvasSize?: TargetCanvasSize;
}

export interface ResolvedUrlKitPalette {
  style: UrlKitStylePreset;
  accentColor: string;
  surfaceBg: string;
  gradColor1: string;
  gradColor2: string;
  gradAngle: number;
  vfxGlow: boolean;
  vfxGlowColor: string;
  vfxGlowOpacity: number;
  vfxNoise: boolean;
  vfxNoiseOpacity: number;
  headlineColor: string;
  descriptionColor: string;
  eyebrowColor: string;
  highlightsColor: string;
  highlightBgColor: string;
  haloColor: string;
  ringColor: string;
  ruleColor: string;
  ctaFill: string;
  ctaTextColor: string;
  frameMode: 'browser-light' | 'browser-dark' | 'plain';
}

const CJK_RE = /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function parseHex(raw?: string): [number, number, number] {
  const clean = (raw || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
  }
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [79, 70, 229]; // fallback #4f46e5
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  const w = clamp(weightB, 0, 1);
  return rgbToHex([a[0] * (1 - w) + b[0] * w, a[1] * (1 - w) + b[1] * w, a[2] * (1 - w) + b[2] * w]);
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function resolveUrlKitPalette(accentRaw?: string, style: UrlKitStylePreset = 'brand'): ResolvedUrlKitPalette {
  const accentColor = rgbToHex(parseHex(accentRaw));
  const [r, , b] = parseHex(accentColor);
  const lum = luminance(accentColor);
  const isWarm = r > b + 20;

  if (style === 'dark') {
    const brightAccent = lum < 0.45 ? mixHex(accentColor, '#ffffff', 0.44) : accentColor;
    return {
      style,
      accentColor,
      surfaceBg: '#0b0f14',
      gradColor1: '#070b14',
      gradColor2: mixHex('#0f172a', accentColor, 0.24),
      gradAngle: 135,
      vfxGlow: true,
      vfxGlowColor: brightAccent,
      vfxGlowOpacity: 28,
      vfxNoise: true,
      vfxNoiseOpacity: 4,
      headlineColor: '#f8fafc',
      descriptionColor: '#a8b2be',
      eyebrowColor: brightAccent,
      highlightsColor: '#94a3b8',
      highlightBgColor: brightAccent,
      haloColor: `${brightAccent}24`,
      ringColor: '#25303d',
      ruleColor: '#25303d',
      ctaFill: brightAccent,
      ctaTextColor: '#0b0f14',
      frameMode: 'browser-dark',
    };
  }

  if (style === 'minimal') {
    const deepEyebrow = lum > 0.55 ? mixHex(accentColor, '#3b2f06', 0.46) : mixHex(accentColor, '#0f172a', 0.18);
    return {
      style,
      accentColor,
      surfaceBg: '#f8fafc',
      gradColor1: '#f8fafc',
      gradColor2: mixHex('#ffffff', accentColor, 0.08),
      gradAngle: 135,
      vfxGlow: false,
      vfxGlowColor: accentColor,
      vfxGlowOpacity: 15,
      vfxNoise: false,
      vfxNoiseOpacity: 0,
      headlineColor: '#0f172a',
      descriptionColor: '#475569',
      eyebrowColor: deepEyebrow,
      highlightsColor: '#334155',
      highlightBgColor: lum >= 0.55 ? mixHex(accentColor, '#fff6b8', 0.14) : mixHex(accentColor, '#ffffff', 0.7),
      haloColor: `${accentColor}2e`,
      ringColor: mixHex(accentColor, '#ffffff', 0.45),
      ruleColor: '#e2e8f0',
      ctaFill: '#0f172a',
      ctaTextColor: '#ffffff',
      frameMode: 'browser-light',
    };
  }

  if (style === 'spotlight') {
    const panelFill =
      lum > 0.48
        ? '#232215'
        : lum > 0.36
          ? mixHex(accentColor, '#0f172a', 0.16)
          : accentColor;
    const surfaceBg = isWarm ? '#F5F2EA' : '#F1F5F9';
    const highlightAccent = lum < 0.45 ? mixHex(accentColor, '#ffffff', 0.5) : accentColor;
    return {
      style,
      accentColor,
      surfaceBg,
      gradColor1: panelFill,
      gradColor2: surfaceBg,
      gradAngle: 90,
      vfxGlow: false,
      vfxGlowColor: highlightAccent,
      vfxGlowOpacity: 0,
      vfxNoise: false,
      vfxNoiseOpacity: 0,
      headlineColor: '#FFFDF7',
      descriptionColor: isWarm ? '#FFF0DF' : '#E2E8F0',
      eyebrowColor: '#334155',
      highlightsColor: '#475569',
      highlightBgColor: highlightAccent,
      haloColor: `${accentColor}30`,
      ringColor: '#CBD5E1',
      ruleColor: '#CBD5E1',
      ctaFill: panelFill,
      ctaTextColor: '#FFFDF7',
      frameMode: 'browser-light',
    };
  }

  // Editorial Poster ('brand') & Paper OG ('paper'): HSL-aware airy paper + crisp high-contrast ink & marker highlight
  const surfaceBg = mixHex('#ffffff', accentColor, lum > 0.55 ? 0.08 : 0.045);
  const gradColor2 = mixHex('#ffffff', accentColor, lum > 0.55 ? 0.15 : 0.09);
  const inkColor = isWarm ? '#242313' : '#0f172a';
  const descriptionColor = isWarm ? '#67624c' : '#475569';
  const eyebrowColor = lum > 0.55 ? mixHex(accentColor, '#3b2f06', 0.48) : mixHex(accentColor, '#0f172a', 0.18);
  const highlightBgColor = lum >= 0.55 ? mixHex(accentColor, '#fff6b8', 0.12) : mixHex(accentColor, '#ffffff', 0.68);
  const glowTint = lum < 0.35 ? mixHex(accentColor, '#ffffff', 0.35) : accentColor;

  return {
    style: style === 'paper' ? 'paper' : 'brand',
    accentColor,
    surfaceBg,
    gradColor1: surfaceBg,
    gradColor2,
    gradAngle: 135,
    vfxGlow: false,
    vfxGlowColor: glowTint,
    vfxGlowOpacity: 24,
    vfxNoise: false,
    vfxNoiseOpacity: 0,
    headlineColor: inkColor,
    descriptionColor,
    eyebrowColor,
    highlightsColor: eyebrowColor,
    highlightBgColor,
    haloColor: `${glowTint}52`,
    ringColor: mixHex(accentColor, '#ffffff', 0.42),
    ruleColor: mixHex(accentColor, '#dcd8cc', 0.82),
    ctaFill: inkColor,
    ctaTextColor: '#fffdf4',
    frameMode: 'browser-light',
  };
}

export function buildHeadlineRuns(
  headline: string,
  highlightPhrase: string | undefined,
  highlightBgColor: string,
  isDark: boolean
): TextRun[] | undefined {
  const cleanHead = headline;
  const target = (highlightPhrase || '').trim();
  if (!cleanHead || !target || target.length >= cleanHead.length) return undefined;
  const idx = cleanHead.toLowerCase().indexOf(target.toLowerCase());
  if (idx === -1) return undefined;

  const before = cleanHead.slice(0, idx);
  const match = cleanHead.slice(idx, idx + target.length);
  const after = cleanHead.slice(idx + target.length);
  const cjk = CJK_RE.test(cleanHead);

  const emphasisStyle: Omit<TextRun, 'text'> = cjk
    ? isDark
      ? { color: highlightBgColor }
      : { highlightColor: highlightBgColor }
    : isDark
      ? { font: 'gelasio', weight: 400, italic: true, color: highlightBgColor }
      : { font: 'gelasio', weight: 400, italic: true, highlightColor: highlightBgColor };

  const runs: TextRun[] = [];
  if (before) runs.push({ text: before });
  runs.push({ text: match, ...emphasisStyle });
  if (after) runs.push({ text: after });
  return runs;
}

function resolveSecondaryMediaUrls(
  draft: Pick<UrlKitDraft, 'secondaryScreenshotDataUrl' | 'hostname'>
): { secondarySrc: string | null; secondaryName: string; secondaryMediaOrigin: EditorSnapshot['secondaryMediaOrigin'] } {
  if (draft.secondaryScreenshotDataUrl) {
    return {
      secondarySrc: draft.secondaryScreenshotDataUrl,
      secondaryName: `${draft.hostname}-detail.jpg`,
      secondaryMediaOrigin: { kind: 'user' },
    };
  }
  return {
    secondarySrc: null,
    secondaryName: '',
    secondaryMediaOrigin: { kind: 'unknown' },
  };
}

function buildMinimalSceneSnapshot(
  cleanBefore: EditorSnapshot,
  draft: Pick<
    UrlKitDraft,
    | 'headline'
    | 'description'
    | 'screenshotDataUrl'
    | 'logoDataUrl'
    | 'hostname'
    | 'eyebrow'
    | 'highlightPhrase'
    | 'brandTheme'
    | 'captureKind'
    | 'screenshotWidth'
    | 'screenshotHeight'
  >,
  palette: ResolvedUrlKitPalette,
  prefix: string,
  primaryMedia: { nextImageSrc: string; nextImageName: string; nextOrigin: EditorSnapshot['primaryMediaOrigin'] }
): EditorSnapshot {
  const base = buildCuratedSnapshot(cleanBefore, 'scene-producthunt', prefix);
  const headlineId = base.templateContext?.textRoles?.headline;
  const descriptionId = base.templateContext?.textRoles?.description;
  const cleanHeadline = draft.headline.trim();
  const cleanDescription = draft.description.trim();
  const cleanEyebrow = (draft.eyebrow || '').trim();
  const headlineIsCjk = CJK_RE.test(cleanHeadline);
  const headlineRuns = buildHeadlineRuns(cleanHeadline, draft.highlightPhrase, palette.highlightBgColor, false);

  const hiddenIds = [...(base.compositionDocument?.hiddenIds ?? [])];
  const coreLayers = base.textDocument.layers.map(layer => {
    if (layer.id === headlineId) {
      const next: any = {
        ...layer,
        content: cleanHeadline,
        centerX: 0.5,
        centerY: 0.175,
        widthRatio: 0.78,
        font: 'manrope',
        fontSize: 48,
        weight: 800,
        align: 'center',
        lineHeight: 1.12,
        letterSpacing: headlineIsCjk ? 0 : -1.2,
        color: palette.headlineColor,
      };
      if (headlineRuns) next.runs = headlineRuns;
      else delete next.runs;
      return validateText(next);
    }
    if (layer.id === descriptionId) {
      if (!cleanDescription && !hiddenIds.includes(layer.id)) hiddenIds.push(layer.id);
      const next: any = {
        ...layer,
        content: cleanDescription || ' ',
        centerX: 0.5,
        centerY: 0.285,
        widthRatio: 0.68,
        font: 'manrope',
        fontSize: 19,
        weight: 400,
        align: 'center',
        lineHeight: 1.38,
        color: palette.descriptionColor,
      };
      delete next.runs;
      return validateText(next);
    }
    return layer;
  });

  const nextLayers = [...coreLayers];
  const nextRoles: { [role: string]: string; headline: string; description: string } = {
    ...(base.templateContext?.textRoles ?? {
      headline: headlineId || `${prefix}-headline`,
      description: descriptionId || `${prefix}-description`,
    }),
  };
  const nextOrder = [...(base.compositionDocument?.order ?? ['main', ...coreLayers.map(l => l.id)])];

  if (cleanEyebrow) {
    const eyebrowId = `${prefix}-eyebrow`;
    nextLayers.unshift(
      validateText({
        id: eyebrowId,
        content: cleanEyebrow,
        centerX: 0.5,
        centerY: 0.08,
        widthRatio: 0.64,
        font: 'manrope',
        fontSize: 13,
        weight: 800,
        italic: false,
        color: palette.eyebrowColor,
        align: 'center',
        lineHeight: 1.25,
        letterSpacing: 1.8,
        textTransform: 'uppercase',
      })
    );
    nextRoles.eyebrow = eyebrowId;
    nextOrder.push(eyebrowId);
  }

  const mainFrame: ObjectFrame = { centerX: 0.5, centerY: 0.675, widthRatio: 0.82, heightRatio: 0.56, rotation: 0 };
  const mainFrameStyle = draft.brandTheme?.surfaceMode === 'dark' ? 'browser-dark' : 'browser-light';
  const mainPresentation: SlotPresentation = {
    frame: mainFrameStyle,
    fit: 'cover',
    align: 'top',
    title: draft.hostname,
    shadow: { x: 0, y: 18, blur: 40, color: '#0f172a1f', referenceWidth: 1270 },
  };

  return {
    ...base,
    imageSrc: primaryMedia.nextImageSrc,
    imageName: primaryMedia.nextImageName,
    primaryMediaOrigin: primaryMedia.nextOrigin,
    logoDataUrl: draft.logoDataUrl || null,
    logoOpacity: 1,
    windowTitle: draft.hostname || base.windowTitle,
    bgType: 'gradient',
    isCustomGradient: true,
    customGradColor1: palette.gradColor1,
    customGradColor2: palette.gradColor2,
    customGradAngle: palette.gradAngle,
    vfxGlow: false,
    vfxNoise: false,
    templateContext: base.templateContext ? { ...base.templateContext, textRoles: nextRoles } : base.templateContext,
    textDocument: { version: 1, layers: nextLayers },
    compositionDocument: base.compositionDocument
      ? {
          ...base.compositionDocument,
          placements: { ...base.compositionDocument.placements, main: mainFrame },
          mediaPresentation: { ...base.compositionDocument.mediaPresentation, main: mainPresentation },
          order: [...new Set(nextOrder)],
          knownTextIds: nextLayers.map(l => l.id),
          hiddenIds,
        }
      : null,
  };
}

export function buildUrlKitSnapshot(
  before: EditorSnapshot,
  draft: Pick<
    UrlKitDraft,
    | 'headline'
    | 'description'
    | 'screenshotDataUrl'
    | 'secondaryScreenshotDataUrl'
    | 'logoDataUrl'
    | 'hostname'
    | 'eyebrow'
    | 'highlightPhrase'
    | 'ctaText'
    | 'topBadge'
    | 'highlights'
    | 'stylePreset'
    | 'recommendedStyle'
    | 'brandTheme'
    | 'brandName'
    | 'captureKind'
    | 'screenshotWidth'
    | 'screenshotHeight'
  >,
  prefix: string,
  options?: BuildUrlKitSnapshotOptions
): EditorSnapshot {
  const cleanBefore: EditorSnapshot = {
    ...before,
    imageSrc: '',
    secondarySrc: null,
    primaryMediaOrigin: { kind: 'unknown' },
    secondaryMediaOrigin: { kind: 'unknown' },
    compositionDocument: null,
    logoDataUrl: null,
    qrUrl: '',
    customBrandWatermark: '',
  };

  const style: UrlKitStylePreset = draft.stylePreset || draft.recommendedStyle || 'brand';
  const palette = resolveUrlKitPalette(draft.brandTheme?.accentColor, style);

  const keepUserScreenshot =
    !draft.screenshotDataUrl &&
    before.primaryMediaOrigin?.kind === 'user' &&
    Boolean(before.imageSrc) &&
    !before.imageName.endsWith('-hero.jpg');
  const nextImageSrc = draft.screenshotDataUrl ?? (keepUserScreenshot ? before.imageSrc : '');
  const nextImageName = draft.screenshotDataUrl
    ? `${draft.hostname}-hero.jpg`
    : keepUserScreenshot
      ? before.imageName
      : '';
  const nextOrigin = draft.screenshotDataUrl || keepUserScreenshot ? ({ kind: 'user' } as const) : ({ kind: 'unknown' } as const);

  let populated: EditorSnapshot;

  if (style === 'minimal') {
    populated = buildMinimalSceneSnapshot(cleanBefore, draft, palette, prefix, { nextImageSrc, nextImageName, nextOrigin });
  } else if (style === 'spotlight') {
    // Bold Split ('spotlight'): feature-spotlight 1200x630 split panel + floating angled browser(s)
    const base = buildCuratedSnapshot(cleanBefore, 'feature-spotlight', prefix);
    const roles = base.templateContext?.textRoles ?? { headline: `${prefix}-headline`, description: `${prefix}-description` };
    const cleanHeadline = draft.headline.trim();
    const cleanDescription = draft.description.trim();
    const cleanEyebrow = (draft.eyebrow || '').trim() || 'PRODUCT LAUNCH';
    const cleanBrand = (draft.brandName || draft.hostname.replace(/^www\./, '')).trim();
    const cleanBadge = (draft.topBadge || draft.ctaText || 'LAUNCH PREVIEW').trim().slice(0, 24);
    const headlineRuns = buildHeadlineRuns(cleanHeadline, draft.highlightPhrase, palette.highlightBgColor, true);
    const headlineIsCjk = CJK_RE.test(cleanHeadline);

    const secondaryMedia = nextImageSrc
      ? resolveSecondaryMediaUrls(draft)
      : { secondarySrc: null, secondaryName: '', secondaryMediaOrigin: { kind: 'unknown' as const } };
    const hasSecondary = Boolean(secondaryMedia.secondarySrc);
    const hiddenIds = [...(base.compositionDocument?.hiddenIds ?? [])].filter(id => id !== 'secondary');
    if (!hasSecondary) hiddenIds.push('secondary');

    const layers = base.textDocument.layers.map(layer => {
      if (layer.id === roles.brand) {
        return validateText({ ...layer, content: cleanBrand, color: '#FFFDF7' });
      }
      if (layer.id === roles.badge) {
        return validateText({ ...layer, content: cleanBadge.toUpperCase(), color: palette.highlightBgColor });
      }
      if (layer.id === roles.headline) {
        const next = {
          ...layer,
          content: cleanHeadline,
          color: '#FFFDF7',
          letterSpacing: headlineIsCjk ? 0 : -2.0,
        };
        if (headlineRuns) next.runs = headlineRuns;
        else delete next.runs;
        return validateText(next);
      }
      if (layer.id === roles.description) {
        if (!cleanDescription && !hiddenIds.includes(layer.id)) hiddenIds.push(layer.id);
        return validateText({ ...layer, content: cleanDescription || ' ', color: palette.descriptionColor });
      }
      if (layer.id === roles.eyebrow) {
        return validateText({ ...layer, content: cleanEyebrow.toUpperCase(), color: palette.eyebrowColor });
      }
      if (layer.id === roles.website) {
        return validateText({ ...layer, content: draft.hostname, color: '#1E293B' });
      }
      if (layer.id === roles.disclosure) {
        return validateText({ ...layer, content: `Product preview · ${draft.hostname}`, color: palette.descriptionColor });
      }
      return layer;
    });

    const decorations = (base.compositionDocument?.decorations ?? []).map(node =>
      node.id === 'motive-panel' ? { ...node, fill: palette.ctaFill } : node
    );

    populated = {
      ...base,
      imageSrc: nextImageSrc,
      imageName: nextImageName,
      primaryMediaOrigin: nextOrigin,
      secondarySrc: secondaryMedia.secondarySrc,
      secondaryName: secondaryMedia.secondaryName,
      secondaryMediaOrigin: secondaryMedia.secondaryMediaOrigin,
      logoDataUrl: null,
      windowTitle: draft.hostname || base.windowTitle,
      bgType: 'solid',
      solidColor: palette.surfaceBg,
      vfxGlow: false,
      vfxNoise: false,
      textDocument: { version: 1, layers },
      compositionDocument: base.compositionDocument
        ? {
            ...base.compositionDocument,
            detailVisible: hasSecondary,
            hiddenIds: [...new Set(hiddenIds)],
            decorations,
            mediaPresentation: {
              ...base.compositionDocument.mediaPresentation,
              main: {
                frame: 'browser-light',
                fit: 'cover',
                align: 'top',
                title: draft.hostname,
                shadow: { x: 8, y: 8, blur: 0, color: '#cbd5e1', referenceWidth: 750 },
              },
              secondary: {
                frame: 'browser-light',
                fit: 'cover',
                align: 'top',
                title: 'Product detail',
                shadow: { x: 6, y: 6, blur: 0, color: '#cbd5e1', referenceWidth: 510 },
              },
            },
          }
        : null,
    };
  } else if (style === 'paper') {
    // Duo Grid ('paper'): calm-split 1080x1080 square two-up side-by-side showcase (or wide single center)
    const base = buildCuratedSnapshot(cleanBefore, 'calm-split', prefix);
    const roles = base.templateContext?.textRoles ?? { headline: `${prefix}-headline`, description: `${prefix}-description` };
    const cleanHeadline = draft.headline.trim();
    const cleanDescription = draft.description.trim();
    const cleanEyebrow = (draft.eyebrow || '').trim() || 'PRODUCT LAUNCH';
    const cleanBrand = (draft.brandName || draft.hostname.replace(/^www\./, '')).trim();
    const headlineRuns = buildHeadlineRuns(cleanHeadline, draft.highlightPhrase, palette.highlightBgColor, false);
    const headlineIsCjk = CJK_RE.test(cleanHeadline);

    const secondaryMedia = nextImageSrc
      ? resolveSecondaryMediaUrls(draft)
      : { secondarySrc: null, secondaryName: '', secondaryMediaOrigin: { kind: 'unknown' as const } };
    const hasSecondary = Boolean(secondaryMedia.secondarySrc);
    const hiddenIds = [...(base.compositionDocument?.hiddenIds ?? [])].filter(id => id !== 'secondary');
    if (!hasSecondary) hiddenIds.push('secondary');

    const layers = base.textDocument.layers.map(layer => {
      if (layer.id === roles.brand) {
        return validateText({ ...layer, content: cleanBrand, color: palette.headlineColor });
      }
      if (layer.id === roles.eyebrow) {
        return validateText({ ...layer, content: cleanEyebrow.toUpperCase(), color: palette.eyebrowColor });
      }
      if (layer.id === roles.headline) {
        const next = {
          ...layer,
          content: cleanHeadline,
          color: palette.headlineColor,
          letterSpacing: headlineIsCjk ? 0 : -2.0,
        };
        if (headlineRuns) next.runs = headlineRuns;
        else delete next.runs;
        return validateText(next);
      }
      if (layer.id === roles.description) {
        if (!cleanDescription && !hiddenIds.includes(layer.id)) hiddenIds.push(layer.id);
        return validateText({ ...layer, content: cleanDescription || ' ', color: palette.descriptionColor });
      }
      if (layer.id === roles.website) {
        return validateText({ ...layer, content: `${draft.hostname} ↗`, color: palette.headlineColor });
      }
      if (layer.id === roles.disclosure) {
        return validateText({ ...layer, content: `Product preview · ${draft.hostname}`, color: palette.descriptionColor });
      }
      return layer;
    });

    const objects = (base.compositionDocument?.objects ?? []).map(node => {
      if (node.kind === 'button' && node.id === 'cta') {
        return {
          ...node,
          text: (draft.ctaText || 'Explore product').trim().slice(0, 22),
          fill: palette.ctaFill,
          color: palette.ctaTextColor,
        };
      }
      if (node.id === 'brand-mark' && node.kind === 'shape') {
        return { ...node, fill: palette.ctaFill, stroke: palette.surfaceBg, markVariant: 'orbit' as const };
      }
      return node;
    });

    const mainBrowserFrame = draft.brandTheme?.surfaceMode === 'dark' ? 'browser-dark' : 'browser-light';

    populated = {
      ...base,
      imageSrc: nextImageSrc,
      imageName: nextImageName,
      primaryMediaOrigin: nextOrigin,
      secondarySrc: secondaryMedia.secondarySrc,
      secondaryName: secondaryMedia.secondaryName,
      secondaryMediaOrigin: secondaryMedia.secondaryMediaOrigin,
      logoDataUrl: draft.logoDataUrl || null,
      logoOpacity: 1,
      windowTitle: draft.hostname || base.windowTitle,
      bgType: 'solid',
      solidColor: palette.surfaceBg,
      vfxGlow: false,
      vfxNoise: false,
      textDocument: { version: 1, layers },
      compositionDocument: base.compositionDocument
        ? {
            ...base.compositionDocument,
            detailVisible: hasSecondary,
            hiddenIds: [...new Set(hiddenIds)],
            objects,
            mediaPresentation: {
              ...base.compositionDocument.mediaPresentation,
              main: { frame: mainBrowserFrame, fit: 'cover', align: 'top', title: draft.hostname },
              secondary: { frame: 'browser-light', fit: 'cover', align: 'top', title: 'Product detail' },
            },
          }
        : null,
    };
  } else if (style === 'dark') {
    const base = buildCuratedSnapshot(cleanBefore, 'night-signal-duo', prefix);
    const roles = base.templateContext?.textRoles ?? { headline: `${prefix}-headline`, description: `${prefix}-description` };
    const cleanHeadline = draft.headline.trim();
    const cleanDescription = draft.description.trim();
    const cleanEyebrow = (draft.eyebrow || '').trim() || 'PRODUCT LAUNCH';
    const cleanBrand = (draft.brandName || draft.hostname.replace(/^www\./, '')).trim();
    const headlineRuns = buildHeadlineRuns(cleanHeadline, draft.highlightPhrase, palette.eyebrowColor, true);
    const headlineIsCjk = CJK_RE.test(cleanHeadline);

    const secondaryMedia = nextImageSrc
      ? resolveSecondaryMediaUrls(draft)
      : { secondarySrc: null, secondaryName: '', secondaryMediaOrigin: { kind: 'unknown' as const } };
    const hasSecondary = Boolean(secondaryMedia.secondarySrc);
    const hiddenIds = [...(base.compositionDocument?.hiddenIds ?? [])].filter(id => id !== 'secondary');
    if (!hasSecondary) hiddenIds.push('secondary');

    const layers = base.textDocument.layers.map(layer => {
      if (layer.id === roles.brand) {
        return validateText({ ...layer, content: cleanBrand, color: palette.headlineColor });
      }
      if (layer.id === roles.eyebrow) {
        return validateText({ ...layer, content: cleanEyebrow.toUpperCase(), color: palette.eyebrowColor });
      }
      if (layer.id === roles.headline) {
        const next = {
          ...layer,
          content: cleanHeadline,
          color: palette.headlineColor,
          letterSpacing: headlineIsCjk ? 0 : -2.6,
        };
        if (headlineRuns) next.runs = headlineRuns;
        else delete next.runs;
        return validateText(next);
      }
      if (layer.id === roles.description) {
        if (!cleanDescription && !hiddenIds.includes(layer.id)) hiddenIds.push(layer.id);
        return validateText({ ...layer, content: cleanDescription || ' ', color: palette.descriptionColor });
      }
      if (layer.id === roles.website) {
        return validateText({ ...layer, content: draft.hostname, color: palette.eyebrowColor });
      }
      if (layer.id === roles.disclosure) {
        return validateText({ ...layer, content: 'Product preview', color: '#8b97a8' });
      }
      return layer;
    });

    const objects = (base.compositionDocument?.objects ?? []).map(node => {
      if (node.kind === 'button' && node.id === 'cta') {
        return {
          ...node,
          text: (draft.ctaText || 'Explore product').trim().slice(0, 22),
          fill: palette.ctaFill,
          color: palette.ctaTextColor,
        };
      }
      if (node.id === 'brand-mark' && node.kind === 'shape') {
        return { ...node, fill: palette.eyebrowColor, stroke: palette.surfaceBg, markVariant: 'orbit' as const };
      }
      return node;
    });

    const decorations = (base.compositionDocument?.decorations ?? []).map(node => {
      if (node.id === 'night-glow') return { ...node, fill: palette.eyebrowColor };
      if (node.id === 'night-rule') return { ...node, fill: palette.ruleColor };
      return node;
    });

    populated = {
      ...base,
      imageSrc: nextImageSrc,
      imageName: nextImageName,
      primaryMediaOrigin: nextOrigin,
      secondarySrc: secondaryMedia.secondarySrc,
      secondaryName: secondaryMedia.secondaryName,
      secondaryMediaOrigin: secondaryMedia.secondaryMediaOrigin,
      logoDataUrl: draft.logoDataUrl || null,
      logoOpacity: 1,
      windowTitle: draft.hostname || base.windowTitle,
      bgType: 'solid',
      solidColor: palette.surfaceBg,
      vfxGlow: false,
      vfxNoise: false,
      textDocument: { version: 1, layers },
      compositionDocument: base.compositionDocument
        ? {
            ...base.compositionDocument,
            detailVisible: hasSecondary,
            hiddenIds: [...new Set(hiddenIds)],
            objects,
            decorations,
            mediaPresentation: {
              ...base.compositionDocument.mediaPresentation,
              main: { frame: 'browser-dark', fit: 'cover', align: 'top', title: draft.hostname },
              secondary: { frame: 'browser-dark', fit: 'cover', align: 'top', title: 'Product detail' },
            },
          }
        : null,
    };
  } else {
    // Editorial Poster ('brand'): uses editorial-honey 1600x1200 magazine poster skeleton + HSL-aware Brand DNA
    const base = buildCuratedSnapshot(cleanBefore, 'editorial-honey', prefix);
    const roles = base.templateContext?.textRoles ?? { headline: `${prefix}-headline`, description: `${prefix}-description` };
    const cleanHeadline = draft.headline.trim();
    const cleanDescription = draft.description.trim();
    const cleanEyebrow = (draft.eyebrow || '').trim() || 'PRODUCT LAUNCH';
    const cleanBrand = (draft.brandName || draft.hostname.replace(/^www\./, '')).trim();
    const cleanBadge = (draft.topBadge || draft.ctaText || 'LAUNCH PREVIEW').trim().slice(0, 24);
    const cleanHighlights = (draft.highlights || []).map(h => h.trim()).filter(Boolean).slice(0, 3);
    const highlightsText = cleanHighlights.length > 0 ? cleanHighlights.map(h => `✦ ${h}`).join('  ·  ') : '';
    const headlineRuns = buildHeadlineRuns(cleanHeadline, draft.highlightPhrase, palette.highlightBgColor, false);
    const headlineIsCjk = CJK_RE.test(cleanHeadline);

    const secondaryMedia = nextImageSrc
      ? resolveSecondaryMediaUrls(draft)
      : { secondarySrc: null, secondaryName: '', secondaryMediaOrigin: { kind: 'unknown' as const } };
    const hasSecondary = Boolean(secondaryMedia.secondarySrc);
    const hiddenIds = [...(base.compositionDocument?.hiddenIds ?? [])].filter(id => id !== 'secondary');
    if (!hasSecondary) hiddenIds.push('secondary');

    const layers = base.textDocument.layers.map(layer => {
      if (layer.id === roles.brand) {
        return validateText({ ...layer, content: cleanBrand, color: palette.headlineColor });
      }
      if (layer.id === roles.badge) {
        return validateText({ ...layer, content: cleanBadge, color: palette.headlineColor });
      }
      if (layer.id === roles.eyebrow) {
        return validateText({ ...layer, content: cleanEyebrow, color: palette.eyebrowColor });
      }
      if (layer.id === roles.headline) {
        const next = {
          ...layer,
          content: cleanHeadline,
          color: palette.headlineColor,
          letterSpacing: headlineIsCjk ? 0 : -2.0,
        };
        if (headlineRuns) next.runs = headlineRuns;
        else delete next.runs;
        return validateText(next);
      }
      if (layer.id === roles.description) {
        if (!cleanDescription && !hiddenIds.includes(layer.id)) hiddenIds.push(layer.id);
        return validateText({ ...layer, content: cleanDescription || ' ', color: palette.descriptionColor });
      }
      if (layer.id === roles.disclosure) {
        return validateText({ ...layer, content: `Product preview · ${draft.hostname}`, color: palette.descriptionColor });
      }
      if (layer.id === roles.website) {
        return validateText({ ...layer, content: `${draft.hostname} ↗`, color: palette.headlineColor });
      }
      if (layer.id === roles.credit) {
        return validateText({ ...layer, content: 'Visual crafted with DevSnapKit', color: mixHex(palette.descriptionColor, palette.surfaceBg, 0.35) });
      }
      return layer;
    });

    const nextRoles: { [role: string]: string; headline: string; description: string } = {
      ...roles,
      headline: roles.headline,
      description: roles.description,
    };
    const nextOrder = [...(base.compositionDocument?.order ?? [])];
    if (!hasSecondary && highlightsText) {
      const highlightsId = `${prefix}-highlights`;
      layers.push(
        validateText({
          id: highlightsId,
          content: highlightsText,
          centerX: 0.184,
          centerY: 0.72,
          widthRatio: 0.268,
          font: 'manrope',
          fontSize: 16,
          weight: 600,
          italic: false,
          color: palette.eyebrowColor,
          align: 'left',
          lineHeight: 1.45,
        })
      );
      nextRoles.highlights = highlightsId;
      nextOrder.push(highlightsId);
    }

    const objects = (base.compositionDocument?.objects ?? []).map(node => {
      if (node.kind === 'button' && node.id === 'cta') {
        return {
          ...node,
          text: (draft.ctaText || 'Explore product').trim().slice(0, 22),
          fill: palette.ctaFill,
          color: palette.ctaTextColor,
          arrow: true,
        };
      }
      if (node.id === 'brand-mark' && node.kind === 'shape') {
        return { ...node, fill: palette.ctaFill, stroke: palette.accentColor, markVariant: 'orbit' as const };
      }
      return node;
    });

    const decorations = (base.compositionDocument?.decorations ?? []).map(node => {
      if (node.id === 'warm-glow') return { ...node, fill: palette.haloColor };
      if (node.id === 'halo-ring') return { ...node, stroke: palette.ringColor };
      if (node.id === 'top-rule' || node.id === 'bottom-rule') return { ...node, fill: palette.ruleColor };
      if (node.id === 'badge-outline') return { ...node, stroke: palette.ruleColor };
      return node;
    });

    const mainBrowserFrame = draft.brandTheme?.surfaceMode === 'dark' ? 'browser-dark' : 'browser-light';

    populated = {
      ...base,
      imageSrc: nextImageSrc,
      imageName: nextImageName,
      primaryMediaOrigin: nextOrigin,
      secondarySrc: secondaryMedia.secondarySrc,
      secondaryName: secondaryMedia.secondaryName,
      secondaryMediaOrigin: secondaryMedia.secondaryMediaOrigin,
      logoDataUrl: draft.logoDataUrl || null,
      logoOpacity: 1,
      windowTitle: draft.hostname || base.windowTitle,
      bgType: 'solid',
      solidColor: palette.surfaceBg,
      vfxGlow: false,
      vfxNoise: false,
      templateContext: base.templateContext ? { ...base.templateContext, textRoles: nextRoles } : base.templateContext,
      textDocument: { version: 1, layers },
      compositionDocument: base.compositionDocument
        ? {
            ...base.compositionDocument,
            detailVisible: hasSecondary,
            detailFit: 'cover',
            detailAlign: 'top',
            detailRadius: 14,
            detailShadow: '0 16px 36px #0f172a24',
            hiddenIds: [...new Set(hiddenIds)],
            knownTextIds: layers.map(l => l.id),
            order: [...new Set(nextOrder)],
            objects,
            decorations,
            mediaPresentation: {
              ...base.compositionDocument.mediaPresentation,
              main: { frame: mainBrowserFrame, fit: 'cover', align: 'top', title: draft.hostname },
              secondary: {
                frame: 'plain',
                fit: 'cover',
                align: 'top',
                radius: 14,
                shadow: { x: 0, y: 16, blur: 36, color: '#0f172a24', referenceWidth: 1600 },
              },
            },
          }
        : null,
    };
  }

  const preserveAspect =
    options?.preserveAspectRatioId &&
    options.preserveAspectRatioId !== 'auto' &&
    options.preserveAspectRatioId !== 'custom' &&
    options.targetCanvasSize;

  const targetSize = preserveAspect ? options.targetCanvasSize! : populated.customCanvasSize;
  const adapted = adaptCuratedLayoutToCanvas({
    templateContext: populated.templateContext,
    compositionDocument: populated.compositionDocument,
    textDocument: populated.textDocument,
    sourceSize: populated.customCanvasSize,
    targetSize,
  });

  if (!adapted.adapted) {
    return populated;
  }

  return {
    ...populated,
    aspectRatioId: preserveAspect ? options.preserveAspectRatioId! : 'custom',
    compositionDocument: adapted.compositionDocument,
    textDocument: adapted.textDocument,
  };
}
