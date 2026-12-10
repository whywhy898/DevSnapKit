import { useI18n } from '../i18n/context';
import { DEFAULT_LOCALE } from '../i18n/config';
import type { CanvasTextDocument } from './types';
import { AlignLeft, AlignCenter, AlignRight, Copy, Palette, Pencil, Plus, Trash2 } from 'lucide-react';
import type { useCanvasTextEditor } from './useCanvasTextEditor';
type Editor = ReturnType<typeof useCanvasTextEditor>;
const field = 'canvas-text-field min-w-0 rounded-lg border border-white/10 bg-white/[0.04] text-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/60';
const button = field + ' text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
export function TextControls({ document, editor, disabled, onDuplicateText, exportError }: { document: CanvasTextDocument; editor: Editor; disabled: boolean; onDuplicateText: (id: string) => void; exportError?: string }) {
  const { locale, t } = useI18n();
  const { active, session } = editor;
  const revealCanvasEditor = () => requestAnimationFrame(() => {
    const input = window.document.querySelector<HTMLTextAreaElement>('[data-text-edit-layout] textarea[data-text-content]');
    if (!input) return;
    const box = input.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) input.scrollIntoView({ block: 'center', inline: 'nearest' });
  });
  const numericOrColor = (kind: 'fontSize' | 'color' | 'lineHeight' | 'letterSpacing' | 'x' | 'y' | 'width', label: string) => <label className="flex min-w-0 flex-col gap-1.5 text-xs text-white/60">{label}
    <input aria-label={kind === 'fontSize' ? t('textSize') : kind === 'color' ? t('textColor') : `Text ${kind}`} type="text" inputMode={kind === 'color' ? 'text' : 'decimal'}
      title={kind === 'fontSize' ? t('label8512Px') : kind === 'letterSpacing' ? '−40–40 px' : undefined}
      min={kind === 'fontSize' ? 8 : kind === 'letterSpacing' ? -40 : undefined} max={kind === 'fontSize' ? 512 : kind === 'letterSpacing' ? 40 : undefined}
      className={field + ' w-full'} value={session?.kind === kind ? session.value : active ? kind === 'x' ? Math.round(active.centerX * editor.size.width * 100) / 100 : kind === 'y' ? Math.round(active.centerY * editor.size.height * 100) / 100 : kind === 'width' ? Math.round(active.widthRatio * editor.size.width * 100) / 100 : kind === 'lineHeight' ? active.lineHeight ?? 1.25 : kind === 'letterSpacing' ? active.letterSpacing ?? 0 : active[kind] : ''}
      aria-invalid={session?.kind === kind && !!session.error} onFocus={() => editor.styleStart(kind)}
      onChange={event => editor.changeStyle(kind, event.target.value)} onBlur={event => { if (!(event.relatedTarget as HTMLElement | null)?.closest('[data-text-cancel]')) editor.finishStyle(kind); }}
      onCompositionStart={event => { if (editor.styleStart(kind)) editor.change(event.currentTarget.value, true); }}
      onCompositionEnd={event => { if (editor.styleStart(kind)) editor.change(event.currentTarget.value, false); }}
      onKeyDown={event => { if (event.nativeEvent.isComposing) return; if (event.key === 'Enter') { if (editor.finish()) event.currentTarget.blur(); } if (event.key === 'Escape') { editor.cancel(); event.currentTarget.blur(); } }} />
  </label>;
  return <div data-canvas-text-controls data-text-editor-ui data-export-ignore="true" className="w-full min-w-0 space-y-5" aria-label={t('canvasTextControls')}>
    <button type="button" aria-label={t('addAnotherText')} disabled={disabled || document.layers.length >= 20} onClick={() => { editor.add(); revealCanvasEditor(); }} className="elements-add"><Plus size={16} aria-hidden="true" />{' ' + t('addText')}</button>
    <label className="elements-select-label">{t('selectedText')}
    <select aria-label={t('currentText')} className={field + ' w-full'} value={editor.activeId ?? ''} onChange={event => editor.select(event.target.value || null)}>
      <option value="">{t('noTextSelected')}</option>{document.layers.map((layer, i) => <option value={layer.id} key={layer.id}>{i + 1}. {layer.content.trim().slice(0, 24) || t('emptyTextLabel')}</option>)}
    </select></label>
    {active && <section data-text-properties className="element-text-properties">
      <div className="element-object-title"><h3>{t('text')}</h3><div className="element-actions"><button type="button" className="element-action element-duplicate" aria-label={t('duplicateText')} title={t('duplicateText')} disabled={disabled || document.layers.length >= 20} onClick={() => onDuplicateText(active.id)}><Copy size={16} aria-hidden="true" /><span className="sr-only">{t('duplicateText')}</span></button><button type="button" aria-label={t('deleteText')} title={t('deleteText')} className="element-action element-delete" onClick={editor.remove}><Trash2 size={16} aria-hidden="true" /><span className="sr-only">{t('deleteText')}</span></button></div></div>
      <div className="flex flex-wrap gap-2">
      {editor.editingId !== active.id && <button type="button" aria-label={t('editText')} title={t('editThisTextOnTheCanvas')} className={button + ' inline-flex items-center gap-2'} onClick={() => { editor.edit(active.id); revealCanvasEditor(); }}><Pencil size={14} aria-hidden="true" />{t('editOnCanvas')}</button>}
      </div>
      <fieldset className="space-y-3"><legend className="mb-3 text-[11px] font-bold uppercase tracking-wider text-white/50">{t('typography')}</legend>
      <label className="flex flex-col gap-1.5 text-xs text-white/60">{t('font')}
      <select aria-label={t('textFont')} className={field + ' w-full'} value={active.font} onChange={event => editor.style(event.target.value as 'manrope' | 'gelasio')}>
        <option value="manrope">Manrope</option><option value="gelasio">Gelasio</option>
      </select></label>
      <div className="grid grid-cols-2 gap-3">{numericOrColor('fontSize', t('size'))}
      <label className="flex min-w-0 flex-col gap-1.5 text-xs text-white/60">{t('weight')}
      <select aria-label={t('textWeight')} className={field + ' w-full'} value={active.weight} onChange={event => editor.style({ weight: Number(event.target.value) as 400 | 600 | 700 | 800 })}>
        {(active.font === 'manrope' ? [400, 600, 700, 800] : [400, 600, 700]).map(weight => <option key={weight} value={weight}>{weight}</option>)}
      </select></label></div>
      <div className="flex items-center justify-between gap-3">
      <button type="button" aria-label={t('textItalic')} aria-pressed={active.italic} disabled={active.font === 'manrope'} className={button + ' italic'} onClick={() => editor.style({ italic: !active.italic })}>{t('italic')}</button>
      <div className="flex gap-1" role="group" aria-label={t('textAlignment')}>{(['left', 'center', 'right'] as const).map(align => {
        const Icon = align === 'left' ? AlignLeft : align === 'center' ? AlignCenter : AlignRight;
        return <button type="button" aria-label={t({ left: 'textAlignLeft', center: 'textAlignCenter', right: 'textAlignRight' }[align] as 'textAlignLeft' | 'textAlignCenter' | 'textAlignRight')} title={t({ left: 'textAlignLeft', center: 'textAlignCenter', right: 'textAlignRight' }[align] as 'textAlignLeft' | 'textAlignCenter' | 'textAlignRight')} aria-pressed={active.align === align} key={align} onClick={() => editor.style({ align })} className={button + ' inline-flex min-h-10 min-w-10 items-center justify-center' + (active.align === align ? ' bg-white/15 border-indigo-400' : '')}><Icon size={18} aria-hidden="true" /></button>;
      })}</div>
      </div>
      <div className="grid grid-cols-2 gap-3">{numericOrColor('lineHeight', t('lineHeight'))}{numericOrColor('letterSpacing', t('trackingPx'))}</div>
      <label className="flex flex-col gap-1.5 text-xs text-white/60">{t('case')}
      <select aria-label={t('textCase')} className={field + ' w-full'} value={active.textTransform ?? 'none'} onChange={event => editor.style({ textTransform: event.target.value as 'none' | 'uppercase' })}>
        <option value="none">{t('asTyped')}</option><option value="uppercase">{t('uppercase')}</option>
      </select></label>
      </fieldset>
      <fieldset className="space-y-3" data-text-emphasis><legend className="mb-3 text-[11px] font-bold uppercase tracking-wider text-white/50">{t('selectedWords')}</legend>
        <p className="text-xs leading-relaxed text-white/50">{t('selectWordsWhileEditingThenApplyEmphasis')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-label={t('emphasizeSelection')} disabled={editor.editingId !== active.id} className={button} onPointerDown={event => event.preventDefault()} onClick={() => editor.emphasize({ weight: 700 })}>{t('bold')}</button>
          <button type="button" aria-label={t('italicizeSelection')} disabled={editor.editingId !== active.id} className={button + ' italic'} onPointerDown={event => event.preventDefault()} onClick={() => editor.emphasize({ font: 'gelasio', weight: 600, italic: true })}>{t('serifItalic')}</button>
          <button type="button" aria-label={t('clearSelectionEmphasis')} disabled={editor.editingId !== active.id} className={button} onPointerDown={event => event.preventDefault()} onClick={() => editor.emphasize({ font: undefined, weight: undefined, italic: undefined, color: undefined, highlightColor: undefined })}>{t('clear')}</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-xs text-white/60">{t('wordColor')}<input type="color" aria-label={t('selectionColor')} disabled={editor.editingId !== active.id} value={active.color} className={field + ' h-10 w-full'} onChange={event => editor.emphasize({ color: event.target.value })} /></label>
          <label className="flex flex-col gap-1.5 text-xs text-white/60">{t('highlight')}<input type="color" aria-label={t('selectionHighlight')} disabled={editor.editingId !== active.id} defaultValue="#FFE08A" className={field + ' h-10 w-full'} onChange={event => editor.emphasize({ highlightColor: event.target.value })} /></label>
        </div>
      </fieldset>
      <fieldset className="space-y-3"><legend className="mb-3 text-[11px] font-bold uppercase tracking-wider text-white/50">{t('color')}</legend>
      <label data-text-color-control className="canvas-text-color-control relative flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 focus-within:ring-2 focus-within:ring-indigo-400">
        <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-lg border-2 border-slate-400" style={{ backgroundColor: active.color }} />
        <span className="min-w-0 flex-1 text-sm font-semibold">{t('chooseColor')}<span className="block text-[11px] font-normal opacity-70">{t('openColorPalette')}</span></span>
        <Palette size={20} aria-hidden="true" />
        <input aria-label={t('textColorPicker')} title={t('chooseTextColor')} type="color" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={active.color} onFocus={() => editor.styleStart('color')} onChange={event => editor.changeStyle('color', event.target.value)} onBlur={event => { if (!(event.relatedTarget as HTMLElement | null)?.closest('[data-text-cancel]')) editor.finishStyle('color'); }}
          onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); editor.cancel(); event.currentTarget.blur(); } }} />
      </label>
      {numericOrColor('color', t('hexColor'))}
      <div className="flex gap-2">
      <button type="button" className={button} onClick={() => editor.style({ color: '#111827' })}>{t('darkText')}</button>
      <button type="button" className={button} onClick={() => editor.style({ color: '#FFFFFF' })}>{t('lightText')}</button>
      </div></fieldset>
      <fieldset className="space-y-3"><legend className="mb-3 text-[11px] font-bold uppercase tracking-wider text-white/50">{t('positionSize')}</legend>
      <div className="grid grid-cols-2 gap-3">{numericOrColor('x', t('centerX'))}{numericOrColor('y', t('centerY'))}</div>
      {numericOrColor('width', t('textBoxWidth'))}
      <p className="text-[11px] leading-relaxed text-white/50">{t('measuredInCanvasPixelsDragTheHandlesTo')}</p>
      </fieldset>
    </section>}
    {!active && <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-relaxed text-white/60">{t('useAddTextToCreateATitleOr')}</p>}
    {document.layers.length >= 20 && <p className="w-full text-xs text-amber-300">{t('maximum20TextBoxesDeleteABoxBefore')}</p>}
    {editor.message && <p role={session?.error || session?.composing ? 'alert' : 'status'} className="w-full text-xs text-amber-300 whitespace-pre-wrap">{locale === DEFAULT_LOCALE ? editor.message : t(session?.composing ? 'finishComposingText' : 'textIssueGeneric')}</p>}
    {exportError && <p role="alert" className="w-full text-xs text-red-400 whitespace-pre-wrap">{exportError}</p>}
  </div>;
}
