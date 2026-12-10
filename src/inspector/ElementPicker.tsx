import { useState } from 'react';
import { useI18n } from '../i18n/context';
import type { MessageKey } from '../i18n/messages/en';
import type { CompositionDocument } from '../composition/types';
import type { CanvasTextDocument } from '../text/types';
import type { TemplateContext } from '../templates/types';
import { reorderCompositionObject, toggleCompositionObject } from '../composition/document';
import { elementItems } from './model';

const knownLabels: Record<string, MessageKey> = {
  'Image 1': 'image1', 'Image 2': 'image2', Text: 'text', Element: 'element', Headline: 'headline', Description: 'description',
};

export function ElementPicker({ document: doc, texts, context, selected, onSelect, onChange }: {
  document: CompositionDocument | null; texts: CanvasTextDocument; context: TemplateContext | null; selected: string | null;
  onSelect: (id: string) => void; onChange: (doc: CompositionDocument) => void;
}) {
  const { t } = useI18n();
  const labelFor = (label: string) => Object.prototype.hasOwnProperty.call(knownLabels, label) ? t(knownLabels[label]) : label;
  const [open, setOpen] = useState(false);
  const items = elementItems(doc, texts, context), current = items.find(item => item.id === (selected || 'main')) || items[0];
  return <div data-element-picker className="element-picker">
    <button type="button" aria-label={t('elements')} aria-expanded={open} className="element-current" onClick={() => setOpen(!open)}><span>{current ? labelFor(current.label) : t('elements')}</span><span aria-hidden>⌄</span></button>
    {open && <div className="element-menu" aria-label={t('elementsList')}><div className="element-menu-heading"><strong>{t('elements')}</strong><button type="button" onClick={() => setOpen(false)}>{t('done')}</button></div>
      {items.map(item => {
        const label = labelFor(item.label);
        const content = texts.layers.find(layer => layer.id === item.id)?.content;
        return <div className="element-row" key={item.id} data-selected={current?.id === item.id}>
        <button type="button" className="element-label" title={content ? `${label}: ${content}` : label} aria-label={content ? t('selectElementWithContent', { label, content }) : t('selectElement', { label })} onClick={() => { onSelect(item.id); setOpen(false); }}><strong>{label}</strong>{item.preview && <span>{item.preview}</span>}</button>
        {doc && <button type="button" aria-label={t('toggleElement', { label })} onClick={() => onChange(item.id === 'secondary' && item.hidden ? { ...doc, detailVisible: true, hiddenIds: doc.hiddenIds.filter(id => id !== item.id) } : toggleCompositionObject(doc, item.id))}>{t(item.hidden ? 'show' : 'hide')}</button>}
        {doc && item.reorderable && <div className="element-order"><button type="button" aria-label={t('moveElementBack', { label })} disabled={doc.order.indexOf(item.id) === 0} onClick={() => onChange(reorderCompositionObject(doc, item.id, -1))}>↓</button><button type="button" aria-label={t('moveElementForward', { label })} disabled={doc.order.indexOf(item.id) === doc.order.length - 1} onClick={() => onChange(reorderCompositionObject(doc, item.id, 1))}>↑</button></div>}
        </div>;
      })}
    </div>}
  </div>;
}
