import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Maximize2, SlidersHorizontal, Sparkles } from 'lucide-react';
import { PICKER_ORDER, PLATFORM_PRESETS, type PlatformIconKind, type PlatformPreset } from './platformPresets';

export interface PlatformSizePickerProps {
  activeAspectId: string;
  canvasSize: { width: number; height: number };
  autoSize: { width: number; height: number };
  customSize: { width: number; height: number };
  isTemplateActive: boolean;
  light?: boolean;
  onSelectPreset: (aspectId: string) => void;
  onApplyCustomSize: (size: { width: number; height: number }) => void;
}

export function PlatformIcon({ kind, className = 'w-4 h-4' }: { kind: PlatformIconKind; className?: string }) {
  switch (kind) {
    case 'auto':
      return <Maximize2 className={`${className} text-slate-400`} />;
    case 'x':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-[5px] bg-zinc-950 text-white border border-white/15 shrink-0`}>
          <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-current" aria-hidden="true">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </span>
      );
    case 'instagram':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-[5px] bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600 text-white shrink-0`}>
          <svg viewBox="0 0 24 24" className="w-3 h-3 fill-none stroke-current" strokeWidth="2.2" aria-hidden="true">
            <rect x="4" y="4" width="16" height="16" rx="4.5" />
            <circle cx="12" cy="12" r="3.6" />
            <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
          </svg>
        </span>
      );
    case 'story':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 p-[1.5px] shrink-0`}>
          <span className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-white/90" />
          </span>
        </span>
      );
    case 'facebook':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-full bg-[#1877F2] text-white font-black text-[11px] leading-none shrink-0`}>
          f
        </span>
      );
    case 'linkedin':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-[4px] bg-[#0A66C2] text-white font-extrabold text-[9.5px] leading-none tracking-tighter shrink-0`}>
          in
        </span>
      );
    case 'youtube':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-[4px] bg-[#FF0000] text-white shrink-0`}>
          <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-current" aria-hidden="true">
            <path d="M9.5 7.5v9l7-4.5z" />
          </svg>
        </span>
      );
    case 'appstore':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-[5px] bg-gradient-to-b from-sky-400 to-blue-600 text-white font-extrabold text-[10px] leading-none shrink-0`}>
          A
        </span>
      );
    case 'producthunt':
      return (
        <span className={`${className} inline-flex items-center justify-center rounded-full bg-[#DA552F] text-white font-black text-[10.5px] leading-none shrink-0`}>
          P
        </span>
      );
    default:
      return <SlidersHorizontal className={`${className} text-indigo-400`} />;
  }
}

