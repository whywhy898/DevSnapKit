import type { AdaptiveTextBaseline, CompositionDocument, GraphicObject, ObjectFrame, ShapeObject } from '../../composition/types';
import type { CanvasTextDocument, CanvasTextLayer } from '../../text/types';
import type { TemplateContext } from '../types';
import { validateText } from '../../text/document';
import { createHoneyComposition } from '../../composition/designedCatalog';
import { getCuratedTemplateEntry } from './apply';

export interface TargetCanvasSize {
  width: number;
  height: number;
}

export interface AdaptiveCuratedInput {
  templateContext?: TemplateContext | null;
  compositionDocument?: CompositionDocument | null;
  textDocument: CanvasTextDocument;
  sourceSize?: TargetCanvasSize;
  targetSize: TargetCanvasSize;
}

export interface AdaptiveCuratedResult {
  compositionDocument: CompositionDocument | null;
  textDocument: CanvasTextDocument;
  adapted: boolean;
}

interface CanonicalTemplateLayout {
  canvas: TargetCanvasSize;
  placements: CompositionDocument['placements'];
  singlePlacement?: ObjectFrame;
  cta?: Extract<GraphicObject, { kind: 'button' }>;
  brandMark?: GraphicObject;
  decorations: ShapeObject[];
  textByRole: Map<string, Omit<CanvasTextLayer, 'id'>>;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function buildEditorialHoneyLayout(): CanonicalTemplateLayout {
  const honey = createHoneyComposition();
  const layer = (
    content: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fontSize: number,
    extra: Partial<Omit<CanvasTextLayer, 'id'>> = {}
  ): Omit<CanvasTextLayer, 'id'> => ({
    content,
    centerX: (x + width / 2) / 1600,
    centerY: (y + height / 2) / 1200,
    widthRatio: width / 1600,
    font: 'manrope',
    fontSize,
    weight: 400,
    italic: false,
    color: '#242313',
    align: 'left',
    lineHeight: 1.25,
    ...extra,
  });

  const textByRole = new Map<string, Omit<CanvasTextLayer, 'id'>>([
    ['brand', layer('Bloomboard', 130, 63, 600, 40, 31, { weight: 800, letterSpacing: -1.5 })],
    ['badge', layer('Build something good', 1270, 82, 240, 18, 14, { weight: 600, letterSpacing: 1.6, textTransform: 'uppercase', align: 'center' })],
    ['eyebrow', layer('Your next chapter in discovery', 80, 232, 470, 16, 13, { weight: 800, letterSpacing: 2.6, textTransform: 'uppercase', color: '#8d711e' })],
    ['headline', layer('Make room\nfor your\nnext idea.', 80, 282, 470, 236.52, 73, { weight: 800, lineHeight: 1.08, letterSpacing: -4.3 })],
    ['description', layer('Projects. People. Possibilities.\nA calmer way to move forward.', 80, 555, 450, 73.6, 23, { lineHeight: 1.6, color: '#746f56' })],
    ['detail-label', layer('How it works', 100, 820, 200, 13, 10, { weight: 600, color: '#8c7c45', letterSpacing: 1, textTransform: 'uppercase' })],
    ['detail-status', layer('Illustrative workflow', 310, 820, 200, 13, 10, { weight: 600, color: '#8c7c45', letterSpacing: 1, textTransform: 'uppercase', align: 'right' })],
    ['detail-heading', layer('Small steps. Thoughtful progress.', 100, 846, 410, 22, 17, { weight: 800, letterSpacing: -0.3 })],
    ['disclosure', layer('Product preview · All names and numbers are illustrative', 600, 1060, 910, 20, 13, { color: '#756743', align: 'center' })],
    ['website', layer('bloomboard.example ↗', 80, 1130, 700, 32, 24, { weight: 800, letterSpacing: -0.6 })],
    ['credit', layer('Visual crafted with DevSnapKit', 1000, 1134, 520, 22, 16, { color: '#9d9379', align: 'right' })],
  ]);

  const cta = honey.objects.find((o): o is Extract<GraphicObject, { kind: 'button' }> => o.kind === 'button');
  const brandMark = honey.objects.find(o => o.id === 'brand-mark');
  return {
    canvas: { width: 1600, height: 1200 },
    placements: honey.placements,
    cta,
    brandMark,
    decorations: honey.decorations,
    textByRole,
  };
}

let cachedEditorialHoney: CanonicalTemplateLayout | null = null;

function resolveCanonicalLayout(templateId: string | undefined): CanonicalTemplateLayout | null {
  if (!templateId) return null;
  if (templateId === 'editorial-honey') {
    cachedEditorialHoney ??= buildEditorialHoneyLayout();
    return cachedEditorialHoney;
  }
  const entry = getCuratedTemplateEntry(templateId);
  if (!entry) return null;
  const bp = entry.blueprint;
  return {
    canvas: bp.canvas,
    placements: bp.placements,
    singlePlacement: bp.singlePlacement,
    cta: bp.cta,
    brandMark: entry.brandMark,
    decorations: bp.decorations,
    textByRole: new Map<string, Omit<CanvasTextLayer, 'id'>>(
      bp.text.map(item => [String(item.role), item.layer])
    ),
  };
}

function scaleLetterSpacing(letterSpacing: number | undefined, scale: number): number | undefined {
  if (letterSpacing === undefined || !Number.isFinite(letterSpacing)) return undefined;
  return clamp(Math.round(letterSpacing * scale * 100) / 100, -40, 40);
}

function clampFrameInside(frame: ObjectFrame, allowBleed = false): ObjectFrame {
  const widthRatio = clamp(frame.widthRatio, 0.01, allowBleed ? 3 : 1);
  const heightRatio = clamp(frame.heightRatio, 0.001, allowBleed ? 3 : 1);
  if (allowBleed) {
    return { ...frame, widthRatio, heightRatio };
  }
  const halfW = widthRatio / 2;
  const halfH = heightRatio / 2;
  return {
    ...frame,
    widthRatio,
    heightRatio,
    centerX: clamp(frame.centerX, halfW, 1 - halfW),
    centerY: clamp(frame.centerY, halfH, 1 - halfH),
  };
}

function estimateLineCount(content: string, widthPx: number, fontSize: number, letterSpacing = 0): number {
  const lines = content.split('\n');
  const effectiveCharWidth = Math.max(4.5, fontSize * 0.6 + Math.max(0, letterSpacing));
  const charsPerLine = Math.max(3, Math.floor(Math.max(1, widthPx - 4) / effectiveCharWidth));
  let total = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      total += 1;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLen = 0;
    let wrapped = 1;
    for (const word of words) {
      const wLen = Array.from(word).length;
      if (currentLen === 0) {
        if (wLen > charsPerLine) {
          wrapped += Math.ceil(wLen / charsPerLine) - 1;
          currentLen = wLen % charsPerLine || charsPerLine;
        } else {
          currentLen = wLen;
        }
      } else if (currentLen + 1 + wLen <= charsPerLine) {
        currentLen += 1 + wLen;
      } else {
        wrapped += 1;
        if (wLen > charsPerLine) {
          wrapped += Math.ceil(wLen / charsPerLine) - 1;
          currentLen = wLen % charsPerLine || charsPerLine;
        } else {
          currentLen = wLen;
        }
      }
    }
    total += wrapped;
  }
  return Math.max(1, total);
}

