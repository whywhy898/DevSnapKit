import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { toCanvas } from 'html-to-image';
import { MockupArtwork, type MockupArtworkProps } from '../MockupArtwork';
import { textBoxIssue, textHorizontalExtent } from '../text/geometry';
import { validateText } from '../text/document';
import { artworkFontCSS, createArtworkPreparationStats, prepareArtworkImages, stableArtworkLayout } from './prepareArtworkExport';
import { validateComposition, secondaryRequired, boxOutsideCanvas } from '../composition/document';
import { adaptCuratedLayoutToCanvas } from '../templates/collection/responsive';

export interface MockupExportTarget {
  width: number; height: number; outputWidth: number; outputHeight: number;
  format: 'png' | 'webp' | 'jpeg'; id?: string; label?: string;
  adaptTemplate?: boolean;
}
const noop = () => {};

/** Copy artwork inputs independently of selection and editing UI. */
export function freezeArtworkProps(props: MockupArtworkProps): MockupArtworkProps {
  return { ...props, compositionDocument: props.compositionDocument ? structuredClone(validateComposition(props.compositionDocument, props.textDocument.layers.map(layer => layer.id))) : null,
    templateContext: props.templateContext ? structuredClone(props.templateContext) : null, textDocument: { ...props.textDocument, layers: props.textDocument.layers.map(layer => validateText(structuredClone(layer))) }, canvasLogicalSize: { ...props.canvasLogicalSize },
    gradient: { ...props.gradient }, zoomStyle: { ...props.zoomStyle }, canvasRef: null, emptySlot: null, editingTextId: null,
    onReplace: noop, onReplaceSecondary: noop, onObjectPointerDown: undefined, onObjectPointerMove: undefined, onObjectPointerEnd: undefined, handleNaturalSceneSize: noop, preview: false };
}

export function exportTargetLabel(target: MockupExportTarget) {
  return `${target.label || target.id || 'Canvas'} (${target.width}×${target.height})`;
}

function rectOverlapArea(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number }
): { w: number; h: number } {
  return {
    w: Math.min(a.right, b.right) - Math.max(a.left, b.left),
    h: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  };
}

function measureGlyphRects(node: HTMLElement): DOMRect[] {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].filter(rect => rect.width > 0.5 && rect.height > 0.5);
}

/** Keep target DOM layouts, not canvas bitmaps, through the frozen export.
 * Every target is checked before rasterize can expose the first file. Resource
 * preparation is shared; each target retains its own readiness and layout. */