export function PlatformSizePicker({
  activeAspectId,
  canvasSize,
  autoSize,
  customSize,
  isTemplateActive,
  light = false,
  onSelectPreset,
  onApplyCustomSize,
}: PlatformSizePickerProps) {
  const [open, setOpen] = useState(false);
  const [widthDraft, setWidthDraft] = useState(String(canvasSize.width));
  const [heightDraft, setHeightDraft] = useState(String(canvasSize.height));
  const [customError, setCustomError] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setWidthDraft(String(canvasSize.width));
    setHeightDraft(String(canvasSize.height));
    setCustomError('');
  }, [canvasSize.width, canvasSize.height, activeAspectId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const activePreset: PlatformPreset | undefined = PLATFORM_PRESETS.find(p => p.id === activeAspectId);
  const orderedPresets: PlatformPreset[] = PICKER_ORDER
    .map(id => PLATFORM_PRESETS.find(p => p.id === id))
    .filter((item): item is PlatformPreset => Boolean(item));

  const activeLabel =
    activeAspectId === 'custom'
      ? 'Custom'
      : activePreset?.label || 'Canvas';

  const activeIcon: PlatformIconKind =
    activeAspectId === 'custom' ? 'custom' : activePreset?.icon || 'auto';

  const handleSetCustom = (event: React.FormEvent) => {
    event.preventDefault();
    const w = Number(widthDraft);
    const h = Number(heightDraft);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 200 || h < 200 || w > 4000 || h > 4000) {
      setCustomError('Enter 200–4000 px for each side.');
      return;
    }
    setCustomError('');
    onApplyCustomSize({ width: Math.round(w), height: Math.round(h) });
    setOpen(false);
  };

  const triggerClasses = light
    ? 'bg-white/95 hover:bg-white text-slate-900 border-slate-300/90 shadow-sm'
    : 'bg-slate-900/90 hover:bg-slate-800/95 text-white border-white/15 shadow-lg shadow-black/30';

  const panelClasses = light
    ? 'bg-white border-slate-200/95 text-slate-900 shadow-2xl shadow-slate-900/15'
    : 'bg-[#12151f] border-white/15 text-slate-100 shadow-2xl shadow-black/60';

  return (
    <div ref={containerRef} data-platform-size-picker data-canvas-sizing className="relative inline-flex items-center gap-2 z-30 max-w-full min-w-0">
      <button
        type="button"
        data-platform-size-trigger
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen(prev => !prev)}
        className={`h-8 max-w-full min-w-0 px-2 sm:px-2.5 rounded-xl border backdrop-blur-md inline-flex items-center gap-1.5 sm:gap-2 text-xs font-semibold transition-all cursor-pointer active:scale-[0.98] ${triggerClasses}`}
        title="Choose platform canvas size"
      >
        <PlatformIcon kind={activeIcon} className="w-4 h-4 shrink-0" />
        <span className="truncate max-w-[68px] min-[390px]:max-w-[100px] sm:max-w-[130px]">{activeLabel}</span>
        <span className={`font-mono text-[10.5px] sm:text-[11px] tabular-nums shrink-0 whitespace-nowrap ${light ? 'text-slate-500' : 'text-slate-400'}`}>
          · {canvasSize.width} × {canvasSize.height}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${light ? 'text-slate-500' : 'text-slate-400'} ${open ? 'rotate-180' : ''}`} />
      </button>

      {isTemplateActive && (
        <span
          data-template-adaptive-badge
          className={`hidden min-[1400px]:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold border ${
            light
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
              : 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30'
          }`}
          title="Templates automatically reflow when switching platform sizes"
        >
          <Sparkles className="w-3 h-3" />
          <span>Auto-reflow</span>
        </span>
      )}

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            data-platform-size-menu
            role="listbox"
            aria-label="Platform canvas sizes"
            className={`absolute left-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] rounded-2xl border p-2 backdrop-blur-xl z-50 ${panelClasses}`}
          >
            <div className="max-h-[430px] overflow-y-auto space-y-0.5 pr-0.5">
              {orderedPresets.map(preset => {
                const isActive = activeAspectId === preset.id;
                const displayName = preset.label;
                const dimText = preset.id === 'auto' ? 'fits the image' : preset.desc.replace(/\s+/g, '');
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    data-platform-option={preset.id}
                    onClick={() => {
                      onSelectPreset(preset.id);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-all cursor-pointer ${
                      isActive
                        ? light
                          ? 'bg-indigo-600 text-white font-semibold shadow-sm'
                          : 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white font-semibold shadow-md shadow-indigo-500/20'
                        : light
                          ? 'text-slate-700 hover:bg-slate-100'
                          : 'text-slate-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <PlatformIcon kind={preset.icon} className="w-[18px] h-[18px]" />
                      <span className="truncate">{displayName}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive ? 'text-white/95' : light ? 'text-slate-400' : 'text-slate-400'
                        }`}
                      >
                        {preset.id === 'auto' ? `${dimText}` : dimText}
                      </span>
                      {isActive && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Inline Custom Dimensions */}
            <div className={`mt-2 pt-2.5 border-t ${light ? 'border-slate-200' : 'border-white/10'}`}>
              <form noValidate onSubmit={handleSetCustom} className="flex items-center gap-1.5">
                <input
                  aria-label="Custom canvas width"
                  type="number"
                  min={200}
                  max={4000}
                  step={1}
                  value={widthDraft}
                  onChange={e => setWidthDraft(e.target.value)}
                  className={`w-[76px] rounded-xl border px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                    light
                      ? 'bg-slate-50 border-slate-300 text-slate-900'
                      : 'bg-black/40 border-white/15 text-white'
                  }`}
                />
                <span className={`text-xs ${light ? 'text-slate-400' : 'text-slate-500'}`}>×</span>
                <input
                  aria-label="Custom canvas height"
                  type="number"
                  min={200}
                  max={4000}
                  step={1}
                  value={heightDraft}
                  onChange={e => setHeightDraft(e.target.value)}
                  className={`w-[76px] rounded-xl border px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                    light
                      ? 'bg-slate-50 border-slate-300 text-slate-900'
                      : 'bg-black/40 border-white/15 text-white'
                  }`}
                />
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold py-1.5 px-2.5 transition-colors cursor-pointer"
                >
                  Set
                </button>
              </form>
              {customError ? (
                <p role="alert" className="mt-1.5 text-[11px] text-rose-400">{customError}</p>
              ) : (
                <p className={`mt-1.5 text-[10.5px] ${light ? 'text-slate-500' : 'text-slate-400'}`}>
                  Custom, up to 4000px each side.{activeAspectId === 'auto' ? ` Auto: ${autoSize.width}×${autoSize.height}` : activeAspectId === 'custom' ? ` Active: ${customSize.width}×${customSize.height}` : ''}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
