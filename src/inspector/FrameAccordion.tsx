import type { ReactNode } from 'react';
import { useI18n } from '../i18n/context';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';

export function FrameAccordion({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return <details data-frame-advanced data-image-advanced className="inspector-frame-card">
    <summary className="inspector-frame-summary">
      <SlidersHorizontal size={16} aria-hidden="true" />
      <span>{t('advanced')}</span>
      <ChevronDown size={15} className="inspector-frame-chevron" aria-hidden="true" />
    </summary>
    <div className="inspector-advanced-content">{children}</div>
  </details>;
}
