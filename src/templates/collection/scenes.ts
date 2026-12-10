import type { CuratedTemplateBlueprint, CuratedTemplateId } from './types';
import type { TextCanvasSize } from '../../text/types';
import { addText, emptyTextDocument, updateText, validateText } from '../../text/document';
import { frameFromRect } from './geometry';
import type { EditorSnapshot } from '../../useHistory';
import type { SupportedLocale } from '../../i18n/config';

type SceneId = 'producthunt' | 'og' | 'appstore';
type Rect = { x: number; y: number; width: number; height: number };

function scene(sceneId: SceneId, name: string, canvas: TextCanvasSize, screenshot: Rect, background: string, headline: string, subtitle = 'One place to make it happen.') {
  const phone = sceneId === 'appstore';
  // Work at a readable reference size, then project the same phase-1 placement
  // into native pixels. Supply the title as occupied space for the subtitle.
  const scale = phone ? canvas.width / 600 : 1;
  const size = { width: canvas.width / scale, height: canvas.height / scale };
  const media = [{ left: screenshot.x / scale, top: screenshot.y / scale, width: screenshot.width / scale, height: screenshot.height / scale }];
  let text = addText(emptyTextDocument(), size, '#111827', 'headline', undefined, media);
  text = updateText(text, 'headline', { content: headline });
  text = addText(text, size, '#111827', 'description', undefined, media);
  text = updateText(text, 'description', { content: subtitle, fontSize: 24, weight: 400 });
  const example = phone
    ? { sampleId: 'shelf-library', src: '/designed/examples/collection/shelf-library.svg', name: 'shelf-library.svg' }
    : { sampleId: 'folio-workspace', src: '/designed/examples/collection/folio-workspace.svg', name: 'folio-workspace.svg' };
  const frame = frameFromRect(canvas, screenshot);
  const blueprint: CuratedTemplateBlueprint = {
    id: `scene-${sceneId}`, version: 1, name, tier: 'free', canvas, singleScreenshot: true,
    examples: { main: example, secondary: example },
    placements: { main: frame, secondary: { ...frame } },
    mediaPresentation: {
      main: { frame: phone ? 'phone-light' : 'browser-light', fit: 'contain', align: 'center' },
      secondary: { frame: 'plain', fit: 'contain', align: 'center' },
    },
    text: text.layers.map(({ id, ...layer }) => ({ role: id === 'headline' ? 'headline' : 'description', layer: { ...layer, fontSize: layer.fontSize * scale } })),
    decorations: [],
  };
  return { scene: sceneId, blueprint, background };
}

/** Scenes are ordinary free curated blueprints, rendered and edited by the same documents. */
export const SCENE_TEMPLATES = [
  scene('producthunt', 'Product Hunt gallery image', { width: 1270, height: 760 }, { x: 650, y: 70, width: 550, height: 620 }, '#FFF1EB', 'Your headline here', 'Your subheading here'),
  // Landscape browser (560×350 content after the 26px chrome, 16:10) so a wide screenshot fills the frame instead of floating in a square window.
  scene('og', 'OG / Twitter share image', { width: 1200, height: 630 }, { x: 604, y: 70, width: 560, height: 376 }, '#EEF2FF', 'Your headline here', 'Your subheading here'),
  // The App Store guide demonstrates this exact size in both caption and instructions.
  scene('appstore', 'App Store iPhone screenshot', { width: 1290, height: 2796 }, { x: 160, y: 820, width: 970, height: 1810 }, '#EAF2FA', 'Your day, simplified.'),
];

export const getSceneTemplate = (id: string) => SCENE_TEMPLATES.find(item => item.blueprint.id === id);

const scenePlaceholders: Partial<Record<SupportedLocale, Record<'headline' | 'description', string>>> = {
  es: { headline: 'Tu titular aquí', description: 'Tu subtítulo aquí' },
  fr: { headline: 'Votre titre ici', description: 'Votre sous-titre ici' },
  de: { headline: 'Deine Überschrift hier', description: 'Dein Untertitel hier' },
};

export function localizedScenePlaceholder(id: string, role: string, locale?: SupportedLocale): string | undefined {
  if (!locale || (id !== 'scene-og' && id !== 'scene-producthunt')) return undefined;
  if (role === 'headline' || role === 'description') return scenePlaceholders[locale]?.[role];
}

