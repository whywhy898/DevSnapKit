import { useI18n } from '../i18n/context';
import { DEFAULT_LOCALE } from '../i18n/config';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { ObjectFrame } from '../composition/types';
import './brand.css';
import { productCopy } from '../productCopy';

export type BrandPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
type Props = {
  logoDataUrl: string | null; logoOpacity: number; logoScale: number; logoPos: BrandPosition;
  logoError: string; isProcessingLogo: boolean; templateFrame?: ObjectFrame;
  qrUrl: string; qrDataUrl: string | null; qrScale: number; qrPos: BrandPosition;
  disabled?: boolean;
  onUploadLogo: (event: ChangeEvent<HTMLInputElement>) => void; onRemoveLogo: () => void;
  onLogoOpacity: (opacity: number) => void; onLogoScale: (scale: number) => void; onLogoPosition: (position: BrandPosition) => void;
  onTemplateLogoMove: (patch: Partial<ObjectFrame>) => void; onTemplateLogoReset: () => void;
  onQrUrl: (url: string) => void; onQrSize: (size: number) => void; onQrPosition: (position: BrandPosition) => void; onRemoveQr: () => void;
  onStart: () => void; onFinish: () => void;
};

/** Brand owns only the two existing free asset slots. Saved text lives in Text. */
export function BrandControls(props: Props) {
  const { locale, t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const frame = props.templateFrame;
  return <fieldset data-brand-controls className="brand-controls" disabled={props.disabled || props.isProcessingLogo}>
    <p className="brand-intro">{locale === DEFAULT_LOCALE ? productCopy.freeBrand : t('freeBranding')}</p>
    <section className="brand-section" aria-label={t('logoControls')}>
      <h3>{t('logo') + ' '}<span className="brand-free">{t('free')}</span></h3>
      <input ref={input} type="file" aria-label={t('logoFile')} accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={props.onUploadLogo} hidden disabled={props.isProcessingLogo} />
      {props.logoDataUrl ? <div className="brand-asset-row">
        <img src={props.logoDataUrl} alt={t('yourLogo')} className="brand-thumbnail" />
        <span>{t('customLogo')}<span className="brand-note">{t('pngSvgJpgOrWebp')}</span></span>
        <button type="button" aria-label={t('replaceLogo')} onClick={() => input.current?.click()} disabled={props.isProcessingLogo}>{t('replace')}</button>
      </div> : <button type="button" className="brand-upload" onClick={() => input.current?.click()} disabled={props.isProcessingLogo}>{t('uploadLogo')}</button>}
      <p className="brand-note">{t('transparentPngOrSvgRecommendedMaximum5Mb')}</p>
      {props.logoError && <p className="brand-error" role="alert">{props.logoError}</p>}
      {props.isProcessingLogo && <p className="brand-note" role="status">{t('preparingYourLogo')}</p>}
      {(props.logoDataUrl || frame) && <>
        <RangeField idPrefix="logo-size" label={t('logoSize')} caption={t('size')} value={props.logoScale} min={frame ? .5 : 3} max={frame ? 20 : 14} step={.1} onChange={props.onLogoScale} onStart={props.onStart} onFinish={props.onFinish} />
        {props.logoDataUrl && <RangeField idPrefix="logo-opacity" label={t('logoOpacity')} caption={t('opacity')} value={Math.round(props.logoOpacity * 100)} min={0} max={100} onChange={n => props.onLogoOpacity(n / 100)} onStart={props.onStart} onFinish={props.onFinish} />}
        {frame ? <div className="brand-field"><span>{t('position')}</span><div className="brand-nudge">
          {([['brandLeft', -.005, 0, '←'], ['brandUp', 0, -.005, '↑'], ['brandDown', 0, .005, '↓'], ['brandRight', .005, 0, '→']] as const).map(([name, x, y, glyph]) => <button key={name} type="button" aria-label={t('brandMoveLogo', { direction: t(name) })} onClick={() => props.onTemplateLogoMove({ centerX: frame.centerX + x, centerY: frame.centerY + y })}>{glyph}</button>)}
          <button type="button" className="brand-reset" onClick={props.onTemplateLogoReset}>{t('reset')}</button>
        </div></div> : <PositionField label={t('logoPosition')} value={props.logoPos} onChange={props.onLogoPosition} />}
      </>}
      {(props.logoDataUrl || props.logoError) && <button type="button" className="brand-remove" onClick={props.onRemoveLogo}>{t('removeCustomLogo')}</button>}
    </section>
    <section className="brand-section" aria-label={t('qrCodeControls')}>
      <h3>{t('qrCode') + ' '}<span className="brand-free">{t('free')}</span></h3>
      <label className="brand-url-label" htmlFor="brand-qr-url">{t('websiteUrl')}</label>
      <input id="brand-qr-url" aria-label={t('qrWebsiteUrl')} type="url" value={props.qrUrl} placeholder="https://yourproduct.com" onFocus={props.onStart} onChange={e => props.onQrUrl(e.target.value)} onBlur={props.onFinish} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <div className="brand-qr-preview">{props.qrDataUrl && <img src={props.qrDataUrl} alt={t('qrPreview')} />}<p className="brand-note">{t('enterAWebsiteUrlToGenerateAQr')}</p></div>
      {props.qrUrl.trim() && <>
        <RangeField idPrefix="qr-size" label={t('qrSize')} caption={t('size')} value={props.qrScale} min={5} max={16} onChange={props.onQrSize} onStart={props.onStart} onFinish={props.onFinish} />
        <PositionField label={t('qrPosition')} value={props.qrPos} onChange={props.onQrPosition} />
        <button type="button" className="brand-remove" onClick={props.onRemoveQr}>{t('removeQrCode')}</button>
      </>}
    </section>
  </fieldset>;
}

function RangeField({ idPrefix, label, caption, value, min, max, step = 1, onChange, onStart, onFinish }: { idPrefix: string; label: string; caption: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; onStart: () => void; onFinish: () => void }) {
  const { t } = useI18n();
  return <div className="brand-field"><label htmlFor={idPrefix}>{caption}</label><div className="brand-range">
    <input id={idPrefix} aria-label={t('brandSlider', { label })} type="range" min={min} max={max} step={step} value={value}
      onPointerDown={onStart} onPointerUp={onFinish} onPointerCancel={onFinish} onFocus={onStart} onBlur={onFinish}
      onKeyDown={onStart} onKeyUp={onFinish} onChange={e => onChange(Number(e.target.value))} />
    <BrandNumber label={t('brandPercent', { label })} value={Math.round(value * 100) / 100} min={min} max={max} step={step} onCommit={onChange} onStart={onStart} onFinish={onFinish} /><span className="brand-percent">%</span>
  </div></div>;
}

function PositionField({ label, value, onChange }: { label: string; value: BrandPosition; onChange: (n: BrandPosition) => void }) {
  const { locale, t } = useI18n();
  const positions = { 'top-left': 'brandTopLeft', 'top-right': 'brandTopRight', 'bottom-left': 'brandBottomLeft', 'bottom-right': 'brandBottomRight' } as const;
  return <div className="brand-field brand-position-field"><span>{t('position')}</span><div className="brand-positions" role="group" aria-label={label}>
    {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map(position => <button key={position} type="button" aria-label={t('brandSetPosition', { label, position: locale === DEFAULT_LOCALE ? position : t(positions[position]) })} aria-pressed={value === position} onClick={() => onChange(position)}>{t(positions[position])}</button>)}
  </div></div>;
}

function BrandNumber({ label, value, min, max, step, onCommit, onStart, onFinish }: { label: string; value: number; min: number; max: number; step: number; onCommit: (n: number) => void; onStart: () => void; onFinish: () => void }) {
  const [draft, setDraft] = useState(String(value));
  const cancelled = useRef(false);
  useEffect(() => setDraft(String(value)), [value]);
  return <input className="brand-number" aria-label={label} type="number" min={min} max={max} step={step} value={draft} onFocus={onStart}
    onChange={e => setDraft(e.target.value)} onBlur={() => {
      const n = Number(draft);
      if (!cancelled.current && draft.trim() && Number.isFinite(n)) onCommit(Math.min(max, Math.max(min, n)));
      cancelled.current = false; setDraft(String(value)); onFinish();
    }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); } }} />;
}