function fitFontToBox(
  content: string,
  desiredFontSize: number,
  widthPx: number,
  maxHeightPx: number,
  lineHeight = 1.15,
  minFont = 8,
  letterSpacing = 0
): number {
  let size = clamp(Math.round(desiredFontSize), minFont, 220);
  while (size > minFont) {
    const lines = estimateLineCount(content, widthPx, size, letterSpacing);
    const estHeight = lines * size * lineHeight * 1.18;
    const longestWordChars = Math.max(1, ...content.split(/\s+/).map(w => Array.from(w).length));
    const estWordWidth = longestWordChars * (size * 0.62 + Math.max(0, letterSpacing));
    if (estHeight <= maxHeightPx && estWordWidth <= widthPx - 2) break;
    size = Math.max(minFont, Math.min(size - 1, Math.floor(size * 0.9)));
  }
  return size;
}

function safeTextLayer(
  base: CanvasTextLayer,
  patch: Partial<CanvasTextLayer>,
  target: TargetCanvasSize
): CanvasTextLayer {
  const isCompact = Math.min(target.width, target.height) < 420;
  const minFont = isCompact ? 8 : 10;
  const minWidthRatio = Math.min(0.94, Math.max(0.08, 66 / Math.max(1, target.width)));
  let widthRatio = clamp(patch.widthRatio ?? base.widthRatio, minWidthRatio, 0.94);
  const lineHeight = patch.lineHeight ?? base.lineHeight ?? 1.2;
  let letterSpacing = 'letterSpacing' in patch ? patch.letterSpacing : base.letterSpacing;
  if (isCompact && letterSpacing !== undefined && letterSpacing > 0.5) {
    letterSpacing = Math.round(Math.min(letterSpacing, 0.5) * 100) / 100;
  }
  let fontSize = clamp(Math.round(patch.fontSize ?? base.fontSize), minFont, 240);

  if (base.content.trim()) {
    const maxAllowedHeight = Math.max(18, target.height * (isCompact ? 0.34 : 0.65));
    const checkFits = (wRatio: number, fs: number) => {
      const wPx = wRatio * target.width;
      const lines = estimateLineCount(base.content, wPx, fs, letterSpacing ?? 0);
      const hPx = lines * fs * lineHeight * 1.22;
      const longestWord = Math.max(1, ...base.content.split(/\s+/).map(w => Array.from(w).length));
      const wordPx = longestWord * (fs * 0.64 + Math.max(0, letterSpacing ?? 0));
      return { hPx, ok: hPx <= maxAllowedHeight && wordPx <= wPx - 2 };
    };
    let check = checkFits(widthRatio, fontSize);
    if (!check.ok && isCompact && widthRatio < 0.9) {
      widthRatio = clamp(Math.max(widthRatio, 0.9), minWidthRatio, 0.94);
      check = checkFits(widthRatio, fontSize);
    }
    while (!check.ok && fontSize > minFont) {
      fontSize = Math.max(minFont, fontSize - 1);
      check = checkFits(widthRatio, fontSize);
    }
    const halfW = widthRatio / 2;
    const marginX = isCompact ? 0.025 : 0.02;
    const centerX = clamp(patch.centerX ?? base.centerX, halfW + marginX, 1 - halfW - marginX);
    const halfHRatio = clamp((check.hPx / 2) / Math.max(1, target.height) + 0.02, 0.035, 0.46);
    const centerY = clamp(patch.centerY ?? base.centerY, halfHRatio, 1 - halfHRatio);
    const next: CanvasTextLayer = {
      ...base,
      ...patch,
      centerX,
      centerY,
      widthRatio,
      fontSize,
    };
    if (letterSpacing === undefined) delete next.letterSpacing;
    else next.letterSpacing = letterSpacing;
    return validateText(next);
  }

  const halfW = widthRatio / 2;
  const centerX = clamp(patch.centerX ?? base.centerX, halfW + 0.02, 1 - halfW - 0.02);
  const centerY = clamp(patch.centerY ?? base.centerY, 0.035, 0.965);
  const next: CanvasTextLayer = {
    ...base,
    ...patch,
    centerX,
    centerY,
    widthRatio,
    fontSize,
  };
  if (letterSpacing === undefined) delete next.letterSpacing;
  else next.letterSpacing = letterSpacing;
  return validateText(next);
}