/** App Store submissions need native pixels; other scenes retain the free 2x default. */
export function sceneExportDefaults(id?: string): { scale: number; exactSizeLabel?: string } {
  return id === 'scene-appstore'
    ? { scale: 1, exactSizeLabel: 'Exact size App Store requires (1290×2796)' }
    : { scale: 2 };
}

/** Read without consuming or rewriting marketing/attribution parameters. */
export function sceneTemplateId(params: { get(name: string): string | null }): CuratedTemplateId | undefined {
  return SCENE_TEMPLATES.find(item => item.scene === params.get('scene'))?.blueprint.id;
}

/**
 * The Product Hunt image maker promises two screenshots at gallery size.
 * `mode=duo` alone stays a single scene (the gallery-size guide and scene tests rely on that).
 * The maker adds `slots=2`. The previous maker URL also sent `aspect=og`, which reflowed the scene into 1200×630.
 */
export function isProductHuntGalleryEntry(params: { get(name: string): string | null }): boolean {
  if (params.get('scene') !== 'producthunt' || params.get('mode') !== 'duo') return false;
  return params.get('slots') === '2' || params.get('aspect') === 'og';
}

const GALLERY_CANVAS = { width: 1270, height: 760 };
const GALLERY_MAIN = { x: 48, y: 300, width: 560, height: 376 };
const GALLERY_SECONDARY = { x: 662, y: 300, width: 560, height: 376 };

/** Two landscape slots on the 1270×760 gallery canvas, with placeholder copy in the top margin. */
export function openProductHuntGallerySlots(snapshot: EditorSnapshot, locale?: SupportedLocale): EditorSnapshot {
  if (snapshot.templateContext?.id !== 'scene-producthunt' || !snapshot.compositionDocument || !snapshot.textDocument) return snapshot;
  const media = [GALLERY_MAIN, GALLERY_SECONDARY].map(rect => ({ left: rect.x, top: rect.y, width: rect.width, height: rect.height }));
  let placed = addText(emptyTextDocument(), GALLERY_CANVAS, '#111827', 'headline', undefined, media);
  placed = updateText(placed, 'headline', { content: localizedScenePlaceholder('scene-producthunt', 'headline', locale) ?? 'Your headline here' });
  placed = addText(placed, GALLERY_CANVAS, '#111827', 'description', undefined, media);
  placed = updateText(placed, 'description', { content: localizedScenePlaceholder('scene-producthunt', 'description', locale) ?? 'Your subheading here', fontSize: 24, weight: 400 });
  const roles = snapshot.templateContext.textRoles ?? {};
  const byRole: Record<string, (typeof placed.layers)[number] | undefined> = { headline: placed.layers[0], description: placed.layers[1] };
  const presentation = { frame: 'browser-light' as const, fit: 'contain' as const, align: 'center' as const };
  return {
    ...snapshot,
    aspectRatioId: 'product-hunt',
    customCanvasSize: { ...GALLERY_CANVAS },
    layoutMode: 'duo',
    secondarySrc: null,
    secondaryName: '',
    secondaryMediaOrigin: { kind: 'unknown' },
    textDocument: {
      ...snapshot.textDocument,
      layers: snapshot.textDocument.layers.map(layer => {
        const role = Object.keys(roles).find(key => roles[key] === layer.id);
        const source = role ? byRole[role] : undefined;
        if (!role || !source) return layer;
        const content = localizedScenePlaceholder('scene-producthunt', role, locale) ?? layer.content;
        return validateText({ ...layer, content, centerX: source.centerX, centerY: source.centerY, widthRatio: source.widthRatio, align: source.align });
      }),
    },
    compositionDocument: {
      ...snapshot.compositionDocument,
      detailVisible: true,
      hiddenIds: snapshot.compositionDocument.hiddenIds.filter(id => id !== 'secondary'),
      placements: {
        main: frameFromRect(GALLERY_CANVAS, GALLERY_MAIN),
        secondary: frameFromRect(GALLERY_CANVAS, GALLERY_SECONDARY),
      },
      mediaPresentation: { main: presentation, secondary: presentation },
    },
  };
}
