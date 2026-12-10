import type { EditorSnapshot } from '../../useHistory';
import { buildDesignedSnapshot, restoreDesignedLayout, resetDesignedStyles } from '../../composition/designedCatalog';
import { createIndependentComposition } from '../../composition/document';
import { validateText } from '../../text/document';
import type { GraphicObject, ObjectFrame } from '../../composition/types';
import type { CuratedTemplateBlueprint } from './types';
import { PAPER_LAUNCH_DUO, PAPER_BRAND_MARK } from './definitions/paper-launch-duo';
import { NIGHT_SIGNAL_DUO, NIGHT_BRAND_MARK } from './definitions/night-signal-duo';
import { POCKET_FLOW_DUO, POCKET_BRAND_MARK } from './definitions/pocket-flow-duo';
import { CALM_SPLIT, CALM_BRAND_MARK } from './definitions/calm-split';
import { APP_PAIR, APP_PAIR_BRAND_MARK } from './definitions/app-pair';
import { STUDIO_BRIDGE, STUDIO_BRAND_MARK } from './definitions/studio-bridge';
import { EDITORIAL_STORY, EDITORIAL_STORY_BRAND_MARK } from './definitions/editorial-story';
import { FEATURE_SPOTLIGHT } from './definitions/feature-spotlight';
import { CODE_PREVIEW } from './definitions/code-preview';
import { METRIC_FOCUS } from './definitions/metric-focus';
import { BEFORE_AFTER } from './definitions/before-after';
import { VIOLET_LAUNCH } from './definitions/violet-launch';
import { ELECTRIC_PAIR } from './definitions/electric-pair';
import { PEACH_EDITORIAL } from './definitions/peach-editorial';
import { NEXT_STAGE } from './definitions/next-stage';
import { localizedScenePlaceholder, SCENE_TEMPLATES } from './scenes';
import type { SupportedLocale } from '../../i18n/config';

const templates: { blueprint: CuratedTemplateBlueprint; background: string; brandMark?: GraphicObject }[] = [
  { blueprint: PAPER_LAUNCH_DUO, brandMark: PAPER_BRAND_MARK, background: '#F6F3EC' },
  { blueprint: CALM_SPLIT, brandMark: CALM_BRAND_MARK, background: '#EEF2EE' },
  { blueprint: APP_PAIR, brandMark: APP_PAIR_BRAND_MARK, background: '#EAF2FA' },
  { blueprint: NIGHT_SIGNAL_DUO, brandMark: NIGHT_BRAND_MARK, background: '#101513' },
  { blueprint: POCKET_FLOW_DUO, brandMark: POCKET_BRAND_MARK, background: '#F4E4D6' },
  { blueprint: STUDIO_BRIDGE, brandMark: STUDIO_BRAND_MARK, background: '#FF5B1F' },
  { blueprint: EDITORIAL_STORY, brandMark: EDITORIAL_STORY_BRAND_MARK, background: '#EEE7D9' },
  { blueprint: FEATURE_SPOTLIGHT, background: '#F2EEE4' },
  { blueprint: CODE_PREVIEW, background: '#E7EDAF' },
  { blueprint: METRIC_FOCUS, background: '#F8F7F2' },
  { blueprint: BEFORE_AFTER, background: '#E6E9CD' },
  { blueprint: VIOLET_LAUNCH, background: '#10051F' },
  { blueprint: ELECTRIC_PAIR, background: '#071D54' },
  { blueprint: PEACH_EDITORIAL, background: '#F7D1BC' },
  { blueprint: NEXT_STAGE, background: '#0D120D' },
  ...SCENE_TEMPLATES,
];
const templateFor = (id: string | undefined) => templates.find(template => template.blueprint.id === id);
const blueprintFor = (id: string | undefined) => templateFor(id)?.blueprint;

export function getCuratedTemplateEntry(id: string | undefined) {
  return templateFor(id) ?? null;
}