/**
 * Reflows a user-added custom text layer strictly from its immutable authored baseline,
 * guaranteeing that round-tripping through any intermediate canvas size (including 200x200)
 * restores the exact original fontSize and text box on the authored canvas.
 */
function adaptCustomTextFromBaseline(
  layer: CanvasTextLayer,
  baseline: AdaptiveTextBaseline,
  target: TargetCanvasSize
): CanvasTextLayer {
  if (baseline.canvas.width === target.width && baseline.canvas.height === target.height) {
    const restored: CanvasTextLayer = {
      ...layer,
      centerX: baseline.centerX,
      centerY: baseline.centerY,
      widthRatio: baseline.widthRatio,
      fontSize: baseline.fontSize,
      ...(baseline.lineHeight !== undefined ? { lineHeight: baseline.lineHeight } : {}),
    };
    if (baseline.letterSpacing === undefined) delete restored.letterSpacing;
    else restored.letterSpacing = baseline.letterSpacing;
    return validateText(restored);
  }

  const scale = Math.min(target.width / baseline.canvas.width, target.height / baseline.canvas.height);
  const minFont = Math.min(target.width, target.height) < 420 ? 8 : 10;
  const targetWidthRatio = clamp(baseline.widthRatio, Math.min(0.92, 66 / Math.max(1, target.width)), 0.92);
  const lineHeight = baseline.lineHeight ?? 1.2;
  const scaledSize = fitFontToBox(
    layer.content,
    baseline.fontSize * Math.min(1, scale),
    targetWidthRatio * target.width,
    target.height * 0.3,
    lineHeight,
    minFont,
    scaleLetterSpacing(baseline.letterSpacing, Math.min(1, scale)) ?? 0
  );
  const fontRatio = baseline.fontSize > 0 ? scaledSize / baseline.fontSize : Math.min(1, scale);
  return safeTextLayer(
    layer,
    {
      centerX: baseline.centerX,
      centerY: baseline.centerY,
      widthRatio: targetWidthRatio,
      fontSize: scaledSize,
      lineHeight,
      letterSpacing: scaleLetterSpacing(baseline.letterSpacing, fontRatio),
    },
    target
  );
}

function adaptButtonObject(
  button: Extract<GraphicObject, { kind: 'button' }>,
  bpButton: Extract<GraphicObject, { kind: 'button' }> | undefined,
  frame: ObjectFrame,
  fontScale: number,
  target: TargetCanvasSize
): Extract<GraphicObject, { kind: 'button' }> {
  const isCompact = Math.min(target.width, target.height) < 420;
  const minBtnH = isCompact ? 20 : 28;
  const minBtnW = isCompact ? 56 : 72;
  const expandedFrame: ObjectFrame = {
    ...frame,
    widthRatio: clamp(Math.max(frame.widthRatio, minBtnW / Math.max(1, target.width)), 0.05, 0.9),
    heightRatio: clamp(Math.max(frame.heightRatio, minBtnH / Math.max(1, target.height)), 0.02, 0.4),
  };
  const safeFrame = clampFrameInside(expandedFrame, false);
  const boxW = Math.max(minBtnW, safeFrame.widthRatio * target.width);
  const boxH = Math.max(minBtnH, safeFrame.heightRatio * target.height);
  const baseFont = bpButton?.fontSize ?? button.fontSize;
  const basePad = bpButton?.padding ?? button.padding;
  const baseRadius = bpButton?.radius ?? button.radius;
  const minFont = isCompact ? 8 : 10;
  let padding = clamp(Math.round(basePad * fontScale), isCompact ? 2 : 4, Math.max(2, Math.floor(boxH * 0.2)));
  const maxFontByHeight = Math.max(minFont, Math.floor((boxH - padding * 2 - 4) / 1.38));
  const charCount = Math.max(1, button.text.trim().length);
  const maxFontByWidth = Math.max(minFont, Math.floor((boxW - padding * 2 - 8) / (charCount * 0.66)));
  const fontSize = clamp(Math.round(baseFont * fontScale), minFont, Math.min(maxFontByHeight, maxFontByWidth));
  if (fontSize * 1.38 + padding * 2 > boxH - 2) {
    padding = Math.max(1, Math.floor((boxH - fontSize * 1.38 - 2) / 2));
  }
  const radius = clamp(Math.round(baseRadius * fontScale), 3, 999);
  return {
    ...button,
    frame: safeFrame,
    fontSize,
    padding,
    radius,
    referenceSize: { width: Math.round(boxW), height: Math.round(boxH) },
  };
}