export async function prepareMockupExport(input: MockupArtworkProps, requested: readonly MockupExportTarget[], parent: HTMLElement, resolveBlob?: (url: string) => Blob | undefined) {
  const props = freezeArtworkProps(input);
  const targets = requested.map(target => Object.freeze({ ...target }));
  if (!targets.length) throw new Error('Select at least one canvas size.');
  for (const target of targets) {
    if (![target.width, target.height, target.outputWidth, target.outputHeight].every(x => Number.isFinite(x) && x > 0)) throw new Error(`${exportTargetLabel(target)}: export dimensions are invalid.`);
  }
  if (!props.imageSrc) throw new Error('Main screenshot is required. Upload a screenshot and try again.');
  if (secondaryRequired(props.compositionDocument, props.layoutMode) && !props.secondarySrc) throw new Error('Second screenshot is required. Upload it or hide the detail image.');
  const host = document.createElement('div');
  // Only the host is offset; artwork roots retain their normal local origin.
  Object.assign(host.style, { position: 'absolute', left: '-100000px', top: '0', pointerEvents: 'none', '--canvas-preview-scale': '1' });
  host.setAttribute('aria-hidden', 'true'); parent.appendChild(host);
  const root = createRoot(host);
  let disposed = false;
  const dispose = () => { if (!disposed) { disposed = true; flushSync(() => root.unmount()); host.remove(); } };
  const metrics = { resources: createArtworkPreparationStats(), preparationMs: 0, targets: targets.map(target => ({ id: target.id, width: target.width, height: target.height, outputWidth: target.outputWidth, outputHeight: target.outputHeight, layoutMs: 0, rasterMs: 0 })) };
  const preparationStart = performance.now();
  const targetPropsList = targets.map(target => {
    if (!target.adaptTemplate || !props.compositionDocument?.templateId) return props;
    const adapted = adaptCuratedLayoutToCanvas({
      templateContext: props.templateContext,
      compositionDocument: props.compositionDocument,
      textDocument: props.textDocument,
      sourceSize: props.canvasLogicalSize,
      targetSize: { width: target.width, height: target.height },
    });
    if (!adapted.adapted) return props;
    return {
      ...props,
      compositionDocument: adapted.compositionDocument,
      textDocument: adapted.textDocument,
    };
  });
  try {
    flushSync(() => root.render(<>{targets.map((target, index) => {
      const targetProps = targetPropsList[index];
      return <div key={index} data-export-target={index} style={{ position: 'relative', width: target.width, height: target.height }}>
        <MockupArtwork {...targetProps} preview={false} canvasRef={null} canvasLogicalSize={{ width: target.width, height: target.height }}
          effectivePaddingX={Math.min(targetProps.padding, Math.max(0, (target.width - 120) / 2))}
          effectivePaddingY={Math.min(targetProps.padding, Math.max(0, (target.height - 120) / 2))} handleNaturalSceneSize={noop} />
      </div>;
    })}</>));
    await prepareArtworkImages(host, resolveBlob, metrics.resources);
    const fontEmbedCSS = await artworkFontCSS(host, undefined, metrics.resources);
    metrics.preparationMs = performance.now() - preparationStart;
    const artworks = [...host.querySelectorAll<HTMLElement>('[data-export-target] > [data-canvas-root]')];
    const issues: string[] = [];
    for (let index = 0; index < targets.length; index++) {
      const start = performance.now(), target = targets[index], artwork = artworks[index], targetProps = targetPropsList[index];
      await stableArtworkLayout(artwork);
      const visibleTextNodes: Array<{ index: number; layerId: string; label: string; glyphs: DOMRect[] }> = [];
      for (let layerIndex = 0; layerIndex < targetProps.textDocument.layers.length; layerIndex++) {
        const layer = targetProps.textDocument.layers[layerIndex];
        if (targetProps.compositionDocument?.hiddenIds.includes(layer.id)) continue;
        let issue = '';
        try { validateText(layer); } catch (error) { issue = (error as Error).message; }
        const node = layer.content.trim()
          ? [...artwork.querySelectorAll<HTMLElement>('[data-canvas-text]')].find(el => el.dataset.canvasText === layer.id)
          : undefined;
        if (!issue && layer.content.trim()) {
          issue = node ? textBoxIssue(layer, target, Math.max(node.offsetHeight, node.scrollHeight), node.offsetHeight, textHorizontalExtent(node, 1)) ?? '' : 'Text layout is missing.';
        }
        if (node && !issue) {
          visibleTextNodes.push({
            index: layerIndex,
            layerId: layer.id,
            label: layer.content.slice(0, 32) || layer.id,
            glyphs: measureGlyphRects(node),
          });
        }
        if (issue) issues.push(`${exportTargetLabel(target)} — Text ${layerIndex + 1} “${layer.content.slice(0, 32) || layer.id}”: ${issue}`);
      }
      const buttonBoxes: Array<{ id: string; rect: DOMRect }> = [];
      for (const node of artwork.querySelectorAll<HTMLElement>('[data-composition-text]')) {
        const label = node.querySelector<HTMLElement>('[data-composition-label]');
        if (label) {
          buttonBoxes.push({ id: node.dataset.compositionText || 'cta', rect: node.getBoundingClientRect() });
          if (!label.textContent?.trim() || label.scrollWidth > label.clientWidth + 1 || node.offsetHeight > node.parentElement!.clientHeight + 1 || boxOutsideCanvas(node.getBoundingClientRect(), artwork.getBoundingClientRect())) {
            issues.push(`${exportTargetLabel(target)} — ${node.dataset.compositionText}: button text is empty or overflows its layout/canvas.`);
          }
        }
      }
      const minBtnTol = Math.min(target.width, target.height) < 420 ? 2.5 : 4;
      for (const item of visibleTextNodes) {
        for (const btn of buttonBoxes) {
          const hit = item.glyphs.some(g => {
            const ov = rectOverlapArea(g, btn.rect);
            return ov.w > minBtnTol && ov.h > minBtnTol;
          });
          if (hit) {
            issues.push(`${exportTargetLabel(target)} — Text ${item.index + 1} “${item.label}” overlaps ${btn.id} button.`);
          }
        }
      }
      const minTextTol = Math.min(target.width, target.height) < 420 ? 4 : 5;
      for (let i = 0; i < visibleTextNodes.length; i++) {
        for (let j = i + 1; j < visibleTextNodes.length; j++) {
          const a = visibleTextNodes[i];
          const b = visibleTextNodes[j];
          const hit = a.glyphs.some(g1 =>
            b.glyphs.some(g2 => {
              const ov = rectOverlapArea(g1, g2);
              return ov.w > minTextTol && ov.h > minTextTol && ov.h >= Math.min(g1.height, g2.height) * 0.25;
            })
          );
          if (hit) {
            issues.push(`${exportTargetLabel(target)} — Text ${a.index + 1} “${a.label}” overlaps Text ${b.index + 1} “${b.label}”.`);
          }
        }
      }
      metrics.targets[index].layoutMs = performance.now() - start;
    }
    if (issues.length) throw new Error(`Export blocked. Fix the named text or deselect that size and try again.\n${issues.join('\n')}`);
    return { targets, metrics, dispose,
      async rasterize(index: number): Promise<Blob> {
        if (disposed) throw new Error('The export session has ended. Please try again.');
        const target = targets[index], artwork = artworks[index];
        if (!target || !artwork) throw new Error('Unknown export target.');
        const start = performance.now();
        try {
        const { width, height, outputWidth, outputHeight, format } = target;
        const raw = await toCanvas(artwork, { width, height, canvasWidth: outputWidth, canvasHeight: outputHeight,
      pixelRatio: 1, skipAutoScale: true, fontEmbedCSS, cacheBust: false,
      style: { transform: 'none', transformOrigin: 'top left', margin: '0' },
      filter: node => !(node instanceof HTMLElement && (node.dataset.exportIgnore === 'true' || node.classList.contains('media-hover-overlay'))),
    });
    if (raw.width !== outputWidth || raw.height !== outputHeight) throw new Error('Requested export size could not be allocated. Choose a smaller size.');
    if (format === 'jpeg' && props.bgType === 'transparent') {
      const ctx = raw.getContext('2d'); if (!ctx) throw new Error('Could not prepare JPEG.');
      ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, raw.width, raw.height);
    }
        const blob = await new Promise<Blob>((resolve, reject) => raw.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image could not be encoded. Try a smaller size.')), `image/${format}`, format === 'png' ? undefined : .92));
        if (blob.type !== `image/${format}`) throw new Error(`${format.toUpperCase()} encoding is not supported in this browser. Choose PNG.`);
        return blob;
        } finally { metrics.targets[index].rasterMs = performance.now() - start; }
      },
    };
  } catch (error) { dispose(); throw error; }
}

/** Compatible single-target entry point. */
export async function exportMockup(props: MockupArtworkProps, target: MockupExportTarget, parent: HTMLElement, resolveBlob?: (url: string) => Blob | undefined): Promise<Blob> {
  const session = await prepareMockupExport(props, [target], parent, resolveBlob);
  try { return await session.rasterize(0); } finally { session.dispose(); }
}