export function buildCuratedSnapshot(before: EditorSnapshot, id: string, prefix: string, locale?: SupportedLocale): EditorSnapshot {
  if (id === 'editorial-honey') return buildDesignedSnapshot(before, id, prefix);
  const template = templateFor(id);
  if (!template) throw new Error('Unknown or unavailable curated template');
  const paper = template.blueprint;
  const replaceMain = !before.imageSrc || before.primaryMediaOrigin?.kind === 'builtin';
  const hiddenSecondary = paper.singleScreenshot || before.compositionDocument?.detailVisible === false || !!before.compositionDocument?.hiddenIds.includes('secondary');
  const replaceSecondary = !hiddenSecondary && (before.secondarySrc ? before.secondaryMediaOrigin?.kind === 'builtin' : replaceMain);
  const imageSrc = replaceMain ? paper.examples.main.src : before.imageSrc;
  const secondarySrc = replaceSecondary ? paper.examples.secondary.src : before.secondarySrc;
  const layers = paper.text.map(({ role, layer }) => {
    const content = localizedScenePlaceholder(id, role, locale);
    return validateText({ ...structuredClone(layer), id: `${prefix}-${role}`, ...(content ? { content } : {}) });
  });
  const roles = Object.fromEntries(paper.text.map(({ role }) => [role, `${prefix}-${role}`]));
  const behind = new Set((paper.textBehindMedia ?? []).map(role => roles[role]));
  return { ...before,
    textDocument: { version: 1, layers },
    templateContext: { id: paper.id, version: paper.version, mediaRegion: { x: 0, y: 0, width: 1, height: 1 }, textRoles: { headline: roles.headline, description: roles.description, ...roles } },
    compositionDocument: { ...createIndependentComposition(), templateId: paper.id, mediaLayout: 'independent', adaptiveMediaLayout: paper.singlePlacement ? 'auto' : 'manual',
      placements: structuredClone(paper.placements), ...(paper.singlePlacement ? { singlePlacement: structuredClone(paper.singlePlacement) } : {}), mediaPresentation: structuredClone(paper.mediaPresentation),
      detailVisible: !!imageSrc && !!secondarySrc && !hiddenSecondary, detailRadius: 12, detailBorder: 'none', detailShadow: '0 18px 36px #25281826',
      objects: structuredClone([...(paper.cta ? [paper.cta] : []), ...(template.brandMark ? [template.brandMark] : [])]), decorations: structuredClone(paper.decorations),
      ...(paper.allowBleed !== undefined ? { allowBleed: paper.allowBleed } : {}),
      order: [...layers.filter(layer => behind.has(layer.id)).map(layer => layer.id), 'main', 'secondary', ...(template.brandMark ? ['brand-mark'] : []), ...(paper.cta ? ['cta'] : []), ...layers.filter(layer => !behind.has(layer.id)).map(layer => layer.id)], knownTextIds: layers.map(layer => layer.id),
    },
    imageSrc, imageName: replaceMain ? paper.examples.main.name : before.imageName,
    primaryMediaOrigin: replaceMain ? { kind: 'builtin', sampleId: paper.examples.main.sampleId } : before.primaryMediaOrigin ?? { kind: 'unknown' },
    secondarySrc, secondaryName: replaceSecondary ? paper.examples.secondary.name : before.secondaryName,
    secondaryMediaOrigin: replaceSecondary ? { kind: 'builtin', sampleId: paper.examples.secondary.sampleId } : before.secondaryMediaOrigin ?? { kind: 'unknown' },
    aspectRatioId: 'custom', customCanvasSize: { ...paper.canvas }, bgType: 'solid', solidColor: template.background,
    windowTheme: 'browser', padding: 0, roundedCorners: 12, shadowLevel: 'soft', shadowOpacity: 35, hideMockup: false,
    layoutMode: 'single', duoLayout: 'side', layoutPreset: 'flat', cornerStyle: 'default',
    mockupZoom: 100, mockupOffsetX: 0, mockupOffsetY: 0, imageZoom: 100, imageOffsetX: 0, imageOffsetY: 0,
    vfxGlow: false, vfxNoise: false, bgImageSrc: null,
  };
}