function adaptDecorationsForReflow(
  decorations: readonly ShapeObject[],
  bpDecorations: readonly ShapeObject[],
  mode: 'portrait' | 'square' | 'landscape'
): ShapeObject[] {
  return decorations.map(node => {
    // Always classify decoration geometry from the canonical blueprint definition (by ID),
    // never from previously mutated reflow frames, so layout is 100% path-independent.
    const bpNode = bpDecorations.find(item => item.id === node.id);
    const f = bpNode ? bpNode.frame : node.frame;
    const isLeftSidePanel =
      node.shape === 'rect' &&
      f.heightRatio >= 0.85 &&
      f.widthRatio <= 0.6 &&
      f.centerX - f.widthRatio / 2 <= 0.05;
    const isRightSidePanel =
      node.shape === 'rect' &&
      f.heightRatio >= 0.85 &&
      f.widthRatio <= 0.6 &&
      f.centerX + f.widthRatio / 2 >= 0.95;
    const isHorizontalRule =
      (node.shape === 'line' || (node.shape === 'rect' && f.heightRatio <= 0.01)) && f.widthRatio >= 0.5;

    if (mode === 'portrait' || mode === 'square') {
      if (isLeftSidePanel) {
        return {
          ...node,
          frame: { centerX: 0.5, centerY: 0.21, widthRatio: 1, heightRatio: 0.42, rotation: 0 },
        };
      }
      if (isRightSidePanel) {
        return {
          ...node,
          frame: { centerX: 0.5, centerY: 0.72, widthRatio: 1, heightRatio: 0.56, rotation: 0 },
        };
      }
      if (isHorizontalRule) {
        const isTopRule = f.centerY < 0.35;
        return {
          ...node,
          frame: {
            centerX: 0.5,
            centerY: isTopRule ? 0.095 : 0.915,
            widthRatio: 0.86,
            heightRatio: f.heightRatio,
            rotation: 0,
          },
        };
      }
      if (node.shape === 'rect' && f.widthRatio >= 0.4 && f.heightRatio >= 0.35) {
        return {
          ...node,
          frame: { centerX: 0.54, centerY: 0.68, widthRatio: 0.92, heightRatio: 0.52, rotation: 0 },
        };
      }
      return { ...node, frame: structuredClone(f) };
    }

    // Landscape reflow from a portrait or square blueprint
    if (isLeftSidePanel) {
      return {
        ...node,
        frame: { centerX: 0.25, centerY: 0.5, widthRatio: 0.5, heightRatio: 1, rotation: 0 },
      };
    }
    if (isRightSidePanel) {
      return {
        ...node,
        frame: { centerX: 0.75, centerY: 0.5, widthRatio: 0.5, heightRatio: 1, rotation: 0 },
      };
    }
    if (node.shape === 'rect' && f.widthRatio >= 0.4 && f.heightRatio >= 0.35) {
      return {
        ...node,
        frame: { centerX: 0.75, centerY: 0.52, widthRatio: 0.52, heightRatio: 0.96, rotation: 0 },
      };
    }
    if (isHorizontalRule) {
      return {
        ...node,
        frame: { centerX: 0.24, centerY: 0.145, widthRatio: 0.38, heightRatio: f.heightRatio, rotation: 0 },
      };
    }
    return { ...node, frame: structuredClone(f) };
  });
}

function buildRoleMap(templateContext?: TemplateContext | null): Map<string, string> {
  const byId = new Map<string, string>();
  const roles = templateContext?.textRoles;
  if (!roles) return byId;
  for (const [role, id] of Object.entries(roles)) {
    if (typeof id === 'string' && id) byId.set(id, role);
  }
  return byId;
}

/**
 * Pure, path-independent template reflow engine covering all 19 curated catalog templates
 * and user-added custom text layers across any target canvas aspect ratio.
 */
