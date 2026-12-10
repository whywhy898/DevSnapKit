import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/context';
import { createPortal } from 'react-dom';
import { X, Layers3, Lock, Sparkles } from 'lucide-react';
import { CURATED_TEMPLATE_CATALOG } from './collection/catalog';
import type { CuratedTemplateId } from './collection/types';
import { groupTemplates, matchCanvasGroup } from './templateGroups';
import { TemplatePreview } from './TemplatePreview';
import { SceneArtwork } from './SceneArtwork';
import { getSceneTemplate } from './collection/scenes';

type Template = typeof CURATED_TEMPLATE_CATALOG[number];
const groups = groupTemplates(CURATED_TEMPLATE_CATALOG);

export function TemplateMenu({ canvasSize, onDesignedApply, onClose, suspended = false, isProUnlocked = false, disabled, busy, error }: {
  canvasSize?: { width: number; height: number };
  onDesignedApply?: (id: CuratedTemplateId) => void;
  onClose?: () => void; suspended?: boolean; isProUnlocked?: boolean; disabled: boolean; busy: boolean; error?: string;
}) {
  const { t } = useI18n();
  const [preview, setPreview] = useState<Template | null>(null);
  const [filter, setFilter] = useState('all');
  const [matchingGroup] = useState(() => matchCanvasGroup(groups, canvasSize));
  const visibleGroups = filter === 'all'
    ? matchingGroup ? [matchingGroup, ...groups.filter(group => group.key !== matchingGroup.key)] : groups
    : filter === 'scenes' ? groupTemplates(CURATED_TEMPLATE_CATALOG.filter(template => getSceneTemplate(template.id))) : groups.filter(group => group.key === filter);
  const dialog = useRef<HTMLDialogElement>(null);
  const galleryScroll = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const lastCard = useRef<HTMLElement | null>(null);
  const chooseFilter = (value: string) => {
    setFilter(value);
    if (galleryScroll.current) galleryScroll.current.scrollTop = 0;
  };

  useEffect(() => {
    trigger.current = document.querySelector<HTMLElement>('[data-template-trigger]') ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    return () => { if (trigger.current?.isConnected) trigger.current.focus(); };
  }, []);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (suspended) {
      if (element.open) element.close();
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-pro-modal] [data-modal-close]')?.focus());
      return;
    }
    if (!element.open) element.showModal();
    if (lastCard.current?.isConnected) lastCard.current.focus();
  }, [suspended]);

  const content = <dialog ref={dialog} data-template-gallery data-text-editor-ui aria-labelledby="template-gallery-title"
    onCancel={event => { event.preventDefault(); onClose?.(); }}
    onKeyDown={event => event.stopPropagation()}
    onClick={event => { if (event.target === event.currentTarget) onClose?.(); }}
    className="template-gallery">
    <div className="template-gallery-shell">
      <header className="template-gallery-header">
        <div className="template-gallery-heading"><span className="template-gallery-icon"><Layers3 size={21} /></span><div><h2 id="template-gallery-title">{t('templates')}</h2><p>{t('galleryIntro')}</p></div></div>
        <button type="button" className="template-gallery-close" aria-label={t('galleryClose')} onClick={onClose}><X size={19} /></button>
      </header>
      <div className="template-filters" aria-label={t('galleryFilter')}>
        <button type="button" data-template-filter="all" aria-pressed={filter === 'all'} onClick={() => chooseFilter('all')}>{t('galleryAll')}</button>
        <button type="button" data-template-filter="scenes" aria-pressed={filter === 'scenes'} onClick={() => chooseFilter('scenes')}>{t('galleryScenes')}</button>
        {groups.map(group => <button key={group.key} type="button" data-template-filter={group.key} aria-pressed={filter === group.key} onClick={() => chooseFilter(group.key)}>{group.key}</button>)}
      </div>
      {matchingGroup && <div className="template-recommendation" data-template-recommendation>
        <span className="template-recommendation-icon" aria-hidden="true"><Sparkles size={18} /></span>
        <div className="template-recommendation-copy">
          <strong>{t('galleryMatch', { ratio: matchingGroup.key })}</strong>
          <span>{t(matchingGroup.items.length === 1 ? 'galleryOneMatch' : 'galleryManyMatches', { count: matchingGroup.items.length })}</span>
        </div>
        <button type="button" data-show-matching disabled={filter === matchingGroup.key} onClick={() => chooseFilter(matchingGroup.key)}>{filter === matchingGroup.key ? t('galleryShowingMatches') : t('galleryShowMatches')}</button>
      </div>}
      {busy && <p role="status" className="template-gallery-status">{t('galleryPreparing')}</p>}
      {error && <p role="alert" className="template-gallery-error">{error}</p>}
      <div ref={galleryScroll} className="template-gallery-scroll">
        {!visibleGroups.length && <p className="template-gallery-note">{t('galleryEmpty') + ' '}<button type="button" onClick={() => chooseFilter('all')}>{t('galleryViewAll')}</button></p>}
        {visibleGroups.map(group => <section className="template-group" key={group.key}>
          <div className="template-group-heading"><h3>{group.key}</h3><span>{t(group.items.length === 1 ? 'galleryTemplate' : 'galleryTemplates', { count: group.items.length })}</span></div>
          <div className="template-gallery-grid">{group.items.map(template => <article className="template-card" key={template.id} data-scene={getSceneTemplate(template.id)?.scene}>
            <button type="button" aria-label={t('galleryPreviewTemplate', { name: template.name })} onClick={() => setPreview(template)} className={`template-card-image ${template.height > template.width ? 'is-portrait' : template.height === template.width ? 'is-square' : 'is-landscape'}`}>
              {getSceneTemplate(template.id) ? <SceneArtwork id={template.id} /> : <img className="object-contain" src={template.thumbnail} width={template.width} height={template.height} alt={t('galleryExportAlt', { name: template.name })} loading="lazy" />}
            </button>
            <div className="template-card-body">
              <div className="flex justify-between gap-2 text-sm font-semibold"><span>{template.name}</span><span className={template.tier === 'free' ? 'template-tier-free' : 'template-tier-pro'}>{template.tier === 'free' ? t('free') : 'Pro'}</span></div>
              <p className="template-card-meta">{template.width} × {template.height}</p>
              <p className="template-card-description">{template.description}</p>
              <div className="template-card-actions">
                <button type="button" onClick={() => setPreview(template)}>{t('galleryPreview')}</button>
                <button type="button" disabled={disabled || !onDesignedApply} aria-label={t('galleryApply', { name: template.name })} onClick={event => { lastCard.current = event.currentTarget; onDesignedApply?.(template.id); }}>
                  {template.tier === 'pro' && !isProUnlocked ? <><Lock size={13} /> {t('galleryUnlock')}</> : t('galleryUse')}
                </button>
              </div>
            </div>
          </article>)}</div>
        </section>)}
      </div>
      <p className="template-gallery-note">{t('galleryPreservesImages')}</p>
    </div>
    {preview && <TemplatePreview template={preview} onClose={() => setPreview(null)} />}
  </dialog>;
  return typeof document === 'undefined' ? content : createPortal(content, document.body);
}
