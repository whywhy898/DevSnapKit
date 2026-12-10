import { useI18n } from '../i18n/context';

const FOCUS_LABELS = { center: 'focusCenter', top: 'focusTop', bottom: 'focusBottom', left: 'focusLeft', right: 'focusRight' } as const;
import { useEffect, useRef, useState } from 'react';
import type { CompositionDocument, MediaSlot } from '../composition/types';
import { compositionFrame, moveCompositionObject } from '../composition/document';
import { FrameAccordion } from './FrameAccordion';

export function GeometryInput({ label, value, disabled = false, min, max, step, onCommit }: { label: string; value: number; disabled?: boolean; min?: number; max?: number; step?: number | 'any'; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const editing = useRef(false);
  const cancelled = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(String(value)); }, [value]);
  return <input aria-label={label} type="number" min={min} max={max} step={step} disabled={disabled} value={draft} onFocus={() => { editing.current = true; cancelled.current = false; }} onChange={event => setDraft(event.target.value)} onBlur={() => {
    editing.current = false; if (!cancelled.current && draft.trim() && Number.isFinite(Number(draft))) onCommit(Number(draft)); setDraft(String(value));
  }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { cancelled.current = true; event.currentTarget.blur(); } }} />;
}

export function ImageControls({ document: doc, selected, size, onChange, onStart, onFinish, onRestore, onResetTemplate, onIndependent, children }: {
  document: CompositionDocument; selected: MediaSlot; size: { width: number; height: number }; onChange: (doc: CompositionDocument) => void;
  onStart: () => void; onFinish: () => void; onRestore: () => void; onResetTemplate: () => void; onIndependent: () => void; children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const frame = compositionFrame(doc, selected), label = selected === 'main' ? t('image1') : t('image2');
  const presentation = doc.mediaPresentation?.[selected];
  const independent = doc.mediaLayout === 'independent';
  const patch = (values: Partial<typeof frame>) => onChange(moveCompositionObject(doc, selected, values, size));
  const end = (event: React.FocusEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) onFinish(); };
  return <div className="image-controls">
    {independent && <fieldset onFocusCapture={onStart} onBlurCapture={end} onPointerDownCapture={event => { if ((event.target as HTMLElement).matches('input[type=range]')) onStart(); }} onPointerUpCapture={onFinish} onPointerCancelCapture={onFinish}>
      <label className="inspector-control-label">{t('size') + ' '}<span>{Math.round(frame.widthRatio * 100)}%</span></label>
      <input aria-label={`${label} scale`} type="range" min="5" max="150" value={Math.round(frame.widthRatio * 100)} onChange={event => { const widthRatio = Number(event.target.value) / 100; patch({ widthRatio, heightRatio: frame.heightRatio * widthRatio / frame.widthRatio }); }} />
      <p className="inspector-hint">{t('dragOnTheCanvasToPositionDragA')}</p>
      <button type="button" onClick={() => patch({ centerX: .5, centerY: .5 })}>{t('resetPosition')}</button>
    </fieldset>}
    {!independent && <p className="inspector-hint">{t('imageGroupUsesTheSelectedLayoutFrameAnd')}</p>}
    {independent && presentation && <fieldset onFocusCapture={onStart} onBlurCapture={end} className="inspector-two-column">
      <label>{t('fit')}<select aria-label={t('imageFit', { image: label })} value={presentation.fit} onChange={event => onChange({ ...doc, mediaPresentation: { ...doc.mediaPresentation, [selected]: { ...presentation, fit: event.target.value as 'contain' | 'cover' } } })}><option value="contain">{t('contain2')}</option><option value="cover">{t('cover2')}</option></select></label>
      <label>{t('focus')}<select aria-label={t('imageFocus', { image: label })} value={presentation.align} onChange={event => onChange({ ...doc, mediaPresentation: { ...doc.mediaPresentation, [selected]: { ...presentation, align: event.target.value as CompositionDocument['detailAlign'] } } })}>{Object.entries(FOCUS_LABELS).map(([value, key]) => <option value={value} key={value}>{t(key)}</option>)}</select></label>
    </fieldset>}
    {selected === 'secondary' && independent && !presentation && <fieldset onFocusCapture={onStart} onBlurCapture={end} className="inspector-two-column">
      <label>{t('fit')}<select aria-label={t('detailFit')} value={doc.detailFit} onChange={event => onChange({ ...doc, detailFit: event.target.value as 'contain' | 'cover' })}><option value="contain">{t('contain2')}</option><option value="cover">{t('cover2')}</option></select></label>
      <label>{t('focus')}<select aria-label={t('detailFocus')} value={doc.detailAlign} onChange={event => onChange({ ...doc, detailAlign: event.target.value as CompositionDocument['detailAlign'] })}>{Object.entries(FOCUS_LABELS).map(([value, key]) => <option value={value} key={value}>{t(key)}</option>)}</select></label>
      <label>{t('cornerRadius')}<GeometryInput label={t('detailRadius')} value={doc.detailRadius} onCommit={value => { if (value >= 0 && value <= 100) onChange({ ...doc, detailRadius: value }); }} /></label>
      <button type="button" onClick={() => onChange({ ...doc, detailBorder: doc.detailBorder === 'none' ? '1px solid #d9d1ad' : 'none' })}>{doc.detailBorder === 'none' ? t('addBorder') : t('removeBorder')}</button>
      <button type="button" onClick={() => onChange({ ...doc, detailShadow: doc.detailShadow === 'none' ? '0 12px 28px #00000026' : 'none' })}>{doc.detailShadow === 'none' ? t('addShadow') : t('removeShadow')}</button>
    </fieldset>}
    <FrameAccordion>
      {independent && <fieldset className="inspector-two-column" onFocusCapture={onStart} onBlurCapture={end}>{(['centerX','centerY','widthRatio','heightRatio'] as const).map(key => <label key={`${selected}-${key}`}>{({ centerX: t('centerX'), centerY: t('centerY'), widthRatio: t('width'), heightRatio: t('height') })[key]}<GeometryInput label={`Object ${key}`} value={Math.round(frame[key] * (key === 'centerY' || key === 'heightRatio' ? size.height : size.width))} onCommit={value => { if (key.startsWith('center') || value > 0) patch({ [key]: value / (key === 'centerY' || key === 'heightRatio' ? size.height : size.width) }); }} /></label>)}
        <label>{t('rotation')}<GeometryInput label={t('objectRotation')} value={frame.rotation} min={-180} max={180} step="any" onCommit={value => { if (Number.isFinite(value) && value >= -180 && value <= 180) patch({ rotation: value }); }} /></label>
      </fieldset>}
      <label className="advanced-check"><input aria-label={t('allowImageBleed')} type="checkbox" checked={doc.allowBleed} onChange={event => onChange({ ...doc, allowBleed: event.target.checked })} /> <span>{t('allowImagesBeyondTheCanvasEdge')}</span></label>
      <div className="advanced-option"><strong>{t('imagePlacement')}</strong><p>{independent ? t('imagesCanBeMovedAndResizedSeparately') : t('positionAndResizeEachImageSeparatelyOnThe')}</p><button className="advanced-action" type="button" onClick={() => independent ? onChange({ ...doc, mediaLayout: 'legacy' }) : onIndependent()}>{independent ? t('useLayoutPresets') : t('independentTwoSlotLayout')}</button></div>
      <button type="button" onClick={() => { if (window.confirm(t('restoreTheTemplateLayoutYouCanUndoThis'))) onRestore(); }}>{t('restoreLayout')}</button>
      {doc.templateId && <button type="button" onClick={onResetTemplate}>{t('resetTemplate')}</button>}
      {children}
    </FrameAccordion>
  </div>;
}
