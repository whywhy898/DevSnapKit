import { useI18n } from '../i18n/context';
import type { ReactNode } from 'react';
import type { CompositionDocument } from '../composition/types';
import type { TemplateContext } from '../templates/types';
import { ImageControls } from './ImageControls';
import { FrameAccordion } from './FrameAccordion';
import { resolveImageSlots } from './model';

export function SelectionControls({ document: doc, selected, size, tab, layoutMode, imageSrc, secondarySrc, imageName, secondaryName, angleControls, starterControls, onSelect, onChange, onStart, onFinish, onIndependent, onReplace, onRestore, onRemoveDetail, onResetTemplate }: {
  document: CompositionDocument | null; selected: string | null; size: { width: number; height: number }; context: TemplateContext | null;
  tab: string; layoutMode: 'single' | 'duo'; imageSrc: string; secondarySrc: string | null; imageName: string; secondaryName: string; angleControls: ReactNode; starterControls: ReactNode;
  onSelect: (id: string) => void; onChange: (doc: CompositionDocument) => void; onStart: () => void; onFinish: () => void;
  onIndependent: () => void; onReplace: (slot: 'main' | 'secondary') => void; onRestore: () => void; onRemoveDetail: () => void;
  onResetTemplate: () => void; customLogo?: boolean;
}) {
  const { t } = useI18n();
  const slots = resolveImageSlots(doc, layoutMode, imageSrc, secondarySrc), image = selected === 'secondary' ? 'secondary' : 'main';
  return <div className="inspector-selection">
    {tab === 'style' && <><section className="inspector-images"><h3>{t('images') + ' '}<span>{slots.filter(slot => slot.loaded).length} / {slots.length}{' ' + t('loaded')}</span></h3>
      {slots.map(slot => {
        const label = t(slot.id === 'main' ? 'image1' : 'image2');
        return <div key={slot.id} className="inspector-image-row" data-selected={image === slot.id}>
        <button type="button" className="inspector-image-pick" aria-label={t('selectElement', { label })} onClick={() => onSelect(slot.id)}><span className="inspector-image-thumb">{(slot.id === 'main' ? imageSrc : secondarySrc) && <img src={(slot.id === 'main' ? imageSrc : secondarySrc)!} alt="" />}</span><span><strong>{label}</strong><small>{(slot.id === 'main' ? imageName : secondaryName) || t('noImageLoaded')}</small></span></button>
        <button type="button" aria-label={t('replaceElement', { label })} onClick={() => onReplace(slot.id)}>{t('replace')}</button>
        </div>;
      })}
      {doc && <button type="button" className="inspector-quiet" onClick={() => onChange({ ...doc, detailVisible: !doc.detailVisible, ...(doc.detailVisible ? {} : { hiddenIds: doc.hiddenIds.filter(id => id !== 'secondary') }) })}>{doc.detailVisible ? t('hideImage2') : t('enableImage2')}</button>}
    </section>
    {image === 'main' && (!selected || selected === 'main') && doc?.mediaLayout !== 'independent' && angleControls}
    {doc ? <ImageControls key={image} document={doc} selected={image} size={size} onChange={onChange} onStart={onStart} onFinish={onFinish} onRestore={onRestore} onResetTemplate={onResetTemplate} onIndependent={onIndependent}>{image === 'main' && starterControls}{(image === 'secondary' || (doc.mediaLayout === 'legacy' && doc.detailVisible)) && <button type="button" onClick={onRemoveDetail}>{t('removeDetail')}</button>}</ImageControls> : <FrameAccordion><div className="advanced-option"><strong>{t('independentImagePlacement')}</strong><p>{t('positionAndResizeEachImageSeparatelyOnThe')}</p><button type="button" className="advanced-action" onClick={onIndependent}>{t('independentTwoSlotLayout')}</button></div>{starterControls}</FrameAccordion>}
    </>}
  </div>;
}