export function adaptCuratedLayoutToCanvas(input: AdaptiveCuratedInput): AdaptiveCuratedResult {
  const { templateContext, compositionDocument: doc, textDocument, sourceSize, targetSize } = input;
  const templateId = doc?.templateId || templateContext?.id;
  const canonical = resolveCanonicalLayout(templateId);
  if (!canonical || !doc || targetSize.width <= 0 || targetSize.height <= 0) {
    return { compositionDocument: doc ?? null, textDocument, adapted: false };
  }

  const sw = canonical.canvas.width;
  const sh = canonical.canvas.height;
  const tw = targetSize.width;
  const th = targetSize.height;
  const srcRatio = sw / sh;
  const dstRatio = tw / th;
  const ratioDelta = dstRatio / srcRatio;

  const roleById = buildRoleMap(templateContext);
  const bpTextByRole = canonical.textByRole;
  const hasSecondary = doc.detailVisible && !doc.hiddenIds.includes('secondary');

  // Capture / preserve immutable baselines for user-added (non-blueprint) text layers
  const existingBaselines = doc.adaptiveTextBaselines ?? {};
  const nextBaselines: Record<string, AdaptiveTextBaseline> = {};
  const activeLayerIds = new Set(textDocument.layers.map(l => l.id));
  for (const [id, baseline] of Object.entries(existingBaselines)) {
    if (activeLayerIds.has(id)) nextBaselines[id] = baseline;
  }
  const customSourceCanvas = sourceSize && sourceSize.width > 0 && sourceSize.height > 0 ? sourceSize : canonical.canvas;
  for (const layer of textDocument.layers) {
    const role = roleById.get(layer.id);
    const bpLayer = role ? bpTextByRole.get(role) : undefined;
    if (!bpLayer && !nextBaselines[layer.id]) {
      nextBaselines[layer.id] = {
        canvas: { width: customSourceCanvas.width, height: customSourceCanvas.height },
        centerX: layer.centerX,
        centerY: layer.centerY,
        widthRatio: layer.widthRatio,
        fontSize: layer.fontSize,
        ...(layer.lineHeight !== undefined ? { lineHeight: layer.lineHeight } : {}),
        ...(layer.letterSpacing !== undefined ? { letterSpacing: layer.letterSpacing } : {}),
      };
    }
  }
  const baselinesPatch = Object.keys(nextBaselines).length > 0 ? { adaptiveTextBaselines: nextBaselines } : { adaptiveTextBaselines: undefined };

  // Strip any stale singlePlacement before writing canonical result
  const { singlePlacement: _dropSingle, adaptiveTextBaselines: _dropBaselines, ...docBase } = doc;

  // 1. Same orientation / moderate aspect shift: pure proportional scaling from canonical blueprint
  if (ratioDelta >= 0.72 && ratioDelta <= 1.38) {
    const scale = Math.min(tw / sw, th / sh);
    const minFont = Math.min(tw, th) < 420 ? 8 : 10;
    const layers = textDocument.layers.map(layer => {
      const role = roleById.get(layer.id);
      const bpLayer = role ? bpTextByRole.get(role) : undefined;
      if (!bpLayer) {
        return adaptCustomTextFromBaseline(layer, nextBaselines[layer.id], targetSize);
      }
      const bpLineHeight = bpLayer.lineHeight ?? 1.2;
      const targetWidthPx = bpLayer.widthRatio * tw;
      const estimatedOrigHeight =
        estimateLineCount(bpLayer.content, bpLayer.widthRatio * sw, bpLayer.fontSize, bpLayer.letterSpacing ?? 0) *
        bpLayer.fontSize *
        bpLineHeight;
      const maxHeightPx = Math.max(estimatedOrigHeight * (th / sh) * 1.15, bpLayer.fontSize * scale * 1.35);
      const nextFontSize = fitFontToBox(
        layer.content,
        bpLayer.fontSize * scale,
        targetWidthPx,
        maxHeightPx,
        bpLineHeight,
        minFont,
        scaleLetterSpacing(bpLayer.letterSpacing, scale) ?? 0
      );
      const fontRatio = bpLayer.fontSize > 0 ? nextFontSize / bpLayer.fontSize : scale;
      return safeTextLayer(
        layer,
        {
          centerX: bpLayer.centerX,
          centerY: bpLayer.centerY,
          widthRatio: bpLayer.widthRatio,
          fontSize: nextFontSize,
          align: bpLayer.align,
          lineHeight: bpLineHeight,
          letterSpacing: scaleLetterSpacing(bpLayer.letterSpacing, fontRatio),
        },
        targetSize
      );
    });

    const objects = doc.objects.map(node => {
      if (node.kind === 'button' && canonical.cta && node.id === canonical.cta.id) {
        return adaptButtonObject(node, canonical.cta, canonical.cta.frame, scale, targetSize);
      }
      if (node.id === 'brand-mark' && canonical.brandMark) {
        const sizePx = Math.max(16, Math.round(canonical.brandMark.frame.widthRatio * sw * scale));
        return {
          ...node,
          frame: clampFrameInside({
            ...canonical.brandMark.frame,
            widthRatio: sizePx / tw,
            heightRatio: sizePx / th,
          }),
        };
      }
      return node;
    });

    const decorations = doc.decorations.map(node => {
      const bpDec = canonical.decorations.find(d => d.id === node.id);
      return bpDec ? { ...node, frame: structuredClone(bpDec.frame) } : node;
    });

    const nextDoc: CompositionDocument = {
      ...docBase,
      placements: structuredClone(canonical.placements),
      ...(canonical.singlePlacement ? { singlePlacement: structuredClone(canonical.singlePlacement) } : {}),
      objects,
      decorations,
    };
    if (baselinesPatch.adaptiveTextBaselines) nextDoc.adaptiveTextBaselines = baselinesPatch.adaptiveTextBaselines;

    return {
      adapted: true,
      textDocument: { ...textDocument, layers },
      compositionDocument: nextDoc,
    };
  }

  // 2. Cross-orientation semantic reflow: Portrait, Square, or Wide Landscape
  const mode: 'portrait' | 'square' | 'landscape' =
    dstRatio < 0.88 ? 'portrait' : dstRatio > 1.25 ? 'landscape' : 'square';

  const hasCta = doc.objects.some(o => o.kind === 'button' && !o.hidden && !doc.hiddenIds.includes(o.id));
  const hasBrandMark = doc.objects.some(o => o.id === 'brand-mark' && !o.hidden && !doc.hiddenIds.includes(o.id));
  const isBeforeAfter = Boolean(bpTextByRole.has('after-heading'));
  const hasMetric = Boolean(bpTextByRole.has('metric'));

  const marginX = mode === 'landscape' ? 0.05 : 0.07;
  const contentW = mode === 'landscape' ? 0.39 : 1 - marginX * 2;
  const minRoleFont = Math.min(tw, th) < 420 ? 8 : 10;

  const layers = textDocument.layers.map(layer => {
    const role = roleById.get(layer.id);
    const bpLayer = role ? bpTextByRole.get(role) : undefined;
    if (!bpLayer) {
      return adaptCustomTextFromBaseline(layer, nextBaselines[layer.id], targetSize);
    }

    // Strictly derive all base typography/geometry from immutable bpLayer (never mutated layer)
    const origFontSize = bpLayer.fontSize;
    const origSpacing = bpLayer.letterSpacing;
    const origLineHeight = bpLayer.lineHeight ?? 1.2;

    if (mode === 'portrait' || mode === 'square') {
      const isPortrait = mode === 'portrait';
      const headerY = isPortrait ? 0.05 : 0.058;
      const brandLeftX = hasBrandMark ? marginX + 0.045 : marginX;
      const headlineW = isBeforeAfter ? 0.41 : hasMetric ? 0.52 : contentW;

      switch (role) {
        case 'brand': {
          const fs = clamp(Math.round(tw * 0.028), minRoleFont, 42);
          return safeTextLayer(layer, {
            centerX: brandLeftX + 0.22,
            centerY: headerY,
            widthRatio: 0.44,
            fontSize: fs,
            align: 'left',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'eyebrow':
        case 'badge': {
          const fs = clamp(Math.round(tw * 0.015), minRoleFont, 24);
          return safeTextLayer(layer, {
            centerX: 1 - marginX - 0.22,
            centerY: role === 'badge' && bpTextByRole.has('eyebrow') ? headerY + 0.035 : headerY,
            widthRatio: 0.44,
            fontSize: fs,
            align: 'right',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'headline': {
          const maxH = th * (isPortrait ? 0.14 : 0.145);
          const desired = tw * (isBeforeAfter ? 0.085 : hasMetric ? 0.068 : isPortrait ? 0.076 : 0.068);
          const targetLineHeight = Math.min(origLineHeight, 1.08);
          const fs = fitFontToBox(layer.content, desired, headlineW * tw, maxH, targetLineHeight, minRoleFont);
          return safeTextLayer(layer, {
            centerX: isBeforeAfter || hasMetric ? marginX + headlineW / 2 : 0.5,
            centerY: isPortrait ? 0.165 : 0.175,
            widthRatio: headlineW,
            fontSize: fs,
            align: 'left',
            lineHeight: targetLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'metric': {
          const metricW = 0.32;
          const maxH = th * 0.12;
          const fs = fitFontToBox(layer.content, tw * 0.092, metricW * tw, maxH, 1.0, minRoleFont);
          return safeTextLayer(layer, {
            centerX: 1 - marginX - metricW / 2,
            centerY: isPortrait ? 0.16 : 0.168,
            widthRatio: metricW,
            fontSize: fs,
            align: 'right',
            lineHeight: 1.0,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'metric-label': {
          const labelW = 0.36;
          const fs = clamp(Math.round(tw * 0.015), minRoleFont, 22);
          return safeTextLayer(layer, {
            centerX: 1 - marginX - labelW / 2,
            centerY: isPortrait ? 0.245 : 0.258,
            widthRatio: labelW,
            fontSize: fs,
            align: 'right',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'after-heading': {
          const maxH = th * 0.13;
          const fs = fitFontToBox(layer.content, tw * 0.085, headlineW * tw, maxH, 1.04, minRoleFont);
          return safeTextLayer(layer, {
            centerX: 1 - marginX - headlineW / 2,
            centerY: isPortrait ? 0.165 : 0.175,
            widthRatio: headlineW,
            fontSize: fs,
            align: 'left',
            lineHeight: 1.04,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'description': {
          const descW = isBeforeAfter ? 0.41 : contentW;
          const desired = tw * (isPortrait ? 0.027 : 0.025);
          const fs = fitFontToBox(layer.content, desired, descW * tw, th * 0.08, origLineHeight, minRoleFont);
          return safeTextLayer(layer, {
            centerX: isBeforeAfter ? marginX + descW / 2 : 0.5,
            centerY: isPortrait ? (hasCta ? 0.275 : 0.30) : (hasCta ? 0.295 : 0.32),
            widthRatio: descW,
            fontSize: fs,
            align: 'left',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'after-caption': {
          const fs = fitFontToBox(layer.content, tw * 0.024, 0.41 * tw, th * 0.06, 1.25, minRoleFont);
          return safeTextLayer(layer, {
            centerX: 1 - marginX - 0.205,
            centerY: isPortrait ? 0.30 : 0.32,
            widthRatio: 0.41,
            fontSize: fs,
            align: 'left',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'before-label': {
          const fs = clamp(Math.round(tw * 0.014), minRoleFont, 22);
          return safeTextLayer(layer, { centerX: marginX + 0.2, centerY: 0.41, widthRatio: 0.4, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
        }
        case 'after-label': {
          const fs = clamp(Math.round(tw * 0.014), minRoleFont, 22);
          return safeTextLayer(layer, { centerX: 1 - marginX - 0.2, centerY: 0.41, widthRatio: 0.4, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
        }
        case 'credit': {
          const fs = clamp(Math.round(tw * 0.022), minRoleFont, 32);
          return safeTextLayer(layer, { centerX: marginX + 0.2, centerY: 0.355, widthRatio: 0.4, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
        }
        case 'annotation': {
          const fs = clamp(Math.round(tw * 0.018), minRoleFont, 26);
          return safeTextLayer(layer, { centerX: 1 - marginX - 0.22, centerY: 0.355, widthRatio: 0.44, fontSize: fs, align: 'right', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
        }
        case 'website': {
          const fs = clamp(Math.round(tw * 0.018), minRoleFont, 28);
          return safeTextLayer(layer, {
            centerX: marginX + 0.21,
            centerY: 0.948,
            widthRatio: 0.42,
            fontSize: fs,
            align: 'left',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        case 'disclosure': {
          const fs = clamp(Math.round(tw * 0.015), minRoleFont, 24);
          return safeTextLayer(layer, {
            centerX: 1 - marginX - 0.21,
            centerY: 0.948,
            widthRatio: 0.42,
            fontSize: fs,
            align: 'right',
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
        default: {
          const scale = Math.min(tw / sw, th / sh);
          const bpWidth = Math.min(contentW, bpLayer.widthRatio);
          const fs = fitFontToBox(layer.content, origFontSize * Math.min(1, scale), bpWidth * tw, th * 0.12, origLineHeight, minRoleFont);
          return safeTextLayer(layer, {
            centerX: bpLayer.centerX,
            centerY: bpLayer.centerY,
            widthRatio: bpWidth,
            fontSize: fs,
            align: bpLayer.align,
            lineHeight: origLineHeight,
            letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
          }, targetSize);
        }
      }
    }

    // Wide Landscape reflow (e.g. Portrait or Square template -> X 1600×900 / Product Hunt 1270×760 / LinkedIn 1200×627)
    const leftCenter = marginX + contentW / 2;
    const rightCenter = 0.72;
    const rightW = 0.44;
    switch (role) {
      case 'brand': {
        const fs = clamp(Math.round(th * 0.044), minRoleFont, 40);
        const bx = hasBrandMark ? marginX + 0.032 : marginX;
        return safeTextLayer(layer, { centerX: bx + 0.16, centerY: 0.085, widthRatio: 0.32, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'eyebrow':
      case 'badge': {
        const fs = clamp(Math.round(th * 0.021), minRoleFont, 20);
        return safeTextLayer(layer, { centerX: leftCenter, centerY: role === 'badge' ? 0.215 : 0.175, widthRatio: contentW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'headline': {
        const targetLineHeight = Math.min(origLineHeight, 1.08);
        const fs = fitFontToBox(layer.content, th * (isBeforeAfter ? 0.11 : 0.095), contentW * tw, th * 0.28, targetLineHeight, minRoleFont);
        return safeTextLayer(layer, {
          centerX: leftCenter,
          centerY: isBeforeAfter ? 0.25 : 0.36,
          widthRatio: contentW,
          fontSize: fs,
          align: 'left',
          lineHeight: targetLineHeight,
          letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
        }, targetSize);
      }
      case 'after-heading': {
        const fs = fitFontToBox(layer.content, th * 0.11, rightW * tw, th * 0.22, 1.04, minRoleFont);
        return safeTextLayer(layer, {
          centerX: rightCenter,
          centerY: 0.25,
          widthRatio: rightW,
          fontSize: fs,
          align: 'left',
          lineHeight: 1.04,
          letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
        }, targetSize);
      }
      case 'before-label': {
        const fs = clamp(Math.round(th * 0.021), minRoleFont, 20);
        return safeTextLayer(layer, { centerX: leftCenter, centerY: 0.39, widthRatio: contentW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'after-label': {
        const fs = clamp(Math.round(th * 0.021), minRoleFont, 20);
        return safeTextLayer(layer, { centerX: rightCenter, centerY: 0.39, widthRatio: rightW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'metric': {
        const fs = fitFontToBox(layer.content, th * 0.14, rightW * tw, th * 0.22, 1.0, minRoleFont);
        return safeTextLayer(layer, { centerX: rightCenter, centerY: 0.20, widthRatio: rightW, fontSize: fs, align: 'left', lineHeight: 1.0, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'metric-label': {
        const fs = clamp(Math.round(th * 0.022), minRoleFont, 20);
        return safeTextLayer(layer, { centerX: rightCenter, centerY: 0.33, widthRatio: rightW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'description': {
        const fs = fitFontToBox(layer.content, th * 0.032, contentW * tw, th * 0.14, origLineHeight, minRoleFont);
        return safeTextLayer(layer, { centerX: leftCenter, centerY: isBeforeAfter ? 0.84 : 0.60, widthRatio: contentW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'after-caption': {
        const fs = fitFontToBox(layer.content, th * 0.032, rightW * tw, th * 0.10, origLineHeight, minRoleFont);
        return safeTextLayer(layer, { centerX: rightCenter, centerY: 0.84, widthRatio: rightW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'credit': {
        const fs = clamp(Math.round(th * 0.034), minRoleFont, 28);
        return safeTextLayer(layer, { centerX: leftCenter, centerY: 0.72, widthRatio: contentW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'annotation': {
        const fs = clamp(Math.round(th * 0.023), minRoleFont, 22);
        return safeTextLayer(layer, { centerX: leftCenter, centerY: 0.785, widthRatio: contentW, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'website': {
        const fs = clamp(Math.round(th * 0.024), minRoleFont, 22);
        return safeTextLayer(layer, { centerX: marginX + 0.11, centerY: 0.915, widthRatio: 0.22, fontSize: fs, align: 'left', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      case 'disclosure': {
        const fs = clamp(Math.round(th * 0.020), minRoleFont, 18);
        return safeTextLayer(layer, { centerX: marginX + 0.28, centerY: 0.915, widthRatio: 0.22, fontSize: fs, align: 'right', lineHeight: origLineHeight, letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)) }, targetSize);
      }
      default: {
        const scale = Math.min(tw / sw, th / sh);
        const bpWidth = Math.min(contentW, bpLayer.widthRatio);
        const fs = fitFontToBox(layer.content, origFontSize * Math.min(1, scale), bpWidth * tw, th * 0.12, origLineHeight, minRoleFont);
        return safeTextLayer(layer, {
          centerX: leftCenter,
          centerY: bpLayer.centerY,
          widthRatio: bpWidth,
          fontSize: fs,
          align: bpLayer.align,
          lineHeight: origLineHeight,
          letterSpacing: scaleLetterSpacing(origSpacing, fs / Math.max(1, origFontSize)),
        }, targetSize);
      }
    }
  });

  // Compute media placements purely from canonical blueprint flags + target orientation
  let placements: CompositionDocument['placements'];
  let singlePlacement: ObjectFrame | undefined;

  if (mode === 'portrait') {
    if (isBeforeAfter && hasSecondary) {
      placements = {
        main: { centerX: 0.5, centerY: 0.555, widthRatio: 0.86, heightRatio: 0.22, rotation: 0 },
        secondary: { centerX: 0.5, centerY: 0.795, widthRatio: 0.86, heightRatio: 0.22, rotation: 0 },
      };
    } else {
      placements = {
        main: { centerX: hasSecondary ? 0.47 : 0.5, centerY: hasSecondary ? 0.60 : 0.665, widthRatio: 0.86, heightRatio: hasSecondary ? 0.31 : 0.43, rotation: 0 },
        secondary: { centerX: 0.62, centerY: 0.79, widthRatio: 0.62, heightRatio: 0.22, rotation: 0 },
      };
    }
    if (canonical.singlePlacement) {
      singlePlacement = { centerX: 0.5, centerY: 0.665, widthRatio: 0.86, heightRatio: 0.43, rotation: 0 };
    }
  } else if (mode === 'square') {
    placements = {
      main: { centerX: hasSecondary ? 0.46 : 0.5, centerY: hasSecondary ? 0.64 : 0.67, widthRatio: hasSecondary ? 0.76 : 0.84, heightRatio: 0.40, rotation: 0 },
      secondary: { centerX: 0.69, centerY: 0.785, widthRatio: 0.48, heightRatio: 0.24, rotation: 0 },
    };
    if (canonical.singlePlacement) {
      singlePlacement = { centerX: 0.5, centerY: 0.67, widthRatio: 0.84, heightRatio: 0.42, rotation: 0 };
    }
  } else {
    if (isBeforeAfter && hasSecondary) {
      placements = {
        main: { centerX: 0.26, centerY: 0.60, widthRatio: 0.41, heightRatio: 0.36, rotation: 0 },
        secondary: { centerX: 0.72, centerY: 0.60, widthRatio: 0.41, heightRatio: 0.36, rotation: 0 },
      };
    } else {
      placements = {
        main: { centerX: hasSecondary ? 0.76 : 0.72, centerY: 0.50, widthRatio: hasSecondary ? 0.36 : 0.46, heightRatio: 0.78, rotation: -2 },
        secondary: { centerX: 0.56, centerY: 0.68, widthRatio: 0.24, heightRatio: 0.42, rotation: 2 },
      };
    }
    if (canonical.singlePlacement) {
      singlePlacement = { centerX: 0.72, centerY: 0.50, widthRatio: 0.46, heightRatio: 0.78, rotation: 0 };
    }
  }

  const uiScale = Math.min(tw / sw, th / sh);
  const objects = doc.objects.map(node => {
    if (node.kind === 'button') {
      const btnFrame: ObjectFrame =
        mode === 'landscape'
          ? { centerX: marginX + 0.10, centerY: 0.74, widthRatio: 0.20, heightRatio: 0.082, rotation: 0 }
          : mode === 'portrait'
            ? { centerX: marginX + 0.18, centerY: 0.355, widthRatio: 0.36, heightRatio: 0.044, rotation: 0 }
            : { centerX: marginX + 0.17, centerY: 0.375, widthRatio: 0.34, heightRatio: 0.056, rotation: 0 };
      return adaptButtonObject(
        node,
        canonical.cta && node.id === canonical.cta.id ? canonical.cta : undefined,
        btnFrame,
        Math.max(0.75, Math.min(1.4, uiScale)),
        targetSize
      );
    }
    if (node.id === 'brand-mark') {
      const markPx = clamp(Math.round(Math.min(tw, th) * 0.028), 20, 44);
      const y = mode === 'landscape' ? 0.085 : mode === 'portrait' ? 0.05 : 0.058;
      return {
        ...node,
        frame: clampFrameInside({
          centerX: marginX + markPx / 2 / tw,
          centerY: y,
          widthRatio: markPx / tw,
          heightRatio: markPx / th,
          rotation: 0,
        }),
      };
    }
    return node;
  });

  const decorations = adaptDecorationsForReflow(doc.decorations, canonical.decorations, mode);

  const nextDoc: CompositionDocument = {
    ...docBase,
    placements,
    ...(singlePlacement ? { singlePlacement } : {}),
    objects,
    decorations,
  };
  if (baselinesPatch.adaptiveTextBaselines) nextDoc.adaptiveTextBaselines = baselinesPatch.adaptiveTextBaselines;

  return {
    adapted: true,
    textDocument: { ...textDocument, layers },
    compositionDocument: nextDoc,
  };
}