export function restoreCuratedLayout(before: EditorSnapshot): EditorSnapshot {
  if (before.compositionDocument?.templateId === 'editorial-honey') return restoreDesignedLayout(before);
  const doc = before.compositionDocument;
  const paper = blueprintFor(doc?.templateId);
  if (!doc || !paper) return before;
  const defaults = buildCuratedSnapshot(before, paper.id, 'geometry');
  const target = defaults.compositionDocument!;
  const geometry = <T extends { id: string; frame: ObjectFrame }>(node: T): T => {
    const match = [...target.objects, ...target.decorations].find(item => item.id === node.id);
    return match ? { ...node, frame: { ...match.frame } } : node;
  };
  const roles: Record<string, string> = before.templateContext?.textRoles ?? {};
  const authoredOrder = paper.allowBleed !== undefined || paper.textBehindMedia !== undefined;
  const liveIds = new Set(['main', 'secondary', ...doc.objects.map(node => node.id), ...before.textDocument.layers.map(layer => layer.id)]);
  const restoredOrder = target.order.map(id => {
    const role = Object.keys(defaults.templateContext?.textRoles ?? {}).find(role => defaults.templateContext?.textRoles?.[role] === id);
    return role ? roles[role] : id;
  }).filter((id): id is string => !!id && liveIds.has(id));
  const extraOrder = [...doc.order, ...before.textDocument.layers.map(layer => layer.id), ...doc.objects.map(node => node.id)].filter(id => liveIds.has(id) && !restoredOrder.includes(id));
  return { ...before, aspectRatioId: 'custom', customCanvasSize: { ...paper.canvas }, layoutPreset: 'flat', mockupZoom: 100, mockupOffsetX: 0, mockupOffsetY: 0,
    compositionDocument: { ...doc, mediaLayout: 'independent', adaptiveMediaLayout: paper.singlePlacement ? 'auto' : 'manual', placements: structuredClone(paper.placements), ...(paper.singlePlacement ? { singlePlacement: structuredClone(paper.singlePlacement) } : {}), ...(authoredOrder ? { order: [...new Set([...restoredOrder, ...extraOrder])], allowBleed: paper.allowBleed ?? false } : {}), objects: doc.objects.map(geometry), decorations: doc.decorations.map(geometry) },
    textDocument: { ...before.textDocument, layers: before.textDocument.layers.map(layer => {
      const role = Object.keys(roles).find(role => roles[role] === layer.id), match = paper.text.find(text => text.role === role)?.layer;
      return match ? validateText({ ...layer, centerX: match.centerX, centerY: match.centerY, widthRatio: match.widthRatio }) : layer;
    }) },
  };
}

export function resetCuratedStyles(before: EditorSnapshot): EditorSnapshot {
  if (before.compositionDocument?.templateId === 'editorial-honey') return resetDesignedStyles(before);
  const doc = before.compositionDocument;
  const paper = blueprintFor(doc?.templateId);
  if (!doc || !paper) return before;
  const defaults = buildCuratedSnapshot(before, paper.id, 'style'), target = defaults.compositionDocument!;
  return { ...before, bgType: defaults.bgType, solidColor: defaults.solidColor, windowTheme: defaults.windowTheme, roundedCorners: defaults.roundedCorners,
    shadowLevel: defaults.shadowLevel, shadowOpacity: defaults.shadowOpacity, cornerStyle: defaults.cornerStyle, vfxGlow: false, vfxNoise: false, bgImageSrc: null,
    compositionDocument: { ...doc, mediaPresentation: structuredClone(target.mediaPresentation), detailFit: target.detailFit, detailAlign: target.detailAlign, detailRadius: target.detailRadius, detailBorder: target.detailBorder, detailShadow: target.detailShadow,
      objects: doc.objects.map(node => { const style = target.objects.find(item => item.id === node.id && item.kind === node.kind); return style ? { ...style, frame: node.frame, hidden: node.hidden, ...(node.kind === 'button' ? { text: node.text } : {}) } : node; }),
      decorations: doc.decorations.map(node => { const style = target.decorations.find(item => item.id === node.id); return style ? { ...style, frame: node.frame, hidden: node.hidden } : node; }),
    },
  };
}
