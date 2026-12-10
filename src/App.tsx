import { useI18n } from './i18n/context';
import type { MessageKey } from './i18n/messages/en';
import { urlKitLayoutCopy } from './i18n/urlKitErrors';
import { DEFAULT_LOCALE, persistLocale, studioReturnQuery, SUPPORTED_LOCALES } from './i18n/config';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { flushSync } from 'react-dom';
import type { PrimaryMediaOrigin, TemplateContext } from './templates/types';
import { restoreTemplateLayout, releaseTemplateMediaRegion } from './templates/apply';
import { getTemplate } from './templates/catalog';
import { equalValues } from './editorHistory';
import { TemplateMenu } from './templates/TemplateMenu';
import { getSceneTemplate, isProductHuntGalleryEntry, openProductHuntGallerySlots, sceneExportDefaults, sceneTemplateId } from './templates/collection/scenes';
import { seoFunnelFromParams } from './seoEntry';
import { createHoneyComposition } from './composition/designedCatalog';
import { buildCuratedSnapshot, restoreCuratedLayout, resetCuratedStyles } from './templates/collection/apply';
import { adaptCuratedLayoutToCanvas } from './templates/collection/responsive';
import { isCuratedTemplateAvailable } from './templates/collection/catalog';
import { canApplyCuratedTemplate } from './templates/collection/access';
import type { CuratedTemplateId } from './templates/collection/types';
import type { CompositionDocument } from './composition/types';
import { createIndependentComposition, compositionFrame, moveCompositionObject, secondaryRequired, boxOutsideCanvas, reserveCompositionTextMargin } from './composition/document';
import { SelectionControls } from './inspector/SelectionControls';
import { ObjectControls } from './composition/ObjectControls';
import { AnnotationControls, AnnotationTools } from './composition/AnnotationControls';
import { addAnnotation, annotationEndpoints, clearAnnotations, deleteAnnotation, isAnnotation, moveAnnotationEndpoint, type AnnotationGesture } from './composition/annotations';
import { ElementPicker } from './inspector/ElementPicker';
import { inspectorTabFor } from './inspector/model';
import { BrandControls } from './inspector/BrandControls';
import { productCopy } from './productCopy';
import { proPricing } from '../shared/pricing';
import { ProPrice } from './ProPrice';
import { ProUpsellContent } from './ProUpsellContent';
import { templateLogo, resizeTemplateLogo, moveTemplateLogo } from './inspector/brandModel';
import { CompositionOverlay } from './composition/CompositionOverlay';
import { 
  Download, Copy, Upload, Check, Sliders, SlidersHorizontal,
  Lock, Zap, ShieldCheck, 
  CheckCircle2, RefreshCw, KeyRound,
  Layers, Trash2, Image as ImageIcon, Sparkles, Palette,
  ChevronDown, ArrowUpRight, Shuffle, Box, Compass,
  Smartphone, Laptop, Monitor, RotateCw, Plus, X,
  Wand2, Sun, Moon, Pipette, Flame, Grid,
  Globe, AppWindow, Square, FileText, Mail, Receipt,
    Undo2, Redo2, Keyboard, EyeOff, Type, MoreHorizontal, Maximize2, Minimize2
} from 'lucide-react';

const FRAME_LABELS: Partial<Record<WindowTheme, MessageKey>> = {
  none: 'frameBorderless', 'mac-dark': 'frameDark', 'mac-light': 'frameLight', 'phone-clay': 'frameClay', glass: 'frameGlass',
};
const FRAME_BADGES = { Default: 'frameDefault', Hot: 'frameHot', New: 'frameNew', Popular: 'framePopular' } as const;
const ANGLE_LABELS: Record<LayoutPreset, { name: MessageKey; subtitle: MessageKey }> = {
  flat: { name: 'angleFlatName', subtitle: 'angleFlatSubtitle' },
  'tilt-left': { name: 'angleTiltLeftName', subtitle: 'angleTiltLeftSubtitle' },
  'tilt-right': { name: 'angleTiltRightName', subtitle: 'angleTiltRightSubtitle' },
  dramatic: { name: 'angleDramaticName', subtitle: 'angleDramaticSubtitle' },
  float: { name: 'angleFloatName', subtitle: 'angleFloatSubtitle' },
  horizon: { name: 'angleHorizonName', subtitle: 'angleHorizonSubtitle' },
};

import { MOCKUP_PRESETS } from './templates';
import { GRADIENTS, PresetGradient } from './themes';
import { verifyLicenseWithServer, claimLicenseViaApi } from './license';
import { readPendingOrder, readConfirmedUnpaidOrder, markPendingOrderUnpaid, rememberPendingOrder, savePurchasedLicense, recoverCreemLicense, checkPendingCreemOrder, verifyCreemReturn } from './creemCheckout';
import { LegalModals, LegalModalType } from './LegalModals';
import { Modal } from './Modal';
import { trackEvent } from './telemetry';
import { 
  CornerStyle, CORNER_STYLES, CornerThumbnail,
  LayoutPreset, LAYOUT_PRESETS,
  CURATED_LAYOUT_PRESETS,
  SOLID_COLOR_PRESETS, PATTERN_PRESETS
} from './stylePresets';
import { WindowTheme } from './MockupUnit';
import { DuoThumbnail, DuoLayoutType } from './DuoThumbnail';
import { useEditorHistory, EditorSnapshot } from './useHistory';
import { CanvasStage, SceneSize } from './CanvasLayout';
import { MockupArtwork, type MockupArtworkProps } from './MockupArtwork';
import { exportMockup, freezeArtworkProps, prepareMockupExport, exportTargetLabel } from './export/exportMockup';
import { buildZipBlob } from './export/zip';
import { LAUNCH_PACK_PRESETS, PLATFORM_PRESETS } from './platformPresets';
import { PlatformIcon, PlatformSizePicker, platformLabel } from './PlatformSizePicker';
import { ArtworkTasks, readArtworkFile, decodeArtworkImage } from './export/artworkTasks';
import { stableArtworkLayout } from './export/prepareArtworkExport';
import { PosterEditor } from './poster/PosterEditor';
import { emptyTextDocument, validateText } from './text/document';
import { useCanvasTextEditor } from './text/useCanvasTextEditor';
import { CanvasTextOverlay } from './text/CanvasTextOverlay';
import { TextControls } from './text/TextControls';
import { getCanonicalDimensions } from './canvasDimensions';
import { useTextLayoutValidation, type CanvasSizingAction } from './text/useTextLayoutValidation';
import { FromUrlModal } from './urlToKit/FromUrlModal';
import { AiLaunchIcon } from './urlToKit/AiLaunchIcon';
import { fetchUrlKitConfig } from './urlToKit/client';
import { buildUrlKitSnapshot, URL_KIT_STYLE_OPTIONS } from './urlToKit/applyDraft';
import type { UrlKitConfig, UrlKitDraft, UrlKitStylePreset } from './urlToKit/types';
import { useMobileStudioSheet } from './hooks/useMobileStudioSheet';

// Helper to get true outer rendered DOM dimensions of canvas node (including padding/border)
function getCanvasRenderedDimensions(el: HTMLElement | null): { width: number; height: number } {
  if (!el) return { width: 960, height: 600 };
  const rect = el.getBoundingClientRect();
  const w = Math.round(el.offsetWidth || el.clientWidth || rect.width || 960);
  const h = Math.round(el.offsetHeight || el.clientHeight || rect.height || 600);
  return { width: Math.max(1, w), height: Math.max(1, h) };
}

// Nominal canvas dimensions live in the shared pure canvasDimensions helper.

// Aspect Ratios
interface AspectOption {
  id: string;
  label: string;
  shortLabel?: string;
  desc: string;
  styleClass: string;
}
interface FrozenMockupExport {
  artwork: MockupArtworkProps;
  auto: SceneSize;
  custom: SceneSize;
  aspect: AspectOption;
  batch: AspectOption[];
  scale: number;
  format: 'png' | 'webp' | 'jpeg';
  parent: HTMLElement;
}

const ASPECT_RATIOS: AspectOption[] = PLATFORM_PRESETS.map(preset => ({
  id: preset.id,
  label: preset.label,
  shortLabel: preset.shortLabel,
  desc: preset.desc,
  styleClass: '',
}));

const DEVICE_FRAME_OPTIONS: ReadonlyArray<{
  id: WindowTheme;
  label: string;
  icon: typeof Square;
  badge: string;
}> = [
  { id: 'none', label: 'Borderless', icon: Square, badge: 'Default' },
  { id: 'macbook', label: 'MacBook Pro', icon: Laptop, badge: 'Hot' },
  { id: 'studio-display', label: 'Studio Display', icon: Monitor, badge: 'New' },
  { id: 'iphone-17', label: 'iPhone 17 Pro', icon: Smartphone, badge: 'Popular' },
  { id: 'browser', label: 'Safari Browser', icon: Globe, badge: '' },
  { id: 'mac-dark', label: 'macOS Dark', icon: AppWindow, badge: '' },
  { id: 'mac-light', label: 'macOS Light', icon: AppWindow, badge: '' },
  { id: 'phone-clay', label: 'Clay Phone', icon: Smartphone, badge: '' },
  { id: 'glass', label: 'Glass Window', icon: AppWindow, badge: '' },
];

function customAspect(size: SceneSize): AspectOption {
  return { id: 'custom', label: 'Custom', shortLabel: 'Custom', desc: `${size.width} × ${size.height}`, styleClass: '' };
}

// Helper: compute mini background class and inline styles matching canvas
function getMiniBgClassAndStyle(
  bgType: string,
  gradient: PresetGradient,
  solidColor: string,
  isCustomGradient: boolean,
  customGradColor1: string,
  customGradColor2: string,
  customGradAngle: number,
  selectedPattern: string
): { className: string; style: React.CSSProperties } {
  if (bgType === 'solid') {
    return { className: '', style: { backgroundColor: solidColor } };
  }
  if (bgType === 'image') {
    return { className: 'bg-slate-900', style: {} };
  }
  if (bgType === 'gradient') {
    if (isCustomGradient) {
      return {
        className: '',
        style: {
          backgroundImage: `linear-gradient(${customGradAngle}deg, ${customGradColor1}, ${customGradColor2})`,
        },
      };
    }
    return { className: gradient.className || '', style: {} };
  }
  if (bgType === 'pattern') {
    if (selectedPattern === 'dots') {
      return {
        className: 'bg-slate-950 bg-[radial-gradient(rgba(255,255,255,0.4)_1.5px,transparent_1.5px)] [background-size:8px_8px]',
        style: {},
      };
    }
    if (selectedPattern === 'grid') {
      return {
        className: 'bg-slate-950 bg-[linear-gradient(to_right,rgba(255,255,255,0.15)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.15)_1px,transparent_1px)] [background-size:10px_10px]',
        style: {},
      };
    }
    if (selectedPattern === 'spotlight') {
      return {
        className: 'bg-[#0a0c14] bg-[radial-gradient(ellipse_80%_80%_at_50%_0%,rgba(120,119,198,0.7),transparent)]',
        style: {},
      };
    }
    return {
      className: 'bg-[#060814] bg-[radial-gradient(circle_at_20%_20%,rgba(99,102,241,0.6)_0%,transparent_50%),radial-gradient(circle_at_80%_80%,rgba(236,72,153,0.5)_0%,transparent_50%)]',
      style: {},
    };
  }
  // transparent
  return {
    className: 'bg-slate-950 bg-[radial-gradient(#475569_1px,transparent_1px)] [background-size:6px_6px]',
    style: {},
  };
}

// Helper: accurate CSS 3D transform for mini thumbnail cards
function get3DTransformForPreset(preset: LayoutPreset): string {
  switch (preset) {
    case 'tilt-left':
      return 'perspective(180px) rotateY(-14deg) rotateX(8deg) rotateZ(-3deg) scale(0.92)';
    case 'tilt-right':
      return 'perspective(180px) rotateY(14deg) rotateX(8deg) rotateZ(3deg) scale(0.92)';
    case 'dramatic':
      return 'perspective(150px) rotateY(-18deg) rotateX(13deg) rotateZ(-6deg) scale(0.88)';
    case 'float':
      return 'perspective(170px) rotateX(-16deg) translateY(-4px) scale(0.90)';
    case 'horizon':
      return 'perspective(140px) rotateX(26deg) scale(0.88)';
    case 'flat':
    default:
      return 'none';
  }
}

// Live 3D perspective preview in the inspector.
const Live3DPerspectiveCard: React.FC<{
  presetId: LayoutPreset;
  name: string;
  subtitle?: string;
  imageSrc: string;
  secondarySrc?: string;
  layoutMode?: 'single' | 'duo';
  duoLayout?: DuoLayoutType;
  bgType: 'gradient' | 'solid' | 'pattern' | 'transparent' | 'image';
  gradient: PresetGradient;
  solidColor: string;
  isCustomGradient: boolean;
  customGradColor1: string;
  customGradColor2: string;
  customGradAngle: number;
  selectedPattern: string;
  isActive: boolean;
  onClick: () => void;
}> = ({
  presetId,
  name,
  subtitle,
  imageSrc,
  secondarySrc,
  layoutMode = 'single',
  duoLayout = 'side',
  bgType,
  gradient,
  solidColor,
  isCustomGradient,
  customGradColor1,
  customGradColor2,
  customGradAngle,
  selectedPattern,
  isActive,
  onClick,
}) => {
  const bgData = getMiniBgClassAndStyle(
    bgType,
    gradient,
    solidColor,
    isCustomGradient,
    customGradColor1,
    customGradColor2,
    customGradAngle,
    selectedPattern
  );

  const transform3D = get3DTransformForPreset(presetId);

  return (
    <button
      onClick={onClick}
      aria-pressed={isActive}
      className={`angle-option group relative flex flex-col items-center w-full rounded-xl border transition-all cursor-pointer active:scale-[0.98] p-2 ${
        isActive
          ? 'bg-[#eef2ff] border-indigo-300 ring-1 ring-indigo-300 dark:bg-[#242746] dark:border-indigo-500/50 dark:ring-indigo-500/30 shadow-md'
          : 'bg-[#f8fafc] border-slate-200/80 hover:border-slate-300 hover:bg-slate-200/60 dark:bg-[#151726] dark:border-white/[0.08] dark:hover:border-white/20 dark:hover:bg-[#1e2136]'
      }`}
      title={subtitle ? `${name} — ${subtitle}` : name}
    >
      {isActive && <span className="angle-selected-mark" aria-hidden="true"><Check size={12} /></span>}
      {/* 3D Mini Viewport */}
      <div
        className={`w-full aspect-[16/10] rounded-lg overflow-hidden flex items-center justify-center p-2 relative preserve-3d border border-white/10 ${bgData.className} group-hover:scale-[1.02] transition-transform duration-200`}
        style={bgData.style}
      >
        {layoutMode === 'duo' && secondarySrc ? (
          /* Dual-Image Mockup in 3D Angle */
          <div
            className="w-[86%] aspect-[16/10] transition-all duration-200 pointer-events-none select-none relative flex items-center justify-center"
            style={{
              transform: transform3D,
              filter: isActive
                ? 'drop-shadow(0 10px 20px rgba(0,0,0,0.65)) drop-shadow(0 0 6px rgba(255,255,255,0.25))'
                : 'drop-shadow(0 6px 14px rgba(0,0,0,0.5))',
            }}
          >
            {duoLayout === 'side' && (
              <div className="w-full h-full flex items-center justify-center gap-1.5 p-0.5">
                <div className="w-[48%] h-[82%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                  <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
                <div className="w-[48%] h-[82%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                  <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
              </div>
            )}
            {duoLayout === 'stack' && (
              <div className="relative w-full h-full flex items-center justify-center">
                <div className="absolute w-[58%] h-[74%] -translate-x-2 -translate-y-1 rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 z-10">
                  <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
                <div className="absolute w-[52%] h-[68%] translate-x-2 translate-y-1.5 rotate-2 rounded-[2px] overflow-hidden shadow-lg border border-white/30 bg-black/90 z-20">
                  <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
              </div>
            )}
            {duoLayout === 'hero' && (
              <div className="w-full h-full flex items-center justify-center gap-1.5 p-0.5">
                <div className="w-[60%] h-[84%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                  <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
                <div className="w-[36%] h-[58%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                  <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
              </div>
            )}
            {duoLayout === 'vertical' && (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-0.5">
                <div className="w-[84%] h-[44%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                  <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
                <div className="w-[84%] h-[44%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                  <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Single Screenshot in 3D Angle */
          <div
            className="w-[76%] aspect-[16/10] rounded-[3px] overflow-hidden shadow-lg border border-white/20 bg-black/90 transition-all duration-200 pointer-events-none select-none relative"
            style={{
              transform: transform3D,
              boxShadow: isActive
                ? '0 10px 24px -2px rgba(0,0,0,0.65), 0 0 10px rgba(255,255,255,0.2)'
                : '0 6px 16px -2px rgba(0,0,0,0.5)',
            }}
          >
            <img
              src={imageSrc}
              alt=""
              className="w-full h-full object-cover object-top block"
              loading="lazy"
            />
            {/* Glass reflection sheen */}
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
          </div>
        )}
      </div>

      {/* Preset Title */}
      <div className={`w-full mt-1.5 text-center px-1 text-[11px] font-medium truncate ${
        isActive 
          ? 'text-indigo-950 dark:text-white font-semibold' 
          : 'text-slate-800 dark:text-white/80 group-hover:text-slate-950 dark:group-hover:text-white'
      }`}>
        {name}
      </div>

      {/* Preset Subtitle (Inspector only) */}
      {subtitle && (
        <div className="w-full text-center px-1 text-[10px] text-slate-600 dark:text-white/50 truncate -mt-0.5 mb-0.5">
          {subtitle}
        </div>
      )}
    </button>
  );
};

// Mini Visual Preview Thumbnail for Curated Compositions (Live Synchronized)
const CuratedThumbnail: React.FC<{
  id: string;
  imageSrc: string;
  secondarySrc?: string;
  layoutMode?: 'single' | 'duo';
  duoLayout?: DuoLayoutType;
  bgType: 'gradient' | 'solid' | 'pattern' | 'transparent' | 'image';
  gradient: PresetGradient;
  solidColor: string;
  isCustomGradient: boolean;
  customGradColor1: string;
  customGradColor2: string;
  customGradAngle: number;
  selectedPattern: string;
}> = ({
  id,
  imageSrc,
  secondarySrc,
  layoutMode = 'single',
  duoLayout = 'side',
  bgType,
  gradient,
  solidColor,
  isCustomGradient,
  customGradColor1,
  customGradColor2,
  customGradAngle,
  selectedPattern,
}) => {
  const bgData = getMiniBgClassAndStyle(
    bgType,
    gradient,
    solidColor,
    isCustomGradient,
    customGradColor1,
    customGradColor2,
    customGradAngle,
    selectedPattern
  );

  let transform = 'none';
  if (id === 'isometric-left') {
    transform = 'perspective(180px) rotateY(-14deg) rotateX(8deg) rotateZ(-3deg) scale(0.92)';
  } else if (id === 'isometric-right') {
    transform = 'perspective(180px) rotateY(14deg) rotateX(8deg) rotateZ(3deg) scale(0.92)';
  } else if (id === 'action-skew' || id === 'dynamic-skew') {
    transform = 'perspective(150px) rotateY(-18deg) rotateX(13deg) rotateZ(-6deg) scale(0.88)';
  } else if (id === 'floating-studio') {
    transform = 'perspective(170px) rotateX(-16deg) translateY(-4px) scale(0.90)';
  } else if (id === 'minimal-gallery' || id === 'editorial-clean') {
    transform = 'perspective(140px) rotateX(26deg) scale(0.88)';
  }

  return (
    <div
      className={`w-full aspect-[16/10] rounded-lg overflow-hidden flex items-center justify-center p-2 relative preserve-3d border border-white/10 ${bgData.className}`}
      style={bgData.style}
    >
      {layoutMode === 'duo' && secondarySrc ? (
        /* Dual-Image Mockup in Curated 3D Angle */
        <div
          className="w-[86%] aspect-[16/10] transition-all duration-200 pointer-events-none select-none relative flex items-center justify-center"
          style={{
            transform,
            filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.5))',
          }}
        >
          {duoLayout === 'side' && (
            <div className="w-full h-full flex items-center justify-center gap-1.5 p-0.5">
              <div className="w-[48%] h-[82%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
              <div className="w-[48%] h-[82%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
            </div>
          )}
          {duoLayout === 'stack' && (
            <div className="relative w-full h-full flex items-center justify-center">
              <div className="absolute w-[58%] h-[74%] -translate-x-2 -translate-y-1 rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 z-10">
                <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
              <div className="absolute w-[52%] h-[68%] translate-x-2 translate-y-1.5 rotate-2 rounded-[2px] overflow-hidden shadow-lg border border-white/30 bg-black/90 z-20">
                <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
            </div>
          )}
          {duoLayout === 'hero' && (
            <div className="w-full h-full flex items-center justify-center gap-1.5 p-0.5">
              <div className="w-[60%] h-[84%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
              <div className="w-[36%] h-[58%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
            </div>
          )}
          {duoLayout === 'vertical' && (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-0.5">
              <div className="w-[84%] h-[44%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                <img src={imageSrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
              <div className="w-[84%] h-[44%] rounded-[2px] overflow-hidden shadow-md border border-white/20 bg-black/90 relative">
                <img src={secondarySrc} alt="" className="w-full h-full object-cover object-top block" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Single Screenshot in Curated 3D Angle */
        <div
          className="w-[76%] aspect-[16/10] rounded-[3px] overflow-hidden shadow-lg border border-white/20 bg-black/90 transition-transform duration-200 relative"
          style={{
            transform,
            boxShadow: '0 6px 14px -2px rgba(0,0,0,0.5)',
          }}
        >
          <img
            src={imageSrc}
            alt=""
            className="w-full h-full object-cover object-top block select-none pointer-events-none"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-transparent pointer-events-none" />
        </div>
      )}
    </div>
  );
};

export default function App() {
  const { locale, setLocale, isLoadingLocale, t } = useI18n();
  const describeFrame = (id: WindowTheme, label: string) => {
    const key = FRAME_LABELS[id];
    return key ? t(key) : label;
  };
  const describeAngle = (id: LayoutPreset, name: string, subtitle: string) => {
    const keys = ANGLE_LABELS[id];
    return keys ? { name: t(keys.name), subtitle: t(keys.subtitle) } : { name, subtitle };
  };
  // Entry presets are read once; subsequent user edits and history own the state.
  const [entryParams] = useState(() => new URLSearchParams(window.location.search));
  const [seoFunnel] = useState(() => seoFunnelFromParams(entryParams, document.referrer, window.location.origin));
  const entrySceneApplied = useRef(false);
  const [entrySceneSettled, setEntrySceneSettled] = useState(() => !sceneTemplateId(entryParams));
  const [holdSeoPrompt, setHoldSeoPrompt] = useState(true);
  const pendingImageOnce = useRef<Promise<void> | null>(null);
  // A clean, borderless product screenshot demonstrates the editor on first load.
  const initialPreset = MOCKUP_PRESETS.find(p => p.id === 'workspace') || MOCKUP_PRESETS[0];
  const [selectedPreset, setSelectedPreset] = useState<string>(initialPreset.id);
  const [imageSrc, setImageSrc] = useState<string>(initialPreset.svgDataUri);
  const [imageName, setImageName] = useState<string>('folio-workspace.svg');
  const [templateContext, setTemplateContext] = useState<TemplateContext | null>(null);
  const [compositionDocument, setCompositionDocument] = useState<CompositionDocument | null>(null);
  const [secondaryMediaOrigin, setSecondaryMediaOrigin] = useState<PrimaryMediaOrigin>({ kind: 'unknown' });
  const [selectedObject, setSelectedObject] = useState<string | null>(null);
  const compositionEdit = useRef<{ base: EditorSnapshot; document: CompositionDocument } | null>(null);
  const compositionGesture = useRef<{ id: string; x: number; y: number; scale: number; resize: AnnotationGesture; base: EditorSnapshot; document: CompositionDocument; latest: CompositionDocument } | null>(null);
  const [primaryMediaOrigin, setPrimaryMediaOrigin] = useState<PrimaryMediaOrigin>({ kind: 'builtin', sampleId: initialPreset.id });
  const applyingTemplate = useRef(false);
  const [preparingTemplate, setPreparingTemplate] = useState(false);
  const [, setImageNaturalSize] = useState<{ width: number; height: number }>({ width: 820, height: 480 });

  // Styling Customizations
  const [gradient, setGradient] = useState<PresetGradient>(GRADIENTS[0]);
  const [aspectRatio, setAspectRatio] = useState<AspectOption>(() =>
    ['og', 'twitter'].includes(entryParams.get('aspect') || '') ? ASPECT_RATIOS[1] : ASPECT_RATIOS[0]);
  const [customCanvasSize, setCustomCanvasSize] = useState<SceneSize>({ width: 1500, height: 900 });
  const [dimensionDraft, setDimensionDraft] = useState({ width: '1500', height: '900' });
  const [dimensionError, setDimensionError] = useState('');
  const aspectOptions = useMemo(() => [...ASPECT_RATIOS, customAspect(customCanvasSize)], [customCanvasSize]);
  const [naturalSceneSize, setNaturalSceneSize] = useState<SceneSize>({ width: 1024, height: 600 });
  const autoCanvasHold = useRef<{ size: SceneSize; image: string; secondary: string | null; theme: WindowTheme; mode: 'single' | 'duo'; duo: DuoLayoutType; hidden: boolean; padding: number } | null>(null);
  const handleNaturalSceneSize = useCallback((size: SceneSize) => {
    if (frozenArtwork.current) return;
    setNaturalSceneSize(prev => prev.width === size.width && prev.height === size.height ? prev : size);
  }, []);
  const [windowTheme, setWindowTheme] = useState<WindowTheme>('none');
  const [windowTitle, setWindowTitle] = useState<string>(initialPreset.title);
  const [padding, setPadding] = useState<number>(88);
  const [roundedCorners, setRoundedCorners] = useState<number>(14);
  const [shadowLevel, setShadowLevel] = useState<'none' | 'soft' | 'dramatic' | '3d'>('dramatic');
  const [shadowOpacity, setShadowOpacity] = useState<number>(75); // 0 to 100%
  
  // 3D Layout & Corner Styles (from Shots.so inspiration)
  const [activeCuratedLayout, setActiveCuratedLayout] = useState<string>('center-hero');
  const [cornerStyle, setCornerStyle] = useState<CornerStyle>('default');
  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>('flat');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  // Dual-Image State (v2 Specification)
  const [secondarySrc, setSecondarySrc] = useState<string | null>(null);
  const [secondaryName, setSecondaryName] = useState<string>('');
  const [layoutMode, setLayoutMode] = useState<'single' | 'duo'>(() => entryParams.get('mode') === 'duo' ? 'duo' : 'single');
  const [studioMode] = useState<'mockup' | 'poster'>(() => entryParams.get('mode') === 'poster' ? 'poster' : 'mockup');
  const [duoLayout, setDuoLayout] = useState<DuoLayoutType>('side');
  const [isSlot2Dragging, setIsSlot2Dragging] = useState<boolean>(false);
  const secondaryFileInputRef = useRef<HTMLInputElement>(null);

  // Background Types Expansion (Gradient, Solid, Transparent, Pattern, Image)
  const [bgType, setBgType] = useState<'gradient' | 'solid' | 'transparent' | 'pattern' | 'image'>('gradient');
  const [solidColor, setSolidColor] = useState<string>('#0b0f19');
  const [isCustomGradient, setIsCustomGradient] = useState<boolean>(false);
  const [customGradColor1, setCustomGradColor1] = useState<string>('#6366f1');
  const [customGradColor2, setCustomGradColor2] = useState<string>('#ec4899');
  const [customGradAngle, setCustomGradAngle] = useState<number>(135);
  const [selectedPattern, setSelectedPattern] = useState<'dots' | 'grid' | 'spotlight' | 'aurora'>('dots');

  // Custom Background Image State (F3)
  const [bgImageSrc, setBgImageSrc] = useState<string | null>(null);
  const [bgImageBlur, setBgImageBlur] = useState<number>(0);
  const [bgImageOpacity, setBgImageOpacity] = useState<number>(100);
  const [bgImageFit, setBgImageFit] = useState<'cover' | 'contain'>('cover');
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  // Hide Mockup State (F4)
  const [hideMockup, setHideMockup] = useState<boolean>(false);

  // Shots-aligned Mockup Zoom & Pan State (Camera Dolly: 75% to 400%)
  const [mockupZoom, setMockupZoom] = useState<number>(100);
  const [mockupOffsetX, setMockupOffsetX] = useState<number>(0);
  const [mockupOffsetY, setMockupOffsetY] = useState<number>(0);

  // Slot 1 In-Frame Image Fit & Pan State (Crop & Focus: 50% to 300%)
  const [imageZoom, setImageZoom] = useState<number>(100);
  const [imageOffsetX, setImageOffsetX] = useState<number>(0);
  const [imageOffsetY, setImageOffsetY] = useState<number>(0);

  // Theme Mode (Default 'light', user toggleable to 'dark')
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('shotcraft_theme_mode');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light'; // Default to Light theme as requested
  });

  useEffect(() => {
    try {
      localStorage.setItem('shotcraft_theme_mode', themeMode);
      if (themeMode === 'light') {
        document.documentElement.classList.add('theme-light');
        document.documentElement.classList.remove('theme-dark', 'dark');
        document.body.classList.add('theme-light');
        document.body.classList.remove('theme-dark', 'dark');
      } else {
        document.documentElement.classList.add('theme-dark', 'dark');
        document.documentElement.classList.remove('theme-light');
        document.body.classList.add('theme-dark', 'dark');
        document.body.classList.remove('theme-light');
      }
    } catch (e) {
      console.error(e);
    }
  }, [themeMode]);

  // Modals & UI toggles (F2 / F6)
  const [showShortcutsModal, setShowShortcutsModal] = useState<boolean>(false);

  // Slot 1 In-Frame Image Fit Style computation (In-Screen Crop & Pan)
  const imageFitStyle: React.CSSProperties = (imageZoom !== 100 || imageOffsetX !== 0 || imageOffsetY !== 0) ? {
    transform: `scale(${imageZoom / 100}) translate(${imageOffsetX}%, ${imageOffsetY}%)`,
    transformOrigin: 'center center',
  } : {};
  const zoomStyle = imageFitStyle; // Backward compatibility alias

  // VFX Optical Lighting & Film Noise (Shots.so Aesthetic)
  const [vfxNoise, setVfxNoise] = useState<boolean>(false);
  const [vfxNoiseOpacity, setVfxNoiseOpacity] = useState<number>(8); // 0 to 20%
  const [vfxGlow, setVfxGlow] = useState<boolean>(true);
  const [vfxGlowColor, setVfxGlowColor] = useState<string>('#6366f1');
  const [vfxGlowOpacity, setVfxGlowOpacity] = useState<number>(30); // 0 to 80%

  // Preserve existing text badges as free legacy content in Text.
  const [customBrandWatermark, setCustomBrandWatermark] = useState<string>('');
  const [editingLegacyBrandText, setEditingLegacyBrandText] = useState(false);

  // Free dedicated logo slot.
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoPos, setLogoPos] = useState<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'>('bottom-right');
  const [logoScale, setLogoScale] = useState<number>(7); // % of canvas height (3 to 14)
  const [logoOpacity, setLogoOpacity] = useState<number>(1);
  const [logoError, setLogoError] = useState<string>('');
  const [isProcessingLogo, setIsProcessingLogo] = useState<boolean>(false);
  const logoUploadRequested = useRef(false);
  const logoRequestSerial = useRef(0);
  const brandTransaction = useRef<{ latest: EditorSnapshot } | null>(null);

  // Free static QR code slot.
  const [qrUrl, setQrUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrPos, setQrPos] = useState<'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'>('bottom-left');
  const [qrScale, setQrScale] = useState<number>(9); // % of canvas height (5 to 16)

  // Pro Feature 3: Batch Multi-Size Export State
  const [selectedBatchAspects, setSelectedBatchAspects] = useState<string[]>(['og', '16-9', '4-3', '1-1']);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);

  // Export Settings (Resolution & Format)
  const [exportScale, setExportScale] = useState<number>(2); // 1 = 1x, 2 = 2x HD, 4 = 4K Ultra HD
  const activeSceneId = getSceneTemplate(templateContext?.id ?? '')?.blueprint.id;
  const sceneExport = sceneExportDefaults(activeSceneId);
  useEffect(() => {
    setExportScale(sceneExportDefaults(activeSceneId).scale);
  }, [activeSceneId]);
  const [exportFormat, setExportFormat] = useState<'png' | 'webp' | 'jpeg'>('png');
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const [showDemoTemplatesMenu, setShowDemoTemplatesMenu] = useState<boolean>(false);

  // Interactive UI States
  const [sidebarTab, setSidebarTab] = useState<'style' | 'background' | 'text' | 'brand' | 'export'>(() => entryParams.get('tool') === 'text' && seoFunnel !== 'text' ? 'text' : 'style');
  const [anglesOpen, setAnglesOpen] = useState(true);
  const [deviceStylesOpen, setDeviceStylesOpen] = useState<boolean>(false);
  const [elementSection, setElementSection] = useState<'text' | 'buttons' | 'decor' | 'annotations'>('text');
  const [copied, setCopied] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [showProModal, setShowProModal] = useState<boolean>(false);
  const [showClaimModal, setShowClaimModal] = useState<boolean>(false);
  const [claimModalTab, setClaimModalTab] = useState<'key' | 'claim'>('key');
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);
  const [activeLegalModal, setActiveLegalModal] = useState<LegalModalType>(null);

  // Pro & License State
  const [isProUnlocked, setIsProUnlocked] = useState<boolean>(false);
  const templateAccess = useRef(isProUnlocked);
  templateAccess.current = isProUnlocked;
  const templateRequest = useRef(0);
  const dismissTemplateGallery = () => {
    templateRequest.current++;
    applyingTemplate.current = false;
    setPreparingTemplate(false);
    setShowDemoTemplatesMenu(false);
  };
  const [proLicenseInput, setProLicenseInput] = useState<string>('');
  const [licenseError, setLicenseError] = useState<string>('');
  const [isVerifyingKey, setIsVerifyingKey] = useState<boolean>(false);
  const [claimOrderId, setClaimOrderId] = useState<string>('');
  const [claimError, setClaimError] = useState<string>('');
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [purchasedLicenseKey, setPurchasedLicenseKey] = useState<string>('');
  const [keyCopied, setKeyCopied] = useState<boolean>(false);
  const [urlKitConfig, setUrlKitConfig] = useState<UrlKitConfig | null>(null);
  const [showFromUrlModal, setShowFromUrlModal] = useState<boolean>(false);
  const [prefilledUrlKitUrl, setPrefilledUrlKitUrl] = useState<string>('');
  const [autoStartUrlKit, setAutoStartUrlKit] = useState<boolean>(false);
  const [isCheckingSavedLicense, setIsCheckingSavedLicense] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('devsnapkit_license_key'));
    } catch {
      return false;
    }
  });
  const pendingFromUrlRef = useRef<string>('');
  const urlKitRequestSerial = useRef(0);
  const urlKitBaselineRef = useRef<EditorSnapshot | null>(null);
  const [urlKitAppliedNotice, setUrlKitAppliedNotice] = useState<{ active: boolean; replaced: boolean; degraded: boolean; label?: string }>({
    active: false,
    replaced: false,
    degraded: false,
  });
  const [lastUrlKitDraft, setLastUrlKitDraft] = useState<UrlKitDraft | null>(null);

  useEffect(() => {
    try {
      const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      const hashParams = new URLSearchParams(hashRaw);
      const queryParams = new URLSearchParams(window.location.search);
      const rawFromUrl = (hashParams.get('from_url') || queryParams.get('from_url') || '').trim();
      if (rawFromUrl) {
        pendingFromUrlRef.current = rawFromUrl;
        hashParams.delete('from_url');
        queryParams.delete('from_url');
        const nextQuery = queryParams.toString();
        const nextHash = hashParams.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${nextHash ? `#${nextHash}` : ''}`
        );
      }
    } catch {}
    const controller = new AbortController();
    void fetchUrlKitConfig(controller.signal).then(cfg => {
      if (controller.signal.aborted) return;
      setUrlKitConfig(cfg);
      if (cfg.enabled && pendingFromUrlRef.current) {
        const queuedUrl = pendingFromUrlRef.current;
        pendingFromUrlRef.current = '';
        setPrefilledUrlKitUrl(queuedUrl);
        setAutoStartUrlKit(true);
        setShowFromUrlModal(true);
      }
    });
    return () => controller.abort();
  }, []);


  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const checkoutPopupRef = useRef<Window | null>(null);
  const [isCapturingPayment, setIsCapturingPayment] = useState<boolean>(false);
  const [isStartingCheckout, setIsStartingCheckout] = useState<boolean>(false);
  const [isCheckoutWindowActive, setIsCheckoutWindowActive] = useState(false);
  const [fallbackCheckoutUrl, setFallbackCheckoutUrl] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [showPaymentDiscardedNotice, setShowPaymentDiscardedNotice] = useState(false);
  const paymentNoticeSession = useRef(0);
  const [pendingCreemOrder, setPendingCreemOrder] = useState(readPendingOrder);
  const [confirmedUnpaidOrderId, setConfirmedUnpaidOrderId] = useState(readConfirmedUnpaidOrder);
  const [pendingCreemReturnOrderId, setPendingCreemReturnOrderId] = useState('');
  const [paymentRecoveryAttempt, setPaymentRecoveryAttempt] = useState(0);
  const [pendingPaymentAction, setPendingPaymentAction] = useState<'return' | 'recover' | 'discard' | null>(null);
  const purchaseCompleted = useRef(false);
  const [canvasDomSize, setCanvasDomSize] = useState<{ width: number; height: number }>({ width: 960, height: 600 });

  // Snapshot for History (Undo / Redo - F1)
  const [textDocument, setTextDocument] = useState(emptyTextDocument);
  const [textError, setTextError] = useState('');
  const exportLock = useRef(false);
  const exportAdmissionError = useRef('');
  const capturedPointers = useRef(new Map<number, HTMLElement>());
  const frozenArtwork = useRef<MockupArtworkProps | null>(null);
  const [assetBusy, setAssetBusy] = useState(false);
  const artworkTasks = useRef<ArtworkTasks>();
  const artworkErrorLocale = useRef({ locale, t });
  artworkErrorLocale.current = { locale, t };
  artworkTasks.current ??= new ArtworkTasks(message => {
    const current = artworkErrorLocale.current;
    setTextError(current.locale === DEFAULT_LOCALE ? message : current.t('artworkCouldNotBePreparedPleaseTryAgain'));
  }, setAssetBusy);
  const latestExportInputs = useRef<{ artwork: MockupArtworkProps; snapshot: EditorSnapshot; auto: SceneSize; custom: SceneSize } | null>(null);
  useEffect(() => {
    // Changing away from image background is newer intent than an unfinished
    // file read/decode, which must not switch the canvas back to Image later.
    if (bgType !== 'image') artworkTasks.current!.clear('background');
  }, [bgType]);
  const currentSnapshot: EditorSnapshot = useMemo(() => ({
    exportScale, exportFormat,
    templateContext, primaryMediaOrigin, compositionDocument, secondaryMediaOrigin,
    textDocument,
    gradientId: gradient.id,
    selectedPreset,
    imageSrc,
    imageName,
    windowTheme,
    windowTitle,
    padding,
    roundedCorners,
    shadowLevel,
    shadowOpacity,
    activeCuratedLayout,
    cornerStyle,
    layoutPreset,
    aspectRatioId: aspectRatio.id,
    customCanvasSize,
    secondarySrc,
    secondaryName,
    layoutMode,
    duoLayout,
    bgType,
    solidColor,
    isCustomGradient,
    customGradColor1,
    customGradColor2,
    customGradAngle,
    selectedPattern,
    vfxNoise,
    vfxNoiseOpacity,
    vfxGlow,
    vfxGlowColor,
    vfxGlowOpacity,
    customBrandWatermark,
    logoDataUrl,
    logoPos,
    logoScale,
    logoOpacity,
    qrUrl,
    qrPos,
    qrScale,
    bgImageSrc,
    bgImageBlur,
    bgImageOpacity,
    bgImageFit,
    hideMockup,
    mockupZoom,
    mockupOffsetX,
    mockupOffsetY,
    imageZoom,
    imageOffsetX,
    imageOffsetY,
  }), [
    exportScale, exportFormat,
    templateContext, primaryMediaOrigin, compositionDocument, secondaryMediaOrigin,
    textDocument, gradient.id, selectedPreset, imageSrc, imageName, windowTheme, windowTitle,
    padding, roundedCorners, shadowLevel, shadowOpacity, activeCuratedLayout,
    cornerStyle, layoutPreset, aspectRatio.id, customCanvasSize, secondarySrc, secondaryName,
    layoutMode, duoLayout, bgType, solidColor, isCustomGradient,
    customGradColor1, customGradColor2, customGradAngle, selectedPattern,
    vfxNoise, vfxNoiseOpacity, vfxGlow, vfxGlowColor, vfxGlowOpacity,
    customBrandWatermark, logoDataUrl, logoPos, logoScale, logoOpacity,
    qrUrl, qrPos, qrScale, bgImageSrc, bgImageBlur, bgImageOpacity, bgImageFit,
    hideMockup, mockupZoom, mockupOffsetX, mockupOffsetY, imageZoom, imageOffsetX, imageOffsetY,
  ]);

  const handleRestoreSnapshot = useCallback((snap: EditorSnapshot) => {
    setExportScale(snap.exportScale ?? 2);
    setExportFormat(snap.exportFormat ?? 'png');
    if (autoCanvasHold.current) autoCanvasHold.current.padding = snap.padding;
    logoRequestSerial.current++;
    logoUploadRequested.current = Boolean(snap.logoDataUrl);
    setLogoError('');
    setIsProcessingLogo(false);
    for (const key of ['main', 'secondary', 'background', 'logo', 'qr']) artworkTasks.current!.clear(key);
    setTextDocument(snap.textDocument ? { ...snap.textDocument, layers: snap.textDocument.layers.map(layer => validateText(layer)) } : emptyTextDocument());
    setCompositionDocument(snap.compositionDocument ?? null);
    setSecondaryMediaOrigin(snap.secondaryMediaOrigin ?? { kind: 'unknown' });
    setTemplateContext(snap.templateContext ?? null);
    setPrimaryMediaOrigin(snap.primaryMediaOrigin ?? { kind: 'unknown' });
    if (snap.gradientId) setGradient(GRADIENTS.find(g => g.id === snap.gradientId) ?? GRADIENTS[0]);
    setSelectedPreset(snap.selectedPreset);
    setImageSrc(snap.imageSrc);
    setImageName(snap.imageName);
    setWindowTheme(snap.windowTheme);
    setWindowTitle(snap.windowTitle);
    setPadding(snap.padding);
    setRoundedCorners(snap.roundedCorners);
    setShadowLevel(snap.shadowLevel as any);
    setShadowOpacity(snap.shadowOpacity);
    setActiveCuratedLayout(snap.activeCuratedLayout);
    setCornerStyle(snap.cornerStyle);
    setLayoutPreset(snap.layoutPreset);
    const restoredSize = snap.customCanvasSize || { width: 1500, height: 900 };
    setCustomCanvasSize(restoredSize);
    const asp = snap.aspectRatioId === 'custom' ? customAspect(restoredSize) : ASPECT_RATIOS.find((a) => a.id === snap.aspectRatioId) || ASPECT_RATIOS[0];
    setAspectRatio(asp);
    setSecondarySrc(snap.secondarySrc);
    setSecondaryName(snap.secondaryName);
    setLayoutMode(snap.layoutMode);
    setDuoLayout(snap.duoLayout);
    setBgType(snap.bgType as any);
    setSolidColor(snap.solidColor);
    setIsCustomGradient(snap.isCustomGradient);
    setCustomGradColor1(snap.customGradColor1);
    setCustomGradColor2(snap.customGradColor2);
    setCustomGradAngle(snap.customGradAngle);
    setSelectedPattern(snap.selectedPattern as any);
    setVfxNoise(snap.vfxNoise);
    setVfxNoiseOpacity(snap.vfxNoiseOpacity);
    setVfxGlow(snap.vfxGlow);
    setVfxGlowColor(snap.vfxGlowColor);
    setVfxGlowOpacity(snap.vfxGlowOpacity);
    setCustomBrandWatermark(snap.customBrandWatermark);
    setLogoDataUrl(snap.logoDataUrl);
    setLogoPos(snap.logoPos as any);
    setLogoScale(snap.logoScale);
    setLogoOpacity(snap.logoOpacity);
    setQrUrl(snap.qrUrl);
    setQrPos(snap.qrPos as any);
    setQrScale(snap.qrScale);
    setBgImageSrc(snap.bgImageSrc);
    setBgImageBlur(snap.bgImageBlur);
    setBgImageOpacity(snap.bgImageOpacity);
    setBgImageFit(snap.bgImageFit);
    setHideMockup(snap.hideMockup);
    setMockupZoom(snap.mockupZoom ?? 100);
    setMockupOffsetX(snap.mockupOffsetX ?? 0);
    setMockupOffsetY(snap.mockupOffsetY ?? 0);
    // Hidden crop controls retain their canonical reset on every history restore.
    setImageZoom(100);
    setImageOffsetX(0);
    setImageOffsetY(0);
  }, []);

  const editorHistory = useEditorHistory(currentSnapshot, handleRestoreSnapshot);
  const { canUndo, canRedo, undo, redo, flush, beginTransaction, commitTransaction, cancelTransaction } = editorHistory;

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const syncSize = () => {
      if (!canvasRef.current) return;
      const { width, height } = getCanvasRenderedDimensions(canvasRef.current);
      setCanvasDomSize((prev) => {
        if (prev.width === width && prev.height === height) return prev;
        return { width, height };
      });
    };

    // Immediate initial measurement
    syncSize();

    // Catch post-paint/layout adjustment
    const rafId = requestAnimationFrame(syncSize);

    const observer = new ResizeObserver(() => {
      syncSize();
    });
    observer.observe(el);

    window.addEventListener('resize', syncSize);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', syncSize);
    };
  }, [aspectRatio.id, padding, windowTheme, imageSrc, layoutPreset, cornerStyle]);

  // Style presets can change the measured artwork bounds and padding. Keep the
  // current Auto canvas for those changes, but release it when the source,
  // layout, device or manually controlled padding changes.
  const heldAuto = autoCanvasHold.current;
  if (heldAuto && (aspectRatio.id !== 'auto' || heldAuto.image !== imageSrc || heldAuto.secondary !== secondarySrc || heldAuto.theme !== windowTheme || heldAuto.mode !== layoutMode || heldAuto.duo !== duoLayout || heldAuto.hidden !== hideMockup || heldAuto.padding !== padding)) autoCanvasHold.current = null;
  const canonicalAutoW = autoCanvasHold.current?.size.width ?? naturalSceneSize.width + 2 * padding;
  const canonicalAutoH = autoCanvasHold.current?.size.height ?? naturalSceneSize.height + 2 * padding;
  const canvasLogicalSize = getCanonicalDimensions(
    aspectRatio.id, 1, 0, 0, canonicalAutoW, canonicalAutoH,
    customCanvasSize.width, customCanvasSize.height
  );
  const preserveAutoCanvas = (nextPadding = padding) => {
    if (aspectRatio.id === 'auto') autoCanvasHold.current = { size: { ...canvasLogicalSize }, image: imageSrc, secondary: secondarySrc, theme: windowTheme, mode: layoutMode, duo: duoLayout, hidden: hideMockup, padding: nextPadding };
  };
  const effectivePaddingX = Math.min(padding, Math.max(0, (canvasLogicalSize.width - 120) / 2));
  const effectivePaddingY = Math.min(padding, Math.max(0, (canvasLogicalSize.height - 120) / 2));
  const handleUserTextDocumentChange = useCallback((next: typeof textDocument) => {
    const prev = editorHistory.getLatestSnapshot().textDocument;
    setTextDocument(next);
    setCompositionDocument(doc => {
      if (!doc?.adaptiveTextBaselines) return doc;
      let changed = false;
      const updated = { ...doc.adaptiveTextBaselines };
      for (const layer of next.layers) {
        const old = prev.layers.find(item => item.id === layer.id);
        if (
          updated[layer.id] &&
          old &&
          (old.fontSize !== layer.fontSize ||
            old.centerX !== layer.centerX ||
            old.centerY !== layer.centerY ||
            old.widthRatio !== layer.widthRatio ||
            old.lineHeight !== layer.lineHeight ||
            old.letterSpacing !== layer.letterSpacing)
        ) {
          delete updated[layer.id];
          changed = true;
        }
      }
      if (!changed) return doc;
      const { adaptiveTextBaselines: _drop, ...rest } = doc;
      return Object.keys(updated).length ? { ...rest, adaptiveTextBaselines: updated } : rest;
    });
  }, [editorHistory]);
  const textEditor = useCanvasTextEditor(currentSnapshot, handleUserTextDocumentChange, canvasLogicalSize, { beginTransaction, commitTransaction, cancelTransaction }, canvasRef,
    media => {
      if (compositionDocument?.mediaLayout === 'independent') setCompositionDocument(doc => doc ? reserveCompositionTextMargin(doc, canvasLogicalSize, media) : doc);
      else setPadding(value => Math.max(value, 104));
    });
  const selectedCompositionObject = selectedObject || textEditor.activeId;
  const mobileSheet = useMobileStudioSheet({ isTextEditing: Boolean(textEditor.editingId) });
  const isMobileExportOpen = mobileSheet.isMobile && sidebarTab === 'export' && mobileSheet.sheetState !== 'collapsed' && !mobileSheet.isKeyboardOpen;
  const mobileBodyRef = useRef<HTMLDivElement>(null);
  const prevSheetOpenRef = useRef(false);
  useEffect(() => {
    const isOpen = mobileSheet.isMobile && mobileSheet.sheetState !== 'collapsed' && !mobileSheet.isKeyboardOpen;
    if (isOpen && !prevSheetOpenRef.current && mobileBodyRef.current) {
      mobileBodyRef.current.scrollTop = 0;
    }
    prevSheetOpenRef.current = isOpen;
  }, [mobileSheet.isMobile, mobileSheet.sheetState, mobileSheet.isKeyboardOpen]);
  useEffect(() => {
    if (mobileSheet.isMobile && mobileBodyRef.current) {
      mobileBodyRef.current.scrollTop = 0;
    }
  }, [mobileSheet.isMobile, sidebarTab]);
  useEffect(() => {
    if (!isMobileExportOpen) return;
    const promoteIfShort = () => {
      const vh = window.visualViewport?.height ?? window.innerHeight;
      if (vh <= 540 && mobileSheet.sheetState === 'half') {
        mobileSheet.setSheetState('tall');
      }
    };
    promoteIfShort();
    window.addEventListener('resize', promoteIfShort);
    return () => window.removeEventListener('resize', promoteIfShort);
  }, [isMobileExportOpen, mobileSheet.sheetState, mobileSheet.setSheetState]);
  const switchInspectorTab = (tab: typeof sidebarTab) => {
    leaveBrandEdit();
    finishCompositionEdit();
    if (!textEditor.finish()) return;
    if (tab === 'text' && elementSection === 'text') setSelectedObject(null);
    if (tab === 'style' && selectedCompositionObject && !['main', 'secondary'].includes(selectedCompositionObject)) { textEditor.select(null); setSelectedObject('main'); }
    setSidebarTab(tab);
  };
  const selectObject = (id: string) => {
    leaveBrandEdit();
    finishCompositionEdit();
    if (!textEditor.finish()) return;
    setSidebarTab(inspectorTabFor(id, textDocument, compositionDocument));
    if (textDocument.layers.some(layer => layer.id === id)) { setSelectedObject(null); textEditor.select(id); setElementSection('text'); setSidebarTab('text'); }
    else {
      const node = [...(compositionDocument?.objects || []), ...(compositionDocument?.decorations || [])].find(item => item.id === id);
      if (node?.kind === 'button') setElementSection('buttons');
      else if (isAnnotation(node)) setElementSection('annotations');
      else if (node?.kind === 'shape' && node.shape !== 'mark') setElementSection('decor');
      textEditor.select(null); setSelectedObject(id === 'secondary' && compositionDocument?.mediaLayout === 'legacy' ? 'main' : id);
    }
    if (mobileSheet.isMobile && mobileSheet.sheetState === 'collapsed') mobileSheet.openSheet('half');
  };
  const changeComposition = (document: CompositionDocument) => {
    if (selectedObject && !['main', 'secondary'].includes(selectedObject) && ![...document.objects, ...document.decorations].some(node => node.id === selectedObject)) setSelectedObject(null);
    if (compositionEdit.current) { compositionEdit.current.document = document; setCompositionDocument(document); }
    else if (textEditor.finish()) editorHistory.applyCommand({ ...editorHistory.getLatestSnapshot(), compositionDocument: document,
      ...(document.mediaLayout === 'legacy' ? { layoutMode: document.detailVisible ? 'duo' as const : 'single' as const } : {}) });
  };
  const beginCompositionEdit = () => {
    if (compositionEdit.current || !compositionDocument || !textEditor.finish()) return;
    const base = editorHistory.getLatestSnapshot(); beginTransaction(base); compositionEdit.current = { base, document: compositionDocument };
  };
  const finishCompositionEdit = () => {
    const edit = compositionEdit.current; if (!edit) return;
    compositionEdit.current = null; commitTransaction({ ...edit.base, compositionDocument: edit.document });
  };
  const startBrandEdit = () => {
    if (brandTransaction.current || exportLock.current || !textEditor.finish()) return;
    const latest = editorHistory.getLatestSnapshot();
    beginTransaction(latest); brandTransaction.current = { latest };
  };
  const finishBrandEdit = () => {
    const edit = brandTransaction.current; if (!edit) return;
    brandTransaction.current = null; commitTransaction(edit.latest);
  };
  const leaveBrandEdit = () => {
    if (!brandTransaction.current) return;
    // Canvas gestures prevent default focus loss. Commit a numeric draft through
    // its real blur handler before another tool opens its own history transaction.
    flushSync(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest('[data-brand-controls], [data-legacy-brand-text]')) active.blur();
      finishBrandEdit();
    });
  };
  const patchBrandSettings = (patch: Partial<EditorSnapshot>) => {
    if (exportLock.current || !textEditor.finish()) return;
    const ownTransaction = !brandTransaction.current;
    if (ownTransaction) startBrandEdit();
    const edit = brandTransaction.current; if (!edit) return;
    edit.latest = { ...edit.latest, ...patch };
    if ('compositionDocument' in patch) setCompositionDocument(patch.compositionDocument ?? null);
    if ('logoDataUrl' in patch) setLogoDataUrl(patch.logoDataUrl ?? null);
    if (patch.logoOpacity !== undefined) setLogoOpacity(patch.logoOpacity);
    if (patch.logoScale !== undefined) setLogoScale(patch.logoScale);
    if (patch.logoPos !== undefined) setLogoPos(patch.logoPos as typeof logoPos);
    if (patch.qrUrl !== undefined) setQrUrl(patch.qrUrl);
    if (patch.qrScale !== undefined) setQrScale(patch.qrScale);
    if (patch.qrPos !== undefined) setQrPos(patch.qrPos as typeof qrPos);
    if (patch.customBrandWatermark !== undefined) setCustomBrandWatermark(patch.customBrandWatermark);
    if (ownTransaction) finishBrandEdit();
  };
  const startCompositionGesture = (id: string, event: React.PointerEvent<HTMLElement>, resize: AnnotationGesture = false) => {
    if (event.button !== 0 || compositionGesture.current || !compositionDocument || exportLock.current || !textEditor.finish()) return;
    event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId);
    selectObject(id); const base = editorHistory.getLatestSnapshot(); beginTransaction(base);
    let document = base.compositionDocument || compositionDocument;
    const target = document.objects.find(node => node.id === id);
    if (target?.kind === 'button' && target.autoWidth) {
      const node = [...canvasRef.current!.querySelectorAll<HTMLElement>('[data-composition-object]')].find(node => node.dataset.compositionObject === id);
      if (node) document = { ...document, objects: document.objects.map(item => item.id === id ? { ...item, frame: { ...item.frame, widthRatio: node.offsetWidth / canvasLogicalSize.width } } : item) };
    }
    compositionGesture.current = { id, x: event.clientX, y: event.clientY, scale: canvasRef.current!.getBoundingClientRect().width / canvasLogicalSize.width, resize, base, document, latest: document };
  };
  const moveCompositionGesture = (event: React.PointerEvent<HTMLElement>) => {
    const gesture = compositionGesture.current; if (!gesture) return;
    const frame = compositionFrame(gesture.document, gesture.id), dx = (event.clientX - gesture.x) / gesture.scale, dy = (event.clientY - gesture.y) / gesture.scale;
    const node = gesture.document.objects.find(node => node.id === gesture.id);
    if (isAnnotation(node) && (gesture.resize === 'start' || gesture.resize === 'end')) {
      const endpoint = annotationEndpoints(node, canvasLogicalSize)[gesture.resize];
      gesture.latest = moveAnnotationEndpoint(gesture.document, gesture.id, gesture.resize, { x: endpoint.x + dx, y: endpoint.y + dy }, canvasLogicalSize);
      setCompositionDocument(gesture.latest); return;
    }
    if (isAnnotation(node) && gesture.resize) {
      const widthRatio = Math.max(12 / canvasLogicalSize.width, Math.min(1 - frame.centerX + frame.widthRatio / 2, frame.widthRatio + dx / canvasLogicalSize.width));
      const heightRatio = Math.max(12 / canvasLogicalSize.height, Math.min(1 - frame.centerY + frame.heightRatio / 2, frame.heightRatio + dy / canvasLogicalSize.height));
      gesture.latest = moveCompositionObject(gesture.document, gesture.id, { widthRatio, heightRatio, centerX: frame.centerX + (widthRatio - frame.widthRatio) / 2, centerY: frame.centerY + (heightRatio - frame.heightRatio) / 2 }, canvasLogicalSize);
      setCompositionDocument(gesture.latest); return;
    }
    const ratio = Math.max(.1, Math.min(3, 1 + dx / (frame.widthRatio * canvasLogicalSize.width)));
    const patch = gesture.resize ? { widthRatio: frame.widthRatio * ratio, heightRatio: frame.heightRatio * ratio }
      : { centerX: frame.centerX + dx / canvasLogicalSize.width, centerY: frame.centerY + dy / canvasLogicalSize.height };
    gesture.latest = moveCompositionObject(gesture.document, gesture.id, patch, canvasLogicalSize); setCompositionDocument(gesture.latest);
  };
  const finishCompositionGesture = (event: React.PointerEvent<HTMLElement>) => {
    const gesture = compositionGesture.current; if (!gesture) return;
    compositionGesture.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (event.type === 'pointercancel') cancelTransaction(); else commitTransaction({ ...gesture.base, compositionDocument: gesture.latest });
  };
  const sizingAction = useRef<CanvasSizingAction | null>(null);
  const textLayout = useTextLayoutValidation(canvasRef, currentSnapshot, canvasLogicalSize, editorHistory, { width: canonicalAutoW, height: canonicalAutoH }, (id, custom) => {
    setCustomCanvasSize(custom); setAspectRatio(id === 'custom' ? customAspect(custom) : ASPECT_RATIOS.find(option => option.id === id) || ASPECT_RATIOS[0]);
  }, textEditor.finish, sizingAction);
  const startSizing = () => {
    if (sizingAction.current?.active || !textEditor.finish()) return;
    beginTransaction(currentSnapshot);
    sizingAction.current = { active: true, valid: !Object.keys(textLayout.issues).length, size: canvasLogicalSize, aspectRatioId: currentSnapshot.aspectRatioId, customCanvasSize, commitId: -1, action: 'size change' };
  };
  const finishSizing = () => {
    if (!sizingAction.current?.active) return;
    sizingAction.current.active = false; commitTransaction(currentSnapshot); sizingAction.current.commitId = editorHistory.getCommitId();
  };
  const guardEditorAction = (event: React.SyntheticEvent) => {
    // Viewing designs and denied application must leave in-progress edits untouched.
    // Authorized application finishes the edit explicitly after resource admission.
    if ((event.target as HTMLElement).closest('[data-template-trigger], [data-template-gallery], [data-template-preview]')) return;
    if (exportLock.current) { event.preventDefault(); event.stopPropagation(); return; }
    if (event.type === 'pointerdown') {
      if (!(event.target as HTMLElement).closest('[data-brand-controls], [data-legacy-brand-text]')) leaveBrandEdit();
      const pointer = event as React.PointerEvent;
      capturedPointers.current.set(pointer.pointerId, event.target as HTMLElement);
    }
    const sizingControl = (event.target as HTMLElement).closest('[data-canvas-sizing]');
    if (!sizingControl) finishSizing();
    textEditor.guard(event);
  };
  const guardExportMutation = (event: React.SyntheticEvent) => {
    if (exportLock.current) { event.preventDefault(); event.stopPropagation(); }
  };
  const releaseExportPointers = () => {
    for (const [id, element] of capturedPointers.current) {
      try { if (element.hasPointerCapture(id)) element.releasePointerCapture(id); } catch { /* Already released by the browser. */ }
    }
    capturedPointers.current.clear();
  };
  const dynamicExportDimensions = getCanonicalDimensions(
    aspectRatio.id, exportScale, canvasDomSize.width, canvasDomSize.height,
    canonicalAutoW, canonicalAutoH, customCanvasSize.width, customCanvasSize.height
  );
  const exportResolutionLabel = exportScale === 4 ? (aspectRatio.id === '4-3' ? '3.2K' : '4K')
    : exportScale === 2 && aspectRatio.id === '16-9' ? 'QHD' : exportScale + 'x';
  useEffect(() => {
    setDimensionDraft({ width: String(canvasLogicalSize.width), height: String(canvasLogicalSize.height) });
    setDimensionError('');
  }, [canvasLogicalSize.width, canvasLogicalSize.height, aspectRatio.id]);

  const handleSelectCanvasSize = useCallback((nextAspectId: string, nextCustom?: SceneSize) => {
    const resolvedCustom = nextCustom ?? customCanvasSize;
    const targetOption =
      nextAspectId === 'custom'
        ? customAspect(resolvedCustom)
        : ASPECT_RATIOS.find(option => option.id === nextAspectId) || ASPECT_RATIOS[0];
    const targetSize = getCanonicalDimensions(
      targetOption.id,
      1,
      0,
      0,
      canonicalAutoW,
      canonicalAutoH,
      resolvedCustom.width,
      resolvedCustom.height
    );

    if (compositionDocument?.templateId && isCuratedTemplateAvailable(compositionDocument.templateId)) {
      const adapted = adaptCuratedLayoutToCanvas({
        templateContext,
        compositionDocument,
        textDocument,
        sourceSize: canvasLogicalSize,
        targetSize,
      });
      if (adapted.adapted) {
        if (nextCustom) setCustomCanvasSize(resolvedCustom);
        setAspectRatio(targetOption);
        setCompositionDocument(adapted.compositionDocument);
        setTextDocument(adapted.textDocument);
        setDimensionError('');
        return;
      }
    }

    if (nextCustom) setCustomCanvasSize(resolvedCustom);
    setAspectRatio(targetOption);
    setDimensionError('');
  }, [customCanvasSize, canonicalAutoW, canonicalAutoH, canvasLogicalSize, compositionDocument, templateContext, textDocument]);

  const applyCustomCanvasSize = (override?: SceneSize) => {
    const width = override ? override.width : Number(dimensionDraft.width);
    const height = override ? override.height : Number(dimensionDraft.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      setDimensionError(t('enterAValidWidthAndHeight'));
      return;
    }
    const next = { width: Math.max(200, Math.min(8000, Math.round(width))), height: Math.max(200, Math.min(8000, Math.round(height))) };
    handleSelectCanvasSize('custom', next);
  };

  // A curated preset only counts as the current one while all four of its dimensions still match
  // the live state. Any manual tweak (padding / shadow / corner / angle) flips the label to "Custom".
  const activeCuratedPreset = CURATED_LAYOUT_PRESETS.find(p => p.id === activeCuratedLayout);
  const isCuratedIntact = !!activeCuratedPreset
    && activeCuratedPreset.layout === layoutPreset
    && activeCuratedPreset.padding === padding
    && activeCuratedPreset.shadow === shadowLevel
    && activeCuratedPreset.corner === cornerStyle;

  // Check saved license status on mount and handle payment return
  useEffect(() => {
    let active = true;
    let savedKey: string | null = null;
    try {
      savedKey = localStorage.getItem('devsnapkit_license_key');
    } catch {}
    if (savedKey) {
      verifyLicenseWithServer(savedKey).then(result => {
        if (!active) return;
        if (result.valid) {
          setIsProUnlocked(true);
          setPurchasedLicenseKey(savedKey!);
          localStorage.setItem('devsnapkit_pro_unlocked', 'true');
        } else {
          localStorage.removeItem('devsnapkit_pro_unlocked');
          localStorage.removeItem('devsnapkit_license_key');
          setIsProUnlocked(false);
        }
        setIsCheckingSavedLicense(false);
      }).catch(() => {
        if (!active) return;
        // Cached UI flags are not proof of entitlement, including when offline.
        localStorage.removeItem('devsnapkit_pro_unlocked');
        setIsProUnlocked(false);
        setIsCheckingSavedLicense(false);
      });
    } else {
      setIsCheckingSavedLicense(false);
    }

    // Check URL parameters for direct deep-linking & Creem return
    const params = new URLSearchParams(window.location.search);
    const creemCheckoutId = params.get('checkout_id')?.trim() || '';
    const creemOrderId = params.get('order_id')?.trim() || '';
    if (params.get('creem_return') === '1' || creemCheckoutId || creemOrderId) {
      const storedPendingId = readPendingOrder();
      const returnCheckoutId = creemCheckoutId || storedPendingId;
      const primaryReturnId = returnCheckoutId || creemOrderId;
      if (primaryReturnId) {
        rememberPendingOrder(primaryReturnId);
        markPendingOrderUnpaid('');
        setConfirmedUnpaidOrderId('');
        setPendingCreemOrder(primaryReturnId);
        setPendingCreemReturnOrderId(creemOrderId && creemOrderId !== primaryReturnId ? creemOrderId : '');
        setShowProModal(true);
        setIsCapturingPayment(true);
        setPendingPaymentAction('return');
      }
      persistLocale(locale);
      window.history.replaceState({}, document.title, window.location.pathname + studioReturnQuery(locale));
    } else if (params.get('claim') === 'true' || params.get('status') === 'success' || params.get('tx')) {
      const initialTx = params.get('tx') || '';
      if (initialTx) {
        setClaimOrderId(initialTx);
      }
      setClaimModalTab('claim');
      setShowClaimModal(true);
      persistLocale(locale);
      window.history.replaceState({}, document.title, window.location.pathname + studioReturnQuery(locale));
    }

    // URL parameter API (?title=...&theme=...)
    const urlTitle = params.get('title');
    const urlTheme = params.get('theme');

    if (urlTitle) {
      setWindowTitle(urlTitle);
    }
    if (urlTheme) {
      const match = GRADIENTS.find(g => g.id === urlTheme || g.name.toLowerCase() === urlTheme.toLowerCase());
      if (match) setGradient(match);
    }

    // Legal deep links (?legal=refund|contact open modals; ?legal=terms|privacy are redirected to /terms/ and /privacy/ by index.html)
    const urlLegal = params.get('legal');
    if (urlLegal === 'terms' || urlLegal === 'privacy' || urlLegal === 'refund' || urlLegal === 'contact') {
      setActiveLegalModal(urlLegal);
    }

    // Track page view event anonymously
    trackEvent('page_view');
    return () => {
      active = false;
    };
  }, []);

  // Track Pro Modal impressions
  useEffect(() => {
    if (showProModal) {
      trackEvent('pro_modal_open');
    }
  }, [showProModal]);

  // Debounced QR code generation using qrcode library
  useEffect(() => {
    if (!qrUrl.trim()) {
      artworkTasks.current!.clear('qr');
      setQrDataUrl(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    let wake: (() => void) | undefined;
    let cancelled = false;
    void artworkTasks.current!.run('qr', t('qrCode'), async () => {
      await new Promise<void>(resolve => { wake = resolve; timer = setTimeout(resolve, 300); });
      if (cancelled) return null;
      let targetUrl = qrUrl.trim();
      if (!/^https?:\/\//i.test(targetUrl)) {
        targetUrl = 'https://' + targetUrl;
      }

      const QRCode = (await import('qrcode')).default;
      return QRCode.toDataURL(targetUrl, {
          margin: 1,
          width: 512,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#000000',
            light: '#ffffff',
          },
      });
    }, setQrDataUrl);
    return () => { cancelled = true; clearTimeout(timer); wake?.(); artworkTasks.current!.clear('qr'); };
  }, [qrUrl]);

  const completePurchase = useCallback((key: string) => {
    if (purchaseCompleted.current) return;
    purchaseCompleted.current = true;
    setPurchasedLicenseKey(key);
    setIsProUnlocked(true);
    savePurchasedLicense(key);
    setPendingCreemOrder('');
    setConfirmedUnpaidOrderId('');
    setPendingCreemReturnOrderId('');
    setPendingPaymentAction(null);
    setPaymentError('');
    setShowPaymentDiscardedNotice(false);
    setIsCapturingPayment(false);
    setIsStartingCheckout(false);
    setIsCheckoutWindowActive(false);
    setFallbackCheckoutUrl('');
    try {
      if (checkoutPopupRef.current && !checkoutPopupRef.current.closed) {
        checkoutPopupRef.current.close();
      }
    } catch { /* Cross-origin popup close is best-effort only. */ }
    checkoutPopupRef.current = null;
    setShowProModal(false);
    setShowSuccessModal(true);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'devsnapkit_license_key' && event.newValue) {
        completePurchase(event.newValue);
      } else if (event.key === 'devsnapkit_unpaid_creem_checkout') {
        setConfirmedUnpaidOrderId((event.newValue || '').trim());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [completePurchase]);

  useEffect(() => {
    // Keep the confirmation until another checkout starts or this modal closes.
    if (!showProModal) {
      paymentNoticeSession.current += 1;
      setShowPaymentDiscardedNotice(false);
    }
  }, [showProModal]);

  useEffect(() => {
    if (!isCheckoutWindowActive) return;
    const timer = setInterval(() => {
      const popup = checkoutPopupRef.current;
      if (!popup || popup.closed) {
        checkoutPopupRef.current = null;
        setIsCheckoutWindowActive(false);
        try {
          const storedKey = localStorage.getItem('devsnapkit_license_key');
          if (!purchaseCompleted.current && storedKey && /^DSK-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/.test(storedKey)) {
            completePurchase(storedKey);
            return;
          }
        } catch { /* Ignore storage access restrictions. */ }
        if (!purchaseCompleted.current && pendingCreemOrder) {
          setPendingPaymentAction(current => current || 'recover');
        }
      }
    }, 500);
    return () => clearInterval(timer);
  }, [isCheckoutWindowActive, pendingCreemOrder, completePurchase]);

  useEffect(() => {
    if (!pendingCreemOrder) return;
    const controller = new AbortController();
    if (pendingPaymentAction) {
      const noticeSession = paymentNoticeSession.current;
      const checkPromise =
        pendingPaymentAction === 'return'
          ? verifyCreemReturn(pendingCreemOrder, controller.signal, { orderId: pendingCreemReturnOrderId })
          : checkPendingCreemOrder(pendingCreemOrder, controller.signal, { orderId: pendingCreemReturnOrderId });
      void checkPromise.then(result => {
        if (controller.signal.aborted || purchaseCompleted.current) return;
        setIsCapturingPayment(false);
        if (result.status === 'paid') {
          completePurchase(result.licenseKey);
        } else if (result.status === 'unpaid' && pendingPaymentAction === 'discard') {
          rememberPendingOrder('');
          setPendingCreemOrder('');
          setConfirmedUnpaidOrderId('');
          setPendingCreemReturnOrderId('');
          setFallbackCheckoutUrl('');
          setPaymentError('');
          // A check started before closing must not add a notice to a later modal.
          setShowPaymentDiscardedNotice(noticeSession === paymentNoticeSession.current);
        } else if (result.status === 'unpaid') {
          markPendingOrderUnpaid(pendingCreemOrder);
          setConfirmedUnpaidOrderId(pendingCreemOrder);
          setPaymentError(t('thisOrderHasNotBeenPaidYouCan'));
        } else {
          setPaymentError(t('paymentCouldNotBeConfirmedPleaseRetryBefore'));
        }
        setPendingPaymentAction(null);
      });
      return () => controller.abort();
    }
    if (confirmedUnpaidOrderId === pendingCreemOrder) {
      return;
    }
    void recoverCreemLicense(pendingCreemOrder, controller.signal, {
      initialDelayMs: isCheckoutWindowActive ? 3000 : 0,
    }).then(key => {
      if (key && !controller.signal.aborted) completePurchase(key);
    });
    return () => controller.abort();
  }, [pendingCreemOrder, confirmedUnpaidOrderId, pendingCreemReturnOrderId, paymentRecoveryAttempt, pendingPaymentAction, isCheckoutWindowActive, completePurchase]);

  const handleStartCreemCheckout = useCallback(async () => {
    purchaseCompleted.current = false;
    setShowPaymentDiscardedNotice(false);
    setFallbackCheckoutUrl('');
    setIsStartingCheckout(true);
    setPaymentError('');
    trackEvent('checkout_click');
    persistLocale(locale);
    try {
      const res = await fetch('/api/creem-create-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currency: proPricing.currency, locale }),
      });
      const data = await res.json();
      if (!res.ok || !data?.id || !data?.checkoutUrl) {
        throw new Error(data?.error || t('failedToInitializeCreemCheckout'));
      }
      rememberPendingOrder(data.id);
      markPendingOrderUnpaid('');
      setConfirmedUnpaidOrderId('');
      setPendingCreemOrder(data.id);
      setPaymentRecoveryAttempt(value => value + 1);
      const popup = window.open(data.checkoutUrl, 'devsnapkit_creem_checkout', 'width=540,height=760');
      if (popup && !popup.closed) {
        checkoutPopupRef.current = popup;
        setIsCheckoutWindowActive(true);
      } else {
        setFallbackCheckoutUrl(data.checkoutUrl);
        setIsCheckoutWindowActive(false);
      }
    } catch (err: any) {
      setIsCheckoutWindowActive(false);
      if (!purchaseCompleted.current) {
        setPaymentError((locale === DEFAULT_LOCALE ? err?.message : '') || t('creemCheckoutCouldNotCompleteIfYourCard'));
      }
    } finally {
      setIsStartingCheckout(false);
    }
  }, [locale, t]);

  // Theme list
  const filteredGradients = GRADIENTS;

  // Helper to load image data URL and auto-detect portrait mobile screenshot
  const loadMainImage = (file: File, fileName = file.name) => {
    if (exportLock.current) return;
    setTextError('');
    void artworkTasks.current!.run('main', t('mainScreenshot'), async () => {
      const dataUrl = await readArtworkFile(file);
      const img = await decodeArtworkImage(dataUrl);
      return { dataUrl, width: img.naturalWidth, height: img.naturalHeight };
    }, ({ dataUrl, width, height }) => {
      setImageSrc(dataUrl); setImageName(fileName); setPrimaryMediaOrigin({ kind: 'user' });
      setImageNaturalSize({ width, height });
      setUrlKitAppliedNotice(prev => (prev.active ? { ...prev, replaced: true } : prev));
      // Auto-detect mobile screenshot: if height exceeds width by 15%, auto-select iPhone 17 frame
      if (!templateContext && !compositionDocument && height > width * 1.15) {
        setWindowTheme('iphone-17');
      }
    });
  };
  const loadSecondaryImage = (file: File, fileName = file.name) => {
    if (exportLock.current) return;
    setTextError('');
    const initial = !secondarySrc;
    void artworkTasks.current!.run('secondary', t('secondScreenshot'), async () => {
      const source = await readArtworkFile(file); await decodeArtworkImage(source); return source;
    }, source => {
      setSecondarySrc(source); setSecondaryName(fileName); setSecondaryMediaOrigin({ kind: 'user' });
      trackEvent(initial ? 'media_slot_add' : 'media_slot_replace', { slot: 2, size: file.size, type: file.type });
    });
  };

  // Handle Image Upload
  const handleSecondaryFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      loadSecondaryImage(file);
    }
    if (e.target) e.target.value = '';
  };

  const handleSecondaryDrop = (e: React.DragEvent) => {
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      loadSecondaryImage(file);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        if (e.target) e.target.value = '';
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        alert(t('fileSizeExceeds15mbLimit'));
        return;
      }
      trackEvent('upload_image', { name: file.name, size: file.size, type: file.type, method: 'file_picker' });
      if (layoutMode === 'duo') {
        trackEvent('media_slot_replace', { slot: 1, size: file.size, type: file.type });
      }
      loadMainImage(file);
    }
  };

  // Drag and Drop Image Handler
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      trackEvent('upload_image', { name: file.name, size: file.size, type: file.type, method: 'drag_drop' });
      if (layoutMode === 'duo') {
        trackEvent('media_slot_replace', { slot: 1, size: file.size, type: file.type });
      }
      loadMainImage(file);
    }
  };

  // Global Clipboard Paste Support (Shots.so style: press Ctrl+V anywhere)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (exportLock.current) { e.preventDefault(); return; }
      if (studioMode !== 'mockup') return;
      if (e.target instanceof HTMLElement && (e.target.closest('input,textarea,select,[contenteditable="true"]'))) return;
      if (!textEditor.finish()) { e.preventDefault(); return; }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            trackEvent('upload_image', { name: 'clipboard', size: file.size, method: 'paste' });
            if (layoutMode === 'duo' && !secondarySrc) loadSecondaryImage(file, 'pasted-screenshot-2.png');
            else {
              loadMainImage(file, 'pasted-screenshot.png');
              if (layoutMode === 'duo') trackEvent('media_slot_replace', { slot: 1, size: file.size, type: file.type });
            }
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [layoutMode, secondarySrc, studioMode, textEditor]);

  // Handle Custom Background Image Upload (F3)
  const handleBgImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || exportLock.current) return;
    setTextError('');
    void artworkTasks.current!.run('background', t('canvasBackground'), async () => {
      const source = await readArtworkFile(file), image = await decodeArtworkImage(source);
      if (Math.max(image.width, image.height) <= 2560) return source;
      const ratio = 2560 / Math.max(image.width, image.height), canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * ratio); canvas.height = Math.round(image.height * ratio);
      const context = canvas.getContext('2d'); if (!context) throw new Error('background could not be resized');
      context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high'; context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', .92);
    }, source => { setBgImageSrc(source); setBgType('image'); trackEvent('bg_image_upload', { size: source.length }); });
    if (e.target) e.target.value = '';
  };

  // Handle Custom Brand Logo Upload with Client-Side Smart Compression (Canvas)
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (exportLock.current) return;
    const file = e.target.files?.[0];
    if (!file) return;
    leaveBrandEdit();

    setLogoError('');
    setTextError('');

    // Check MIME type or file extension
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|svg|webp)$/i.test(file.name);
    if (!isImage) {
      setLogoError(t('pleaseSelectAValidImageFilePngSvg'));
      if (e.target) e.target.value = '';
      return;
    }

    // Limit maximum raw file size to 5 MB
    if (file.size > 5 * 1024 * 1024) {
      setLogoError(t('logoFileExceeds5MbPleaseChooseAn'));
      if (e.target) e.target.value = '';
      return;
    }

    logoUploadRequested.current = true;
    const requestSerial = ++logoRequestSerial.current;
    setIsProcessingLogo(true);
    trackEvent('upload_logo', { name: file.name, size: file.size });
    void artworkTasks.current!.run('logo', t('brandLogo'), async () => {
      try {
      const source = await readArtworkFile(file), image = await decodeArtworkImage(source);
      if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) return source;
      const ratio = Math.min(1, 600 / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * ratio); canvas.height = Math.round(image.height * ratio);
      const context = canvas.getContext('2d'); if (!context) throw new Error('logo could not be resized');
      context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high'; context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png', .95);
      } catch (error) {
        if (requestSerial === logoRequestSerial.current) setLogoError(locale === DEFAULT_LOCALE && error instanceof Error ? error.message : t('logoCouldNotBePreparedReplaceItOr'));
        throw error;
      }
    }, setLogoDataUrl).finally(() => { if (requestSerial === logoRequestSerial.current) setIsProcessingLogo(false); });
    if (e.target) e.target.value = '';
  };

  // Core single canvas export helper that returns an authentic image Blob
  const artworkProps = (): MockupArtworkProps => ({
    ...currentSnapshot, canvasRef, gradient, canvasLogicalSize, effectivePaddingX, effectivePaddingY,
    isPhoneTheme, zoomStyle, handleNaturalSceneSize,
    onReplace: () => fileInputRef.current?.click(), onReplaceSecondary: () => secondaryFileInputRef.current?.click(),
    emptySlot: renderEmptySlot2(), isProUnlocked, qrDataUrl,
  });
  const beginExport = async (): Promise<FrozenMockupExport | null> => {
    exportAdmissionError.current = '';
    if (exportLock.current || !canvasRef.current?.parentElement) return null;
    if (!textEditor.finish()) return null;
    finishCompositionEdit();
    if (compositionGesture.current) { const gesture = compositionGesture.current; compositionGesture.current = null; commitTransaction({ ...gesture.base, compositionDocument: gesture.latest }); }
    finishSizing();
    leaveBrandEdit();
    flush(editorHistory.getLatestSnapshot());
    const request = { aspect: { ...aspectRatio }, batch: selectedBatchAspects.map(id => ({ ...(aspectOptions.find(option => option.id === id) || ASPECT_RATIOS[0]) })), scale: exportScale, format: exportFormat, parent: canvasRef.current.parentElement };
    exportLock.current = true; setIsExporting(true); setTextError('');
    releaseExportPointers();
    try {
      // Previously admitted uploads/QR work may finish while input is locked.
      // Capture only after those operations, fonts and actual Auto layout settle.
      let settled = false;
      const requiredAssets = () => {
        const live = latestExportInputs.current!.artwork;
        return ['main', ...(secondaryRequired(live.compositionDocument, live.layoutMode) ? ['secondary'] : []), ...(live.bgType === 'image' ? ['background'] : []),
          ...(live.logoDataUrl || logoUploadRequested.current ? ['logo'] : []), ...(qrUrl.trim() ? ['qr'] : [])];
      };
      for (let attempt = 0; attempt < 10; attempt++) {
        const revision = artworkTasks.current!.revision;
        await artworkTasks.current!.settle(requiredAssets());
        await document.fonts.ready;
        if (!canvasRef.current) throw new Error(t('canvasIsUnavailablePleaseTryAgain'));
        await stableArtworkLayout(canvasRef.current);
        await artworkTasks.current!.settle(requiredAssets());
        if (revision === artworkTasks.current!.revision) { settled = true; break; }
      }
      if (!settled || !latestExportInputs.current) throw new Error(t('artworkIsStillPreparingPleaseTryAgain'));
      const latest = latestExportInputs.current;
      if (latest.artwork.compositionDocument && canvasRef.current) {
        const canvasBounds = canvasRef.current.getBoundingClientRect();
        const outside = [...canvasRef.current.querySelectorAll<HTMLElement>('[data-composition-object="main"], [data-composition-object="secondary"]')].some(node => boxOutsideCanvas(node.getBoundingClientRect(), canvasBounds));
        if (outside && !latest.artwork.compositionDocument.allowBleed) throw new Error(t('aScreenshotExtendsOutsideTheCanvasMoveOr'));
        if (outside && !window.confirm(t('screenshotContentOutsideTheCanvasWillBeClipped'))) { finishExport(); return null; }
      }
      flush(latest.snapshot);
      frozenArtwork.current = freezeArtworkProps(latest.artwork);
      return { ...request, artwork: frozenArtwork.current, auto: { ...latest.auto }, custom: { ...latest.custom } };
    } catch (error) {
      exportAdmissionError.current = locale === DEFAULT_LOCALE && error instanceof Error ? error.message : t('artworkCouldNotBePreparedPleaseTryAgain');
      setTextError(exportAdmissionError.current);
      finishExport(); return null;
    }
  };
  const finishExport = () => { exportLock.current = false; frozenArtwork.current = null; setIsExporting(false); };
  const exportSingleCanvasBlob = async (
    context: FrozenMockupExport,
    targetAspect: AspectOption,
    scale: number,
    format: 'png' | 'webp' | 'jpeg'
  ): Promise<Blob | null> => {
    const base = getCanonicalDimensions(targetAspect.id, 1, 0, 0, context.auto.width, context.auto.height, context.custom.width, context.custom.height);
    const out = getCanonicalDimensions(targetAspect.id, scale, 0, 0, context.auto.width, context.auto.height, context.custom.width, context.custom.height);
    return exportMockup(context.artwork, { ...base, outputWidth: out.width, outputHeight: out.height, format, id: targetAspect.id, label: targetAspect.label }, context.parent);
  };

  // Download High-Resolution Image (Supports Canonical 1x, 2x, 4K and Genuine PNG, WebP, JPEG)
  const handleDownload = async () => {
    if (!canvasRef.current) return;

    if (showClaimModal) setShowClaimModal(false);
    if (showSuccessModal) setShowSuccessModal(false);

    // Check Pro requirements for 4K
    if (exportScale === 4 && !isProUnlocked) {
      setShowProModal(true);
      return;
    }
    if (showProModal) setShowProModal(false);

    const context = await beginExport(); if (!context) return;

    try {
      const filename = `devsnap-${Date.now()}.${context.format}`;
      const blob = await exportSingleCanvasBlob(context, context.aspect, context.scale, context.format);
      if (blob) {
        trackEvent('export_image', { format: context.format, scale: context.scale, aspect: context.aspect.id });
        if (urlKitAppliedNotice.active) {
          trackEvent('url_kit_exported', {
            replacedImage: urlKitAppliedNotice.replaced,
            degraded: urlKitAppliedNotice.degraded,
            canvasAspect: context.aspect.id,
            method: 'single',
          });
        }
        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = filename;
        link.href = downloadUrl;
        link.click();
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);
      } else {
        alert(t('failedToGenerateImageBlob'));
      }
    } catch (err) {
      console.error('Export failed:', err);
      setTextError(locale === DEFAULT_LOCALE && err instanceof Error ? err.message : t('failedToGenerateImagePleaseTryAgain'));
    } finally {
      finishExport();
    }
  };

  // Batch Multi-Size Sequential Export (Pro Feature)
  const handleBatchExport = async () => {
    if (!isProUnlocked) {
      setShowProModal(true);
      return;
    }
    if (selectedBatchAspects.length === 0) {
      alert(t('pleaseSelectAtLeastOneAspectRatioTo'));
      return;
    }

    const context = await beginExport(); if (!context) return;
    const format = context.format;
    const targets = context.batch.map(aspect => {
      const base = getCanonicalDimensions(aspect.id, 1, 0, 0, context.auto.width, context.auto.height, context.custom.width, context.custom.height);
      const out = getCanonicalDimensions(aspect.id, context.scale, 0, 0, context.auto.width, context.auto.height, context.custom.width, context.custom.height);
      return { ...base, outputWidth: out.width, outputHeight: out.height, format, id: aspect.id, label: aspect.label };
    });
    const total = targets.length;
    let session: Awaited<ReturnType<typeof prepareMockupExport>> | undefined;
    let completed = 0;

    try {
      session = await prepareMockupExport(context.artwork, targets, context.parent);
      for (let i = 0; i < total; i++) {
        const target = targets[i];
        setBatchProgress({ current: i + 1, total });

        const filename = `devsnap-${target.id}-${Date.now()}.${format}`;
        const blob = await session.rasterize(i);
        if (blob) {
          trackEvent('export_image', { format, scale: context.scale, aspect: target.id, method: 'batch' });
          const downloadUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.download = filename;
          link.href = downloadUrl;
          link.click();
          completed++;
          setTimeout(() => URL.revokeObjectURL(downloadUrl), 8000);
        }

        // 450ms throttle buffer between downloads to prevent browser dropping consecutive downloads
        await new Promise((r) => setTimeout(r, 450));
      }
    } catch (err) {
      console.error('Batch export failed:', err);
      const detail = locale === DEFAULT_LOCALE && err instanceof Error ? err.message : t('batchExportEncounteredAnIssue');
      setTextError(session ? t('batchPartialFailure', { completed, target: exportTargetLabel(targets[completed]), detail }) : detail);
    } finally {
      session?.dispose();
      finishExport();
      setBatchProgress(null);
    }
  };

  // Launch Pack ZIP Export (Pro Feature): auto-reflows active templates per platform size into 1 clean ZIP
  const handleDownloadLaunchPackZip = async (overrideAspectIds?: string[]) => {
    if (!isProUnlocked) {
      setShowProModal(true);
      return;
    }
    const aspectIds = overrideAspectIds && overrideAspectIds.length > 0 ? overrideAspectIds : selectedBatchAspects;
    if (aspectIds.length === 0) {
      alert(t('pleaseSelectAtLeastOnePlatformSizeTo'));
      return;
    }

    const context = await beginExport(); if (!context) return;
    const format = context.format;
    const chosenAspects = aspectIds.map(id => ({ ...(aspectOptions.find(option => option.id === id) || ASPECT_RATIOS[0]) }));
    const targets = chosenAspects.map(aspect => {
      const base = getCanonicalDimensions(aspect.id, 1, 0, 0, context.auto.width, context.auto.height, context.custom.width, context.custom.height);
      const out = getCanonicalDimensions(aspect.id, context.scale, 0, 0, context.auto.width, context.auto.height, context.custom.width, context.custom.height);
      return { ...base, outputWidth: out.width, outputHeight: out.height, format, id: aspect.id, label: aspect.label, adaptTemplate: true };
    });
    const total = targets.length;
    let session: Awaited<ReturnType<typeof prepareMockupExport>> | undefined;

    try {
      session = await prepareMockupExport(context.artwork, targets, context.parent);
      const entries: { name: string; data: Uint8Array }[] = [];
      for (let i = 0; i < total; i++) {
        const target = targets[i];
        setBatchProgress({ current: i + 1, total });
        const blob = await session.rasterize(i);
        if (blob) {
          const indexPrefix = String(i + 1).padStart(2, '0');
          const safeSlug = String(target.id || 'canvas').replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
          entries.push({
            name: `${indexPrefix}-${safeSlug}-${target.outputWidth}x${target.outputHeight}.${format}`,
            data: new Uint8Array(await blob.arrayBuffer()),
          });
          trackEvent('export_image', { format, scale: context.scale, aspect: target.id, method: 'launch_pack_zip' });
        }
      }
      if (entries.length > 0) {
        if (urlKitAppliedNotice.active) {
          trackEvent('url_kit_exported', {
            replacedImage: urlKitAppliedNotice.replaced,
            degraded: urlKitAppliedNotice.degraded,
            canvasAspect: targets.map(t => t.id || '').join(',').slice(0, 48),
            method: 'launch_pack_zip',
          });
        }
        const zipBlob = buildZipBlob(entries);
        const downloadUrl = URL.createObjectURL(zipBlob);
        const link = document.createElement('a');
        link.download = `devsnapkit-launch-pack-${Date.now()}.zip`;
        link.href = downloadUrl;
        link.click();
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000);
      }
    } catch (err) {
      console.error('Launch Pack ZIP export failed:', err);
      setTextError(locale === DEFAULT_LOCALE && err instanceof Error ? err.message : t('launchPackExportEncounteredAnIssue'));
    } finally {
      session?.dispose();
      finishExport();
      setBatchProgress(null);
    }
  };

  // Copy 2x HD Image to Clipboard
  const handleCopyClipboard = async () => {
    if (!canvasRef.current || exportLock.current) return;
    if (!navigator.clipboard?.write || !(window as any).ClipboardItem) {
      setTextError(t('clipboardImageCopyingIsNotSupportedInThis')); return;
    }
    if (!textEditor.finish()) return;
    if (showClaimModal) setShowClaimModal(false);
    if (showSuccessModal) setShowSuccessModal(false);
    if (showProModal) setShowProModal(false);
    // Start write in the click's activation window. The item resolves to the
    // real, validated PNG only after locked admission and resource preparation.
    const blob = beginExport().then(async context => {
      if (!context) throw new Error(exportAdmissionError.current || t('finishTheCurrentEditAndTryAgain'));
      const image = await exportSingleCanvasBlob(context, context.aspect, 2, 'png');
      if (!image) throw new Error(t('theImageCouldNotBeGenerated'));
      return image;
    });
    try {
      const write = navigator.clipboard.write([new (window as any).ClipboardItem({ 'image/png': blob })]);
      // A permission rejection can arrive before rendering ends. Keep the lock
      // until both operations settle; never leave a late renderer running free.
      const results = await Promise.allSettled([write, blob]);
      // A rejected image promise can make clipboard.write reject generically.
      // Preserve its named preparation error; successful rendering still reports
      // a native permission/write failure with the Download recovery path.
      const failure = [results[1], results[0]].find((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failure) throw failure.reason;
      trackEvent('copy_image');
      if (urlKitAppliedNotice.active) {
        trackEvent('url_kit_exported', {
          replacedImage: urlKitAppliedNotice.replaced,
          degraded: urlKitAppliedNotice.degraded,
          canvasAspect: 'clipboard',
          method: 'copy',
        });
      }
      setCopied(true); setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      await Promise.allSettled([blob]);
      console.error('Clipboard copy error:', err);
      setTextError(locale === DEFAULT_LOCALE
        ? `Could not copy image to clipboard: ${err instanceof Error ? err.message : 'permission or image preparation failed'}. Use Download instead.`
        : t('clipboardCopyFailed'));
    } finally {
      finishExport();
    }
  };

  // Activate Pro License via Server Verification
  const handleActivatePro = async () => {
    if (!proLicenseInput) {
      setLicenseError(t('pleaseEnterALicenseKey'));
      return;
    }

    setIsVerifyingKey(true);
    setLicenseError('');

    try {
      const result = await verifyLicenseWithServer(proLicenseInput);
      if (result.valid) {
        setIsProUnlocked(true);
        const cleanKey = proLicenseInput.trim().toUpperCase();
        setPurchasedLicenseKey(cleanKey);
        localStorage.setItem('devsnapkit_pro_unlocked', 'true');
        localStorage.setItem('devsnapkit_license_key', cleanKey);
        setShowProModal(false);
        setShowClaimModal(false);
        alert(locale === DEFAULT_LOCALE ? productCopy.activation : t('productActivation'));
      } else {
        setLicenseError((locale === DEFAULT_LOCALE ? result.reason : '') || t('invalidLicenseKeyFormatDskXxxxXxxxXxxx'));
      }
    } catch (err: any) {
      setLicenseError(t('verificationFailedPleaseCheckNetworkConnection'));
    } finally {
      setIsVerifyingKey(false);
    }
  };

  // Claim Pro License via Creem order proof
  const handleClaimLicense = async () => {
    if (!claimOrderId.trim()) {
      setClaimError(t('pleaseProvideYourCreemOrderIdOrCheckout'));
      return;
    }

    setIsClaiming(true);
    setClaimError('');

    try {
      const result = await claimLicenseViaApi(claimOrderId.trim());
      if (result.success && result.licenseKey) {
        setPurchasedLicenseKey(result.licenseKey);
        setIsProUnlocked(true);
        localStorage.setItem('devsnapkit_pro_unlocked', 'true');
        localStorage.setItem('devsnapkit_license_key', result.licenseKey);
        setShowClaimModal(false);
        setShowSuccessModal(true);
      } else {
        setClaimError((locale === DEFAULT_LOCALE ? result.error : '') || t('couldNotVerifyPurchasePleaseCheckYourTransaction'));
      }
    } catch (err: any) {
      setClaimError((locale === DEFAULT_LOCALE ? err.message : '') || t('errorCommunicatingWithVerificationServer'));
    } finally {
      setIsClaiming(false);
    }
  };

  // Handle Reset to Default Studio Styling
  const handleReset = () => {
    if (exportLock.current) return;
    leaveBrandEdit(); finishCompositionEdit();
    let valid = false; flushSync(() => { valid = textEditor.finish(); });
    if (!valid || editorHistory.isInTransaction()) return;
    autoCanvasHold.current = null;
    const before = editorHistory.getLatestSnapshot();
    const curated = before.compositionDocument?.templateId && isCuratedTemplateAvailable(before.compositionDocument.templateId);
    const next: EditorSnapshot = curated ? resetCuratedStyles(before) : { ...before,
      exportScale: 2, exportFormat: 'png', templateContext: null, padding: 88, aspectRatioId: ASPECT_RATIOS[0].id, customCanvasSize: { width: 1500, height: 900 },
      roundedCorners: 14, shadowLevel: 'dramatic', shadowOpacity: 75, windowTheme: 'none', cornerStyle: 'default', layoutPreset: 'flat',
      activeCuratedLayout: 'center-hero', bgType: 'gradient', isCustomGradient: false, solidColor: '#0b0f19', gradientId: GRADIENTS[0].id,
      vfxNoise: false, vfxGlow: true, vfxGlowColor: '#6366f1', vfxGlowOpacity: 30,
      ...(!before.compositionDocument ? { secondarySrc: null, secondaryName: '', layoutMode: 'single' as const, duoLayout: 'side' as const } : {}),
      hideMockup: false, bgImageSrc: null, bgImageBlur: 0, bgImageOpacity: 100, bgImageFit: 'cover',
      mockupZoom: 100, mockupOffsetX: 0, mockupOffsetY: 0, imageZoom: 100, imageOffsetX: 0, imageOffsetY: 0,
    };
    // Record all reset changes together, including annotations, before React renders.
    if (next.compositionDocument) next.compositionDocument = clearAnnotations(next.compositionDocument);
    editorHistory.applyCommand(next);
    if (!curated) setDimensionError('');
  };

  // Keyboard Shortcuts Listener (F2)
  useEffect(() => {
    const isEditable = (el: EventTarget | null) =>
      el instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (el as HTMLElement)?.isContentEditable);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[data-app-dialog]')) return;
      if (exportLock.current) { e.preventDefault(); return; }
      if (studioMode !== 'mockup') return;
      if (showDemoTemplatesMenu) return;
      if (isEditable(e.target) || e.isComposing) return;

      if (e.key === 'Escape') {
        if (compositionGesture.current) { compositionGesture.current = null; cancelTransaction(); releaseExportPointers(); }
        else if (textEditor.session || textEditor.hasGesture()) textEditor.cancel();
        else textEditor.select(null);
        setShowShortcutsModal(false);
        setShowExportMenu(false);
        setShowDemoTemplatesMenu(false);
        mobileSheet.setMoreMenuOpen(false);
        return;
      }

      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      if (compositionGesture.current && isCmdOrCtrl && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault(); compositionGesture.current = null; cancelTransaction(); releaseExportPointers(); return;
      }
      if (!isCmdOrCtrl && e.key.startsWith('Arrow') && textEditor.activeId) { e.preventDefault(); textEditor.nudge(e.key, e.shiftKey); return; }
      const changesTool = isCmdOrCtrl ? ['z', 'y', 's'].includes(e.key.toLowerCase())
        : ['1', '2', 'Delete', 'Backspace', '?'].includes(e.key) || (e.key === '/' && e.shiftKey);
      if (changesTool && !textEditor.finish()) { e.preventDefault(); return; }

      if (isCmdOrCtrl) {
        if (!e.shiftKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          undo();
          trackEvent('undo_action', { trigger: 'keyboard' });
          return;
        }
        if ((e.shiftKey && e.key.toLowerCase() === 'z') || (!e.shiftKey && e.key.toLowerCase() === 'y')) {
          e.preventDefault();
          redo();
          trackEvent('redo_action', { trigger: 'keyboard' });
          return;
        }
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          handleDownload();
          return;
        }
      } else {
        if (e.key === '1') {
          if (compositionDocument?.mediaLayout === 'independent') { changeComposition({ ...compositionDocument, detailVisible: false }); return; }
          setLayoutMode('single');
          setCompositionDocument(doc => doc ? { ...doc, mediaLayout: 'legacy', detailVisible: false } : null);
          trackEvent('layout_mode_change', { mode: 'single', trigger: 'shortcut' });
          return;
        }
        if (e.key === '2') {
          if (compositionDocument?.mediaLayout === 'independent') { changeComposition({ ...compositionDocument, detailVisible: true, hiddenIds: compositionDocument.hiddenIds.filter(id => id !== 'secondary') }); return; }
          setLayoutMode('duo');
          setCompositionDocument(doc => doc ? { ...doc, mediaLayout: 'legacy', detailVisible: true } : null);
          trackEvent('layout_mode_change', { mode: 'duo', trigger: 'shortcut' });
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (textEditor.activeId) { e.preventDefault(); textEditor.remove(); return; }
          const gesture = compositionGesture.current;
          if (gesture && isAnnotation(gesture.latest.objects.find(node => node.id === gesture.id))) {
            e.preventDefault(); compositionGesture.current = null;
            const document = deleteAnnotation(gesture.latest, gesture.id);
            setCompositionDocument(document); setSelectedObject(null);
            commitTransaction({ ...gesture.base, compositionDocument: document });
            releaseExportPointers(); return;
          }
          if (compositionDocument) {
            e.preventDefault();
            if (selectedObject === 'secondary') editorHistory.applyCommand({ ...editorHistory.getLatestSnapshot(), secondarySrc: null, secondaryName: '', secondaryMediaOrigin: { kind: 'unknown' }, ...(compositionDocument.mediaLayout === 'legacy' ? { layoutMode: 'single' as const } : {}), compositionDocument: { ...compositionDocument, detailVisible: false } });
            else if (selectedObject && isAnnotation(compositionDocument.objects.find(node => node.id === selectedObject))) changeComposition(deleteAnnotation(compositionDocument, selectedObject));
            else if (selectedObject && compositionDocument.objects.some(node => node.id === selectedObject && !(node.kind === 'shape' && node.shape === 'mark'))) changeComposition({ ...compositionDocument, objects: compositionDocument.objects.filter(node => node.id !== selectedObject), order: compositionDocument.order.filter(id => id !== selectedObject) });
            return;
          }
          if (layoutMode === 'duo') {
            setSecondarySrc(null);
            setSecondaryName('');
            setLayoutMode('single');
            trackEvent('layout_mode_change', { mode: 'single', trigger: 'shortcut' });
            return;
          }
        }
        if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
          setShowShortcutsModal(prev => !prev);
          return;
        }
        if (e.key === 'Escape') {
          setShowShortcutsModal(false);
          return;
        }
      }
    };

    const keyup = (event: KeyboardEvent) => { if (event.key.startsWith('Arrow')) textEditor.endKeyboard(); };
    const blur = () => { if (compositionGesture.current) { compositionGesture.current = null; cancelTransaction(); releaseExportPointers(); } if (textEditor.hasGesture()) textEditor.cancel(); };
    window.addEventListener('keydown', handleKeyDown); window.addEventListener('keyup', keyup); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', handleKeyDown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur); };
  }, [undo, redo, handleDownload, layoutMode, secondarySrc, showExportMenu, showDemoTemplatesMenu, studioMode, textEditor, compositionDocument, selectedObject]);

  // Handle Starter Preset Template Application
  const handleApplyPreset = (preset: typeof MOCKUP_PRESETS[0]) => {
    artworkTasks.current!.clear('main');
    void artworkTasks.current!.run('main', t('sampleScreenshot'), () => decodeArtworkImage(preset.svgDataUri), image => {
      setSelectedPreset(preset.id); setImageSrc(preset.svgDataUri);
      setPrimaryMediaOrigin({ kind: 'builtin', sampleId: preset.id });
      setImageName(preset.id + '.svg');
      setImageNaturalSize({ width: image.naturalWidth, height: image.naturalHeight });
    });
    trackEvent('preset_change', { preset: preset.id, name: preset.name });
  };

  const handleApplyDesignedTemplate = async (id: CuratedTemplateId, resetDemo = false, options?: { galleryDuo?: boolean }) => {
    if (!isCuratedTemplateAvailable(id)) return;
    if (!canApplyCuratedTemplate(id, templateAccess.current)) { setShowProModal(true); return; }
    if (applyingTemplate.current || exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) return;
    const request = ++templateRequest.current;
    applyingTemplate.current = true; setPreparingTemplate(true); setTextError('');
    try {
      const initial = editorHistory.getLatestSnapshot();
      const demoInput = (before: typeof initial) => resetDemo ? { ...before, imageSrc: '', secondarySrc: null, compositionDocument: null, windowTitle: id === 'paper-launch-duo' ? 'folio.example' : id === 'calm-split' ? 'moss.example' : id === 'app-pair' ? 'shelf.example' : id === 'night-signal-duo' ? 'signal.example' : id === 'pocket-flow-duo' ? 'morrow.example' : id === 'studio-bridge' ? 'kiln.example' : id === 'editorial-story' ? 'halden.example' : id === 'feature-spotlight' ? 'motive.example' : id === 'code-preview' ? 'side-a.example' : id === 'metric-focus' ? 'north.example' : id === 'before-after' ? 'outline.example' : 'bloomboard.example', logoDataUrl: null, qrUrl: '', customBrandWatermark: '' } : before;
      const prefix = crypto.randomUUID();
      const prepared = buildCuratedSnapshot(demoInput(initial), id, prefix, locale);
      const sources = [prepared.imageSrc, ...(prepared.compositionDocument?.detailVisible && !prepared.compositionDocument.hiddenIds.includes('secondary') && prepared.secondarySrc ? [prepared.secondarySrc] : [])];
      await Promise.all([...new Set(sources)].map(src => decodeArtworkImage(src)));
      if (request !== templateRequest.current) return;
      if (!canApplyCuratedTemplate(id, templateAccess.current)) { setShowProModal(true); return; }
      if (exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) return;
      if (!equalValues(initial, editorHistory.getLatestSnapshot())) { setTextError(t('yourCanvasChangedWhilePreparingTheTemplateApply')); return; }
      let valid = false; flushSync(() => { valid = textEditor.finish(); });
      if (!valid || editorHistory.isInTransaction()) return;
      let next = buildCuratedSnapshot(demoInput(editorHistory.getLatestSnapshot()), id, prefix, locale);
      if (next.imageSrc !== prepared.imageSrc || next.secondarySrc !== prepared.secondarySrc) return;
      if (request !== templateRequest.current || !canApplyCuratedTemplate(id, templateAccess.current)) return;
      // Preserve an explicitly selected platform size (e.g. X / Product Hunt / App Store) by reflowing into it.
      // The Product Hunt gallery entry must keep 1270×760 instead of the old aspect=og reflow.
      if (!resetDemo && !options?.galleryDuo && initial.aspectRatioId !== 'auto' && initial.aspectRatioId !== 'custom') {
        const chosenSize = getCanonicalDimensions(
          initial.aspectRatioId,
          1,
          0,
          0,
          canonicalAutoW,
          canonicalAutoH,
          initial.customCanvasSize.width,
          initial.customCanvasSize.height
        );
        const adapted = adaptCuratedLayoutToCanvas({
          templateContext: next.templateContext,
          compositionDocument: next.compositionDocument,
          textDocument: next.textDocument,
          sourceSize: next.customCanvasSize,
          targetSize: chosenSize,
        });
        if (adapted.adapted) {
          next = {
            ...next,
            aspectRatioId: initial.aspectRatioId,
            compositionDocument: adapted.compositionDocument,
            textDocument: adapted.textDocument,
          };
        }
      }
      if (options?.galleryDuo) next = openProductHuntGallerySlots(next, locale);
      if (editorHistory.applyCommand(next)) { textEditor.select(null); setSelectedObject(null); setSidebarTab('style'); setShowDemoTemplatesMenu(false); }
    } catch (error) { if (request === templateRequest.current) setTextError(locale === DEFAULT_LOCALE && error instanceof Error ? error.message : t('couldNotPrepareDesignedTemplate')); }
    finally { if (request === templateRequest.current) { applyingTemplate.current = false; setPreparingTemplate(false); } }
  };

  useEffect(() => {
    const scene = sceneTemplateId(entryParams);
    if (!scene || entrySceneApplied.current || assetBusy) return;
    entrySceneApplied.current = true;
    void handleApplyDesignedTemplate(scene, false, { galleryDuo: isProductHuntGalleryEntry(entryParams) }).finally(() => setEntrySceneSettled(true));
  }, [entryParams, assetBusy]);

  useEffect(() => {
    if (sceneTemplateId(entryParams) && !entrySceneSettled) return;
    if (pendingImageOnce.current) return;
    pendingImageOnce.current = (async () => {
      const api = (window as Window & { DevSnapKitPendingImage?: { take: () => Promise<{ main: File | null; secondary: File | null } | null> } }).DevSnapKitPendingImage;
      let pending: { main: File | null; secondary: File | null } | null = null;
      try { pending = (await api?.take()) ?? null; } catch { pending = null; }
      const main = pending?.main;
      if (!main || main.size > 15 * 1024 * 1024 || !main.type.startsWith('image/')) {
        setHoldSeoPrompt(false);
        return;
      }
      trackEvent('upload_image', { name: main.name, size: main.size, type: main.type, method: 'seo_landing' });
      loadMainImage(main);
      const secondary = pending?.secondary;
      if (secondary && secondary.type.startsWith('image/') && secondary.size <= 15 * 1024 * 1024) loadSecondaryImage(secondary);
      setHoldSeoPrompt(false);
    })();
  }, [entryParams, entrySceneSettled]);

  useEffect(() => {
    if (seoFunnel !== 'text' || primaryMediaOrigin.kind !== 'user') return;
    setElementSection('text');
    setSidebarTab('text');
  }, [seoFunnel, primaryMediaOrigin.kind]);

  const handleRestoreTemplateLayout = () => {
    if (applyingTemplate.current || exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) return;
    let valid = false;
    flushSync(() => { valid = textEditor.finish(); });
    if (!valid || editorHistory.isInTransaction()) return;
    const before = editorHistory.getLatestSnapshot();
    if (before.compositionDocument?.templateId && isCuratedTemplateAvailable(before.compositionDocument.templateId)) {
      editorHistory.applyCommand(restoreCuratedLayout(before)); return;
    }
    const template = before.templateContext && getTemplate(before.templateContext.id);
    if (template) editorHistory.applyCommand(restoreTemplateLayout(before, template));
  };

  const handleApplyUrlKitDraft = useCallback(async (
    draft: UrlKitDraft,
    serial: number,
    allowOverwrite: boolean
  ): Promise<{ applied: boolean; error?: string }> => {
    if (serial !== urlKitRequestSerial.current) {
      return { applied: false };
    }
    if (exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) {
      return { applied: false, error: 'Finish the current export or image task first, then apply again.' };
    }
    const initial = editorHistory.getLatestSnapshot();
    if (!allowOverwrite && urlKitBaselineRef.current && !equalValues(urlKitBaselineRef.current, initial)) {
      return { applied: false, error: 'Canvas changed while loading draft. Confirm overwrite to apply.' };
    }

    const prefix = crypto.randomUUID();
    const isSocialOrPhAspect =
      initial.aspectRatioId !== 'auto' &&
      initial.aspectRatioId !== 'custom' &&
      initial.aspectRatioId !== 'app-store-iphone' &&
      initial.aspectRatioId !== 'app-store-ipad';

    const targetCanvasSize = isSocialOrPhAspect
      ? getCanonicalDimensions(
          initial.aspectRatioId,
          1,
          0,
          0,
          canonicalAutoW,
          canonicalAutoH,
          initial.customCanvasSize.width,
          initial.customCanvasSize.height
        )
      : undefined;

    const next = buildUrlKitSnapshot(initial, draft, prefix, {
      ...(isSocialOrPhAspect ? { preserveAspectRatioId: initial.aspectRatioId, targetCanvasSize } : {}),
    });

    if (next.imageSrc) {
      await decodeArtworkImage(next.imageSrc);
    }
    if (next.secondarySrc) {
      try {
        await decodeArtworkImage(next.secondarySrc);
      } catch {
        next.secondarySrc = null;
        if (next.compositionDocument) {
          next.compositionDocument.detailVisible = false;
        }
      }
    }
    if (next.logoDataUrl) {
      try {
        await decodeArtworkImage(next.logoDataUrl);
      } catch {
        next.logoDataUrl = null;
      }
    }

    if (serial !== urlKitRequestSerial.current) {
      return { applied: false };
    }
    if (exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) {
      return { applied: false, error: 'Canvas is busy. Try applying again.' };
    }
    const current = editorHistory.getLatestSnapshot();
    if (!allowOverwrite && urlKitBaselineRef.current && !equalValues(urlKitBaselineRef.current, current)) {
      return { applied: false, error: 'Canvas changed while preparing draft. Confirm overwrite to apply.' };
    }

    let valid = false;
    flushSync(() => { valid = textEditor.finish(); });
    if (!valid || editorHistory.isInTransaction()) {
      return { applied: false, error: 'Finish editing the current text box first.' };
    }

    if (editorHistory.applyCommand(next)) {
      textEditor.select(null);
      setSelectedObject(null);
      setSidebarTab('style');
      setShowDemoTemplatesMenu(false);
      setTextError('');
      const resolvedStyle = draft.stylePreset || draft.recommendedStyle || 'brand';
      setLastUrlKitDraft({ ...draft, stylePreset: resolvedStyle });
      setUrlKitAppliedNotice({
        active: true,
        replaced: !draft.screenshotDataUrl,
        degraded: draft.status === 'degraded',
        label: draft.screenshotLabel || 'Website hero',
      });
      trackEvent('url_kit_applied', {
        degraded: draft.status === 'degraded',
        extractor: draft.extractor,
        hasImage: Boolean(draft.screenshotDataUrl),
      });
      return { applied: true };
    }
    return { applied: false, error: 'Could not apply draft to canvas.' };
  }, [canonicalAutoH, canonicalAutoW, editorHistory, textEditor]);

  const handleSwitchUrlKitStyle = useCallback(
    (stylePreset: UrlKitStylePreset) => {
      if (!lastUrlKitDraft || exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) {
        return;
      }
      let valid = false;
      flushSync(() => {
        valid = textEditor.finish();
      });
      if (!valid || editorHistory.isInTransaction()) {
        return;
      }

      const current = editorHistory.getLatestSnapshot();
      const roles: Record<string, string | undefined> = current.templateContext?.textRoles ?? {};
      const headLayer = roles.headline ? current.textDocument.layers.find(l => l.id === roles.headline) : undefined;
      const descLayer = roles.description ? current.textDocument.layers.find(l => l.id === roles.description) : undefined;
      const eyeLayer = roles.eyebrow ? current.textDocument.layers.find(l => l.id === roles.eyebrow) : undefined;
      const ctaObj = current.compositionDocument?.objects.find(o => o.kind === 'button' && o.id === 'cta');

      const isSingleSlotTemplate = current.templateContext?.id === 'scene-producthunt';
      const userHidDetail = !isSingleSlotTemplate && current.compositionDocument?.detailVisible === false;
      const preservedSecondary = userHidDetail
        ? null
        : current.secondarySrc || lastUrlKitDraft.secondaryScreenshotDataUrl;

      const nextDraft: UrlKitDraft = {
        ...lastUrlKitDraft,
        stylePreset,
        headline: headLayer?.content?.trim() || lastUrlKitDraft.headline,
        description: descLayer ? descLayer.content.trim() : lastUrlKitDraft.description,
        eyebrow: eyeLayer?.content?.trim() || lastUrlKitDraft.eyebrow,
        ctaText: ctaObj && 'text' in ctaObj && ctaObj.text?.trim() ? ctaObj.text.trim() : lastUrlKitDraft.ctaText,
        screenshotDataUrl: current.imageSrc ? current.imageSrc : lastUrlKitDraft.screenshotDataUrl,
        secondaryScreenshotDataUrl: preservedSecondary,
        logoDataUrl: current.logoDataUrl ?? lastUrlKitDraft.logoDataUrl,
      };

      const isSocialOrPhAspect =
        current.aspectRatioId !== 'auto' &&
        current.aspectRatioId !== 'custom' &&
        current.aspectRatioId !== 'app-store-iphone' &&
        current.aspectRatioId !== 'app-store-ipad';
      const targetCanvasSize = isSocialOrPhAspect
        ? getCanonicalDimensions(
            current.aspectRatioId,
            1,
            0,
            0,
            canonicalAutoW,
            canonicalAutoH,
            current.customCanvasSize.width,
            current.customCanvasSize.height
          )
        : undefined;

      const next = buildUrlKitSnapshot(current, nextDraft, crypto.randomUUID(), {
        ...(isSocialOrPhAspect ? { preserveAspectRatioId: current.aspectRatioId, targetCanvasSize } : {}),
      });

      if (editorHistory.applyCommand(next)) {
        textEditor.select(null);
        setSelectedObject(null);
        setTextError('');
        setLastUrlKitDraft(nextDraft);
      }
    },
    [canonicalAutoH, canonicalAutoW, editorHistory, lastUrlKitDraft, textEditor]
  );

  // Handle Random Background Palette Shuffle (Pro-aware)
  const handleShuffleTheme = () => {
    // Non-pro users can ONLY pick from free gradients (!g.isPro)
    const pool = isProUnlocked 
      ? GRADIENTS 
      : GRADIENTS.filter((g) => !g.isPro);

    if (pool.length === 0) return;

    // Pick a different gradient from current if possible
    const candidates = pool.length > 1
      ? pool.filter((g) => g.id !== gradient.id)
      : pool;

    const randomIdx = Math.floor(Math.random() * candidates.length);
    const chosen = candidates[randomIdx];
    setBgType('gradient');
    setIsCustomGradient(false);
    setGradient(chosen);
    trackEvent('theme_change', { theme: chosen.id, isShuffle: true });
  };

const isPhoneTheme = windowTheme === 'iphone-17' || windowTheme === 'phone-clay';

  const renderEmptySlot2 = (customAspect?: string) => (
    <div 
      onClick={() => secondaryFileInputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsSlot2Dragging(true); }}
      onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsSlot2Dragging(false); }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsSlot2Dragging(false);
        handleSecondaryDrop(e);
      }}
      className={`w-full ${customAspect || (isPhoneTheme ? 'h-full aspect-[393/852]' : 'aspect-[16/10]')} rounded-2xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center p-6 text-center select-none group ${
        isSlot2Dragging
          ? 'border-indigo-400 bg-indigo-500/10 scale-[1.02]'
          : 'border-white/20 bg-white/[0.03] hover:border-white/40 hover:bg-white/[0.06]'
      }`}
      title={t('clickDropOrCtrlVToAddSecond')}
    >
      <div className="w-12 h-12 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white/80 group-hover:scale-110 group-hover:bg-indigo-500/20 group-hover:text-white transition-all shadow-lg mb-3">
        <Plus className="w-6 h-6" />
      </div>
      <div className="text-sm font-semibold text-white/90 mb-1">{t('dropOrPaste')}</div>
      <div className="text-[11px] text-white/50">{t('imagesScreenshots')}</div>
    </div>
  );

  const blockTextUntilUpload = seoFunnel === 'text' && primaryMediaOrigin.kind !== 'user';
  const showSeoReplacePrompt = Boolean(seoFunnel) && primaryMediaOrigin.kind !== 'user' && !holdSeoPrompt;

  latestExportInputs.current = { artwork: artworkProps(), snapshot: currentSnapshot,
    auto: { width: canonicalAutoW, height: canonicalAutoH }, custom: customCanvasSize };

  const isBuiltinMainImage = primaryMediaOrigin.kind === 'builtin';
  const isDuoActive = layoutMode === 'duo' || Boolean(
    compositionDocument?.mediaLayout === 'independent' &&
    compositionDocument.detailVisible &&
    !compositionDocument.hiddenIds.includes('secondary')
  );
  const mobileTabLabel: Record<typeof sidebarTab, string> = {
    style: t('frame'),
    background: t('canvas'),
    text: t('elements'),
    brand: t('brand'),
    export: t('export'),
  };

  return (
    <div onPointerDownCapture={guardEditorAction} onClickCapture={guardEditorAction} onChangeCapture={guardEditorAction} onDropCapture={guardEditorAction}
      onInputCapture={guardExportMutation} onKeyDownCapture={guardExportMutation} onPasteCapture={guardExportMutation}
      onPointerMoveCapture={guardExportMutation} onPointerUpCapture={event => { guardExportMutation(event); capturedPointers.current.delete(event.pointerId); }}
      onPointerCancelCapture={event => { guardExportMutation(event); capturedPointers.current.delete(event.pointerId); }}
      {...(isExporting ? { inert: '' } : {})} aria-busy={isExporting}
      data-mobile-studio={mobileSheet.isMobile && studioMode === 'mockup' ? 'true' : undefined}
      className={`min-h-screen ${themeMode === 'light' ? 'theme-light bg-slate-50 text-slate-900' : 'theme-dark bg-slate-950 text-slate-100'} flex flex-col font-sans selection:bg-indigo-500 selection:text-white transition-colors duration-200`}>
      
      {/* Top Navbar (Edge-to-Edge Desktop Studio Header / Compact Mobile Studio Header) */}
      <header className="editor-header border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md sticky top-0 z-40">
        <div className="w-full px-2.5 sm:px-4 lg:px-6 h-14 lg:h-16 flex items-center justify-between gap-1.5 sm:gap-4 relative">
          
          {/* Left: Brand */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 z-10 min-w-0">
            <div className="w-7 h-7 lg:w-9 lg:h-9 rounded-lg lg:rounded-xl bg-slate-900 border border-slate-800 p-1 lg:p-1.5 shadow-md flex items-center justify-center relative overflow-hidden group shrink-0">
              <div className="absolute inset-0 bg-gradient-to-tr from-indigo-500/20 to-cyan-500/20 opacity-80 group-hover:opacity-100 transition-opacity" />
              <svg className="w-full h-full relative z-10" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <rect x="3" y="3" width="18" height="18" rx="5" stroke="#6366F1" strokeWidth="2" />
                <rect x="8" y="8" width="8" height="8" rx="2" fill="#06B6D4" />
                <path d="M2 7V4H5" stroke="#818CF8" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M19 4H22V7" stroke="#06B6D4" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M22 17V20H19" stroke="#06B6D4" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M5 20H2V17" stroke="#818CF8" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className={`${mobileSheet.isMobile ? (textEditor.editingId ? 'hidden min-[390px]:inline ' : 'hidden min-[360px]:inline ') : ''}font-extrabold text-sm lg:text-base tracking-tight text-white whitespace-nowrap`}>
                DevSnap<span className="text-cyan-400">Kit</span>
              </span>
              <span className="hidden lg:inline-flex text-[11px] font-semibold tracking-wider px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-400 border border-slate-700/60 whitespace-nowrap">
                Studio
              </span>
            </div>
          </div>

          {/* Right: Desktop Actions OR Compact Mobile Studio Actions */}
          {!mobileSheet.isMobile ? (
            <div className="flex items-center gap-2 shrink-0 z-10">
              {/* Subscription & License Combo Pill */}
              {!isProUnlocked ? (
                <div className="pro-header-actions">
                  {/* Pro CTA Segment */}
                  <button
                    type="button"
                    onClick={() => setShowProModal(true)}
                    className="pro-upgrade-button"
                    title={locale === DEFAULT_LOCALE ? productCopy.tooltip : t('productTooltip', { price: proPricing.displayPrice })}
                  >
                    <Sparkles size={15} />
                    <span className="pro-upgrade-label">{t('upgradeToPro')}</span><span className="pro-early-bird">{t('earlyBird')}</span><span className="pro-price">{proPricing.displayPrice}</span>
                  </button>

                  {/* Key / License Segment */}
                  <button
                    type="button"
                    onClick={() => { setClaimModalTab('key'); setShowClaimModal(true); }}
                    className="pro-key-button"
                    title={t('activateOrRedeemLicenseKey')}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t('key')}</span>
                  </button>
                </div>
              ) : (
                <div className="h-8 inline-flex items-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 shadow-xs overflow-hidden">
                  <div className="h-full px-2.5 flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>PRO</span>
                  </div>
                  <div className="h-3.5 w-[1px] bg-emerald-500/30 shrink-0" />
                  <button
                    type="button"
                    onClick={() => { setClaimModalTab('key'); setShowClaimModal(true); }}
                    className="h-full px-2 flex items-center gap-1 text-xs font-medium text-emerald-700/80 dark:text-emerald-300/80 hover:text-emerald-900 dark:hover:text-emerald-100 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                    title={t('manageLicenseKey')}
                  >
                    <KeyRound className="w-3 h-3" />
                    <span className="hidden sm:inline">{t('key')}</span>
                  </button>
                </div>
              )}

              {/* Subtle Divider */}
              <div className="h-4 w-[1px] bg-slate-200 dark:bg-white/10 mx-0.5 hidden sm:block" />

              <details
                className="relative"
                onKeyDown={event => {
                  if (event.key !== 'Escape' || !event.currentTarget.open) return;
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }}
                onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                }}
              >
                <summary
                  data-studio-lang-trigger
                  aria-label={t('languageMenu', { language: SUPPORTED_LOCALES[locale].nativeName })}
                  className="h-8 px-2 rounded-lg border border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-all flex items-center gap-1.5 text-xs font-semibold cursor-pointer list-none [&::-webkit-details-marker]:hidden"
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  {SUPPORTED_LOCALES[locale].shortLabel}
                  <span aria-hidden="true">▾</span>
                </summary>
                <div className="absolute right-0 top-full z-50 mt-2 min-w-32 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900 p-1 shadow-lg">
                  {Object.values(SUPPORTED_LOCALES).map(option => (
                    <button
                      key={option.code}
                      type="button"
                      data-studio-lang-option={option.code}
                      lang={option.code}
                      aria-current={locale === option.code ? 'true' : undefined}
                      disabled={isLoadingLocale}
                      className="w-full rounded-lg px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 aria-[current=true]:font-bold cursor-pointer"
                      onClick={event => {
                        const menu = event.currentTarget.closest('details');
                        if (menu) {
                          menu.open = false;
                          menu.querySelector('summary')?.focus();
                        }
                        void setLocale(option.code as keyof typeof SUPPORTED_LOCALES);
                      }}
                    >
                      {option.nativeName}
                    </button>
                  ))}
                </div>
              </details>

              {/* Theme Toggle Button (Light / Dark) - Minimalist Icon Button */}
              <button
                type="button"
                onClick={() => {
                  const nextTheme = themeMode === 'light' ? 'dark' : 'light';
                  setThemeMode(nextTheme);
                  trackEvent('theme_mode_toggle', { mode: nextTheme });
                }}
                className="h-8 w-8 rounded-lg border border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer shadow-xs active:scale-[0.98]"
                title={themeMode === 'light' ? t('switchToDarkTheme') : t('switchToLightTheme')}
                aria-label={themeMode === 'light' ? t('switchToDarkTheme') : t('switchToLightTheme')}
              >
                {themeMode === 'light' ? (
                  <Moon className="w-4 h-4 text-slate-700" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400" />
                )}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 shrink-0 z-20 relative">
              {textEditor.editingId ? (
                <button
                  type="button"
                  data-mobile-text-done
                  data-text-editor-ui
                  aria-label={t('doneEditingText')}
                  onClick={() => textEditor.finish()}
                  className="mobile-header-done-btn h-11 min-h-[44px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer active:scale-[0.98] shadow-xs"
                  title={t('finishEditingText')}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('done')}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={t('undo')}
                    onClick={() => {
                      undo();
                      trackEvent('undo_action', { trigger: 'mobile_header' });
                    }}
                    disabled={!canUndo}
                    title={t('undoCtrlZZ')}
                    className={`mobile-header-icon-btn h-11 min-h-[44px] w-[34px] min-[390px]:w-10 rounded-lg border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer ${
                      canUndo ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 opacity-40 cursor-not-allowed'
                    }`}
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('redo')}
                    onClick={() => {
                      redo();
                      trackEvent('redo_action', { trigger: 'mobile_header' });
                    }}
                    disabled={!canRedo}
                    title={t('redoCtrlShiftZZ')}
                    className={`mobile-header-icon-btn h-11 min-h-[44px] w-[34px] min-[390px]:w-10 rounded-lg border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer ${
                      canRedo ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 opacity-40 cursor-not-allowed'
                    }`}
                  >
                    <Redo2 className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  const nextTheme = themeMode === 'light' ? 'dark' : 'light';
                  setThemeMode(nextTheme);
                  trackEvent('theme_mode_toggle', { mode: nextTheme });
                }}
                className="mobile-header-icon-btn h-11 min-h-[44px] w-[34px] min-[390px]:w-10 rounded-lg border border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer shadow-xs active:scale-[0.98]"
                title={themeMode === 'light' ? t('switchToDarkTheme') : t('switchToLightTheme')}
                aria-label={themeMode === 'light' ? t('switchToDarkTheme') : t('switchToLightTheme')}
              >
                {themeMode === 'light' ? (
                  <Moon className="w-4 h-4 text-slate-700" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (textEditor.session?.composing) return;
                  if (!textEditor.finish()) return;
                  if (sidebarTab === 'export' && mobileSheet.sheetState !== 'collapsed') {
                    mobileSheet.collapseSheet();
                  } else {
                    switchInspectorTab('export');
                    mobileSheet.openExportSheet();
                  }
                }}
                disabled={isExporting}
                aria-expanded={isMobileExportOpen}
                className={`export-trigger-btn mobile-header-export-btn h-11 min-h-[44px] px-2.5 min-[390px]:px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${
                  isMobileExportOpen ? 'is-open' : ''
                }`}
                title={t('downloadImageWithExportOptions')}
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{t('export')}</span>
              </button>

              <button
                type="button"
                data-mobile-more-trigger
                aria-label={t('moreOptions')}
                aria-expanded={mobileSheet.moreMenuOpen}
                onClick={() => mobileSheet.setMoreMenuOpen(prev => !prev)}
                className="mobile-header-icon-btn h-11 min-h-[44px] w-[34px] min-[390px]:w-10 rounded-lg border border-white/10 inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                title={t('moreOptions')}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {mobileSheet.moreMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => mobileSheet.setMoreMenuOpen(false)} />
                  <div
                    data-mobile-more-menu
                    role="menu"
                    aria-label={t('studioOptions')}
                    className="mobile-more-menu absolute right-0 top-full mt-2 w-60 max-w-[calc(100vw-20px)] rounded-2xl border border-slate-700/80 bg-slate-900 p-2.5 shadow-2xl z-50 space-y-1.5"
                  >
                    {!isProUnlocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          mobileSheet.setMoreMenuOpen(false);
                          setShowProModal(true);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 shrink-0" />
                          <span>{t('upgradeToPro')}</span>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white/20 text-[11px] font-mono">{proPricing.displayPrice}</span>
                      </button>
                    ) : (
                      <div className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>{t('proUnlocked')}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        mobileSheet.setMoreMenuOpen(false);
                        setClaimModalTab('key');
                        setShowClaimModal(true);
                      }}
                      className="mobile-more-item w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <KeyRound className="w-4 h-4 shrink-0 text-indigo-400" />
                      <span>{isProUnlocked ? t('manageLicenseKey') : t('activateLicenseKey')}</span>
                    </button>

                    <button
                      type="button"
                      data-mobile-shuffle
                      onClick={() => {
                        mobileSheet.setMoreMenuOpen(false);
                        handleShuffleTheme();
                      }}
                      title={t('randomizeGradientFrameStyle')}
                      className="mobile-more-item w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <Shuffle className="w-4 h-4 shrink-0 text-amber-400" />
                      <span>{t('shuffleStyle')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        mobileSheet.setMoreMenuOpen(false);
                        handleReset();
                      }}
                      title={t('resetDefaultStylingCanvasTextIsPreserved')}
                      className="mobile-more-item w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw className="w-4 h-4 shrink-0 text-slate-400" />
                      <span>{t('resetStyling')}</span>
                    </button>

                    <div className="border-t border-slate-200 dark:border-white/10 pt-2" role="group" aria-label={t('language')}>
                      <div className="px-3 text-[11px] font-semibold">{t('language')}</div>
                      <div className="grid grid-cols-2 gap-1">
                        {Object.values(SUPPORTED_LOCALES).map(option => (
                          <button
                            key={option.code}
                            type="button"
                            className="mobile-more-item min-h-[44px] flex-1 rounded-lg px-2 text-xs aria-[current=true]:font-bold"
                            data-mobile-lang-option={option.code}
                            lang={option.code}
                            aria-current={locale === option.code ? 'true' : undefined}
                            disabled={isLoadingLocale}
                            onClick={() => {
                              mobileSheet.setMoreMenuOpen(false);
                              void setLocale(option.code as keyof typeof SUPPORTED_LOCALES);
                            }}
                          >
                            {option.nativeName}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pt-1 mt-1 border-t border-slate-200 dark:border-white/10 flex items-center justify-between px-2 py-1 text-[11px] opacity-75">
                      <a href="/privacy/" target="_blank" rel="noopener" className="hover:underline">{t('privacy')}</a>
                      <a href="/terms/" target="_blank" rel="noopener" className="hover:underline">{t('terms')}</a>
                      <button
                        type="button"
                        onClick={() => {
                          mobileSheet.setMoreMenuOpen(false);
                          setActiveLegalModal('contact');
                        }}
                        className="hover:underline cursor-pointer"
                      >
                        {t('contact')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

        </div>
      </header>

      {studioMode === 'poster' && <PosterEditor isProUnlocked={isProUnlocked} onRequestPro={() => setShowProModal(true)} />}
      <div hidden={studioMode !== 'mockup'} className={studioMode === 'mockup' ? 'flex-1 min-h-0 flex flex-col' : undefined}>
      {/* Main Studio Workspace - Edge-to-Edge Shots.so Layout */}
      <main className="studio-workspace flex-1 w-full flex flex-col lg:flex-row lg:h-[calc(100vh-64px)] lg:overflow-hidden bg-[#08090d]">
        
        {/* Left: Expansive Studio Canvas Viewport */}
        <section 
          data-keyboard-editing={mobileSheet.isMobile && mobileSheet.isKeyboardOpen ? 'true' : undefined}
          onDrop={(e) => {
            setIsDraggingFile(false);
            handleDrop(e);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
            setIsDraggingFile(false);
          }}
          className="studio-canvas-viewport flex-1 min-w-0 flex flex-col items-center pt-2 pb-2 px-2 sm:px-6 lg:px-8 relative overflow-hidden studio-canvas-grid select-none"
        >
          {/* Drag Overlay Hint */}
          {isDraggingFile && (
            <div className="absolute inset-0 z-50 bg-indigo-950/85 backdrop-blur-md border-2 border-dashed border-indigo-400 flex flex-col items-center justify-center pointer-events-none transition-all">
              <Upload className="w-12 h-12 text-indigo-300 mb-3 animate-bounce" />
              <p className="text-base font-bold text-white tracking-wide">{t('dropScreenshotHereToLoadInstantly')}</p>
              <p className="text-xs text-indigo-300/80 mt-1">{t('pngJpgWebpSvg100ClientSideIn')}</p>
            </div>
          )}


          
          {/* Top Stage Bar: Left Size Picker · Center Utility Toolbar (Desktop) · Right Standalone AI Launch CTA */}
          <div data-stage-top-bar className="w-full max-w-[1180px] shrink-0 mb-1 lg:mb-1.5 flex flex-nowrap lg:flex-wrap xl:flex-nowrap items-center justify-between gap-1.5 lg:gap-2 z-20 min-w-0">
            <div className="flex items-center min-w-0">
              <PlatformSizePicker
                activeAspectId={aspectRatio.id}
                canvasSize={canvasLogicalSize}
                autoSize={{ width: canonicalAutoW, height: canonicalAutoH }}
                customSize={customCanvasSize}
                light={themeMode === 'light'}
                onSelectPreset={id => {
                  handleSelectCanvasSize(id);
                }}
                onApplyCustomSize={size => applyCustomCanvasSize(size)}
              />
            </div>

          {/* Center Canvas Utility Bar: Text, History, Shortcuts, Export (Desktop Only; Mobile uses Compact Header & Bottom Sheet) */}
          {!mobileSheet.isMobile && (
          <div data-canvas-toolbar className="relative shrink-0 flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#0c0d14]/85 backdrop-blur-xl border border-white/10 shadow-lg z-20">
            <button type="button" aria-label={blockTextUntilUpload ? t('uploadYourScreenshotBeforeAddingText') : t('addText')} disabled={isExporting || textDocument.layers.length >= 20}
              onClick={() => {
                if (blockTextUntilUpload) { fileInputRef.current?.click(); return; }
                finishCompositionEdit(); setSelectedObject(null); setElementSection('text'); setSidebarTab('text'); textEditor.add();
              }}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1 text-xs disabled:opacity-40"
              title={blockTextUntilUpload ? t('uploadYourScreenshotBeforeAddingText') : t('addTextToTheCanvas')}><Type className="w-4 h-4" /><span className="text-[11px] font-medium">{blockTextUntilUpload ? t('uploadScreenshot') : t('addText')}</span></button>
            <div className="h-3.5 w-px bg-white/10 mx-0.5" />
            {/* Undo Button (F1) */}
            <button
              type="button"
              aria-label={t('undo')}
              onClick={() => {
                undo();
                trackEvent('undo_action', { trigger: 'canvas_toolbar' });
              }}
              disabled={!canUndo}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs ${
                canUndo
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 opacity-40 cursor-not-allowed'
              }`}
              title={t('undoCtrlZZ')}
            >
              <Undo2 className="w-4 h-4" />
              <span className="hidden 2xl:inline text-[11px] font-medium pr-0.5">{t('undo')}</span>
            </button>

            {/* Redo Button (F1) */}
            <button
              type="button"
              aria-label={t('redo')}
              onClick={() => {
                redo();
                trackEvent('redo_action', { trigger: 'canvas_toolbar' });
              }}
              disabled={!canRedo}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs ${
                canRedo
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 opacity-40 cursor-not-allowed'
              }`}
              title={t('redoCtrlShiftZZ')}
            >
              <Redo2 className="w-4 h-4" />
              <span className="hidden 2xl:inline text-[11px] font-medium pr-0.5">{t('redo')}</span>
            </button>

            <div className="h-3.5 w-[1px] bg-white/10 mx-0.5" />

            {/* Keyboard Shortcuts Button (F2) */}
            <button
              type="button"
              aria-label={t('shortcuts')}
              onClick={() => setShowShortcutsModal(true)}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1 text-xs"
              title={t('keyboardShortcuts')}
            >
              <Keyboard className="w-4 h-4" />
              <span className="hidden 2xl:inline text-[11px] font-medium pr-0.5">{t('shortcuts')}</span>
              <kbd className="hidden sm:inline text-[11px] text-white/80 font-mono bg-white/10 border border-white/20 px-1 rounded">?</kbd>
            </button>

            <div className="h-3.5 w-[1px] bg-white/10 mx-0.5" />

            {/* Copy Button */}
            <button
              type="button"
              onClick={handleCopyClipboard}
              disabled={isExporting}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1 text-xs"
              title={t('copy2xRetinaImageDirectlyToClipboard')}
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span className="hidden sm:inline text-[11px] font-medium pr-0.5">{copied ? t('copied') : t('copy')}</span>
            </button>

            <div className="h-3.5 w-[1px] bg-white/10 mx-0.5" />

            {/* Download / Export Button with Popover */}
            <div className="sm:relative">
              <button
                type="button"
                onClick={() => setShowExportMenu(!showExportMenu)}
                disabled={isExporting}
                className={`export-trigger-btn p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs ${
                  showExportMenu
                    ? 'text-white bg-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                } disabled:opacity-40 disabled:cursor-not-allowed`}
                title={t('downloadImageWithExportOptions')}
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline text-[11px] font-medium pr-0.5">{t('download')}</span>
              </button>

              {/* Export Popover Layer */}
              {showExportMenu && (
                <>
                  {/* Backdrop click-outside dismisser */}
                  <div
                    className="fixed inset-0 z-40 bg-black/15 backdrop-blur-[0.5px]"
                    onClick={() => setShowExportMenu(false)}
                  />

                  <div className="export-popover absolute left-1/2 -translate-x-1/2 sm:left-auto sm:right-0 sm:translate-x-0 top-full mt-2 w-72 max-w-[calc(100vw-32px)] bg-slate-900 border border-slate-700/80 rounded-2xl p-4 shadow-2xl z-50 space-y-3.5">
                    <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{t('exportSettings')}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowExportMenu(false)}
                        className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
                        title={t('close')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Resolution Scale */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-slate-300">{t('resolution')}</label>
                        <span className="text-[11px] text-indigo-300 font-mono font-bold bg-indigo-950/80 px-1.5 py-0.5 rounded border border-indigo-700/50">
                          {dynamicExportDimensions.width} × {dynamicExportDimensions.height}
                        </span>
                      </div>
                      <div className={`grid ${sceneExport.exactSizeLabel ? 'grid-cols-2' : 'grid-cols-3'} gap-1.5`}>
                        {[
                          { scale: 1, label: 'Free 1x' },
                          { scale: 2, label: aspectRatio.id === '16-9' ? t('freeQhd') : t('free2x') },
                          { scale: 4, label: aspectRatio.id === '4-3' ? 'Pro 3.2K' : 'Pro 4K', isPro: true },
                        ].map((res) => (
                          <button
                            key={res.scale}
                            type="button"
                            data-export-scale={res.scale}
                            aria-pressed={exportScale === res.scale}
                            onClick={() => {
                              if (res.isPro && !isProUnlocked) {
                                setShowProModal(true);
                                return;
                              }
                              setExportScale(res.scale);
                            }}
                            className={`${res.scale === 1 && sceneExport.exactSizeLabel ? 'col-span-2 flex-wrap' : ''} py-1.5 px-1 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                              exportScale === res.scale
                                ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200 font-bold'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span>{res.label}</span>
                            {res.scale === 1 && sceneExport.exactSizeLabel && <span className="text-[10px] font-normal">{sceneExport.exactSizeLabel}</span>}
                            {res.isPro && !isProUnlocked && <Lock className="w-2.5 h-2.5 text-amber-400" />}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* File Format */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-slate-300">{t('format')}</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['png', 'webp', 'jpeg'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => setExportFormat(fmt)}
                            className={`py-1.5 rounded-lg text-xs font-semibold uppercase border transition-all cursor-pointer active:scale-[0.98] ${
                              exportFormat === fmt
                                ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300 font-bold'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {fmt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Primary Action Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        handleDownload();
                      }}
                      disabled={isExporting}
                      className="w-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold py-2.5 rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
                    >
                      <Download className="w-4 h-4" />
                      <span>{isExporting ? t('exporting') : t('downloadAtSize', { resolution: exportResolutionLabel, ...dynamicExportDimensions })}</span>
                    </button>

                    {/* Quick Launch Pack ZIP CTA inside Export Popover */}
                    <button
                      type="button"
                      data-export-launch-pack-popover
                      onClick={() => {
                        setShowExportMenu(false);
                        if (!isProUnlocked) {
                          setShowProModal(true);
                          return;
                        }
                        handleDownloadLaunchPackZip(LAUNCH_PACK_PRESETS[0].aspectIds);
                      }}
                      disabled={isExporting}
                      className="w-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 text-xs font-semibold py-2 px-3 rounded-xl transition-all flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-1.5">
                        {isProUnlocked ? <Layers className="w-3.5 h-3.5 text-amber-300" /> : <Lock className="w-3.5 h-3.5 text-amber-300" />}
                        <span>{t('launchPackZip4Sizes')}</span>
                      </span>
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200">
                        {isProUnlocked ? 'ZIP' : 'PRO'}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          )}

          <div className="flex items-center shrink-0">
            {urlKitConfig?.enabled && (
              <button
                type="button"
                data-from-url-trigger
                aria-label={t('aiLaunchFromUrl')}
                disabled={isExporting || preparingTemplate}
                onClick={() => {
                  setAutoStartUrlKit(false);
                  setPrefilledUrlKitUrl('');
                  setShowFromUrlModal(true);
                }}
                className="ai-launch-hero-btn group"
                title={t('aiLaunchFromUrlCaptureYourWebsiteCraft')}
              >
                <span className="ai-launch-hero-btn__icon" aria-hidden="true">
                  <AiLaunchIcon className="w-3.5 h-3.5" />
                </span>
                <span className="ai-launch-hero-btn__label">
                  <span className="hidden sm:inline">{t('aiLaunchFromUrl')}</span>
                  <span className="sm:hidden">{t('aiUrl')}</span>
                </span>
                <span className="ai-launch-hero-btn__arrow" aria-hidden="true">↗</span>
              </button>
            )}
          </div>
          </div>

          {templateContext && getTemplate(templateContext.id) && <div data-template-status className="w-full flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs py-1 text-slate-600 dark:text-slate-300">
            <span>{t('templateApplied', { template: getTemplate(templateContext.id)!.name })}</span>
            <button type="button" onClick={handleRestoreTemplateLayout} disabled={isExporting} title={t('restoreTemplateLayoutKeepingYourContentAndStyles')} className="underline underline-offset-2 cursor-pointer text-indigo-600 dark:text-indigo-300 disabled:opacity-50">{t('restoreLayout')}</button>
          </div>}
          {urlKitAppliedNotice.active && !urlKitAppliedNotice.replaced && ['scene-producthunt', 'editorial-honey', 'night-signal-duo', 'feature-spotlight', 'paper-launch-duo', 'calm-split'].includes(compositionDocument?.templateId || '') && (
            <div data-url-kit-hero-notice className="w-full flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-xs py-1 text-slate-700 dark:text-slate-200">
              <span>{t('urlHeroApplied', { label: urlKitAppliedNotice.label === 'Product UI preview' ? t('productUiPreview') : t('websiteHero') })}</span>
              <button
                type="button"
                data-url-kit-replace-hero
                onClick={() => fileInputRef.current?.click()}
                className="underline underline-offset-2 font-semibold cursor-pointer text-indigo-600 dark:text-indigo-300"
              >
                {t('replaceWithProductScreenshot')}
              </button>
              {lastUrlKitDraft && (
                <div className="inline-flex flex-wrap items-center gap-1 pl-2 border-l border-slate-300 dark:border-slate-700" role="group" aria-label={t('switchUrlLayoutArchetype')}>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-0.5">{t('layout')}</span>
                  {URL_KIT_STYLE_OPTIONS.map(opt => {
                    const activeStyle = (lastUrlKitDraft.stylePreset || lastUrlKitDraft.recommendedStyle || 'brand') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-url-kit-canvas-style={opt.id}
                        disabled={isExporting}
                        onClick={() => handleSwitchUrlKitStyle(opt.id)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                          activeStyle
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {urlKitLayoutCopy(opt.id, t).label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {/* Canvas Node Captured by html-to-image */}
          {textError && <p data-text-export-error role="alert" className="w-full rounded-lg border border-red-400 bg-slate-900 p-2 text-xs text-red-200 whitespace-pre-wrap">{textError}</p>}
          {!!Object.keys(textLayout.issues).length && <div data-text-layout-errors data-text-editor-ui data-export-ignore="true" role="alert" className="w-full rounded-lg border border-red-400 bg-slate-900 p-2 text-xs text-red-200">
            <p>{t('textIssueCount', { count: Object.keys(textLayout.issues).length })}</p>
            {Object.entries(textLayout.issues).map(([id, issue]) => <button type="button" key={id} className="block underline py-1" onClick={() => textEditor.select(id)}>{t('textIssueLocate', { number: textDocument.layers.findIndex(layer => layer.id === id) + 1, issue: locale === DEFAULT_LOCALE ? issue : t('textIssueGeneric') })}</button>)}
            {textLayout.recovery && <button type="button" data-text-size-recovery className="rounded bg-indigo-600 text-white px-3 py-2" onClick={textLayout.recovery.restore}>{locale === DEFAULT_LOCALE ? textLayout.recovery.label : t('textRestoreSize')}</button>}
          </div>}
          {showSeoReplacePrompt && <div data-seo-replace-prompt role="status" className="seo-replace-prompt">
            <span className="seo-replace-badge">{t('demo')}</span>
            <p>{blockTextUntilUpload
              ? t('thisSampleIsNotYourScreenshotUploadYour')
              : seoFunnel === 'producthunt'
                ? t('slot1IsASampleUploadYourScreenshots')
                : t('thisIsASampleScreenshotNotYourFinished')}</p>
            <button type="button" onClick={() => fileInputRef.current?.click()}>{t('uploadYourScreenshot')}</button>
          </div>}
          <CanvasStage width={canvasLogicalSize.width} height={canvasLogicalSize.height} freezePreviewWhileEditing={!!textEditor.editingId || textEditor.gesturing} onDeselect={() => textEditor.select(null)}>
          <MockupArtwork {...artworkProps()} editingTextId={textEditor.editingId} onObjectPointerDown={(id, event) => { if (isAnnotation(compositionDocument?.objects.find(node => node.id === id))) startCompositionGesture(id, event); else selectObject(id); }} onObjectPointerMove={moveCompositionGesture} onObjectPointerEnd={finishCompositionGesture} />
          {compositionDocument && <CompositionOverlay document={compositionDocument} selected={selectedObject} size={canvasLogicalSize} onStart={startCompositionGesture} onMove={moveCompositionGesture} onEnd={finishCompositionGesture} />}
          <CanvasTextOverlay compositionHitTargets={!!compositionDocument} document={compositionDocument ? { ...textDocument, layers: textDocument.layers.filter(layer => !compositionDocument.hiddenIds.includes(layer.id)) } : textDocument} size={canvasLogicalSize} activeId={textEditor.activeId} editingId={textEditor.editingId}
            onArtworkHit={id => { if (!textEditor.finish()) return; selectObject(id); if (id === 'main' || id === 'secondary') (id === 'main' ? fileInputRef : secondaryFileInputRef).current?.click(); }}
            recoveryMessage={textEditor.session?.error || (textEditor.session?.composing ? textEditor.message : '')}
            issues={textLayout.issues} onGestureStart={(id, kind, scale) => { finishCompositionEdit(); const token = textEditor.beginGesture(id, kind, scale); if (token !== false) { setSelectedObject(null); setElementSection('text'); setSidebarTab('text'); if (mobileSheet.isMobile && mobileSheet.sheetState === 'collapsed') mobileSheet.openSheet('half'); } return token; }} onGestureMove={textEditor.moveGesture}
            onGestureActive={textEditor.hasGesture}
            draft={textEditor.session?.kind === 'content' ? textEditor.session.value : ''} light={themeMode === 'light'}
            onEdit={id => { finishCompositionEdit(); setSelectedObject(null); setElementSection('text'); setSidebarTab('text'); if (mobileSheet.isMobile && mobileSheet.sheetState === 'collapsed') mobileSheet.openSheet('half'); textEditor.edit(id); }} onChange={textEditor.change} onDone={textEditor.finish} onCancel={textEditor.cancel} onDeselect={() => textEditor.select(null)} />

          {/* Floating Bottom Studio Dock */}
          </CanvasStage>
          <div data-canvas-dock className="mt-1 lg:mt-2 flex flex-wrap lg:flex-nowrap items-center justify-center gap-2 z-20 shrink-0 max-w-full">
            {/* Independent slots are not the legacy paired-device layouts. */}
            {compositionDocument?.mediaLayout === 'independent' ? <div data-independent-media-status className="dock-mode-switch flex items-center gap-2 rounded-xl border border-white/15 bg-black/40 px-2 h-11 lg:h-9 text-xs text-white shrink-0">
              <span>{compositionDocument.detailVisible && !compositionDocument.hiddenIds.includes('secondary') ? t('mainDetail') : t('mainOnly')}</span>
              <button type="button" className="rounded bg-white/10 px-2 py-1 cursor-pointer hover:bg-white/20" onClick={() => changeComposition({ ...compositionDocument, detailVisible: !(compositionDocument.detailVisible && !compositionDocument.hiddenIds.includes('secondary')), hiddenIds: compositionDocument.hiddenIds.filter(id => id !== 'secondary') })}>{compositionDocument.detailVisible && !compositionDocument.hiddenIds.includes('secondary') ? t('hideDetailImage') : t('showDetailImage')}</button>
            </div> : <div className="dock-mode-switch flex items-center bg-black/40 border border-white/10 p-0.5 rounded-xl backdrop-blur-md shrink-0 h-11 lg:h-9">
              <button
                type="button"
                onClick={() => {
                  setLayoutMode('single');
                  setCompositionDocument(doc => doc ? { ...doc, mediaLayout: 'legacy', detailVisible: false } : null);
                  trackEvent('layout_mode_change', { mode: 'single' });
                }}
                className={`h-full px-2 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  layoutMode === 'single'
                    ? 'bg-white/15 text-white border border-white/20 shadow-sm'
                    : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                }`}
                title={t('singleShot1Image')}
              >
                <Square className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('single')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLayoutMode('duo');
                  setCompositionDocument(doc => doc ? { ...doc, mediaLayout: 'legacy', detailVisible: true } : null);
                  trackEvent('layout_mode_change', { mode: 'duo' });
                }}
                className={`h-full px-2 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  layoutMode === 'duo'
                    ? 'bg-white/15 text-white border border-white/20 shadow-sm'
                    : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                }`}
                title={t('dualShots2Images')}
              >
                <div className="flex items-center -space-x-1">
                  <Square className="w-3 h-3 opacity-80" />
                  <Square className="w-3 h-3" />
                </div>
                <span className="hidden sm:inline">{t('duo')}</span>
              </button>
            </div>}

            {/* Replace Image and the template gallery are separate actions. */}
            <div className="dock-replace relative flex items-center gap-1.5 shrink-0 h-11 lg:h-9">
              {mobileSheet.isMobile ? (
                isDuoActive ? (
                  <>
                    <button
                      type="button"
                      data-mobile-replace-slot="main"
                      data-seo-replace={showSeoReplacePrompt ? 'primary' : undefined}
                      onClick={() => {
                        setSelectedObject('main');
                        fileInputRef.current?.click();
                      }}
                      className={`mobile-dock-upload-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer active:scale-[0.98] h-full whitespace-nowrap ${
                        selectedObject !== 'secondary' ? 'is-active-slot' : ''
                      }`}
                      title={t('uploadScreenshotFromComputer')}
                      aria-label={t('replaceImage1')}
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('img1')}</span>
                    </button>
                    <button
                      type="button"
                      data-mobile-replace-slot="secondary"
                      onClick={() => {
                        setSelectedObject('secondary');
                        secondaryFileInputRef.current?.click();
                      }}
                      className={`mobile-dock-upload-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer active:scale-[0.98] h-full whitespace-nowrap ${
                        selectedObject === 'secondary' ? 'is-active-slot' : ''
                      }`}
                      title={t('uploadOrReplaceSecondScreenshot')}
                      aria-label={t('replaceImage2')}
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>{secondarySrc ? t('img2') : t('addImg2')}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-mobile-replace-slot="main"
                    data-seo-replace={showSeoReplacePrompt ? 'primary' : undefined}
                    onClick={() => fileInputRef.current?.click()}
                    className="mobile-dock-upload-btn mobile-dock-upload-primary flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all shadow-sm cursor-pointer active:scale-[0.98] h-full whitespace-nowrap"
                    title={t('uploadScreenshotFromComputer')}
                    aria-label={showSeoReplacePrompt ? t('uploadYourScreenshot') : isBuiltinMainImage ? t('uploadImage') : t('replaceImage')}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>{showSeoReplacePrompt || isBuiltinMainImage ? t('upload') : t('replace')}</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  data-seo-replace={showSeoReplacePrompt ? 'primary' : undefined}
                  onClick={() => fileInputRef.current?.click()}
                  className={`dock-replace-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border backdrop-blur-md transition-all shadow-lg cursor-pointer active:scale-[0.98] h-full ${showSeoReplacePrompt ? 'seo-replace-primary bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-700' : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border-white/15 hover:shadow-indigo-500/10'}`}
                  title={t('uploadScreenshotFromComputer')}
                >
                  <Upload className={`w-3.5 h-3.5 ${showSeoReplacePrompt ? 'text-white' : 'text-indigo-400'}`} />
                  <span>{showSeoReplacePrompt ? t('uploadYourScreenshot') : t('replaceImage')}</span>
                </button>
              )}
            </div>
              <button
                data-template-trigger
                data-text-editor-ui
                type="button"
                onClick={() => showDemoTemplatesMenu ? dismissTemplateGallery() : setShowDemoTemplatesMenu(true)}
                className="template-trigger"
                title={t('templates')}
                aria-label={t('templates')}
              >
                <span className="template-trigger-previews" aria-hidden="true"><img src="/designed/collection/studio-bridge.webp" alt="" /><img src="/designed/collection/app-pair.webp" alt="" /><img src="/designed/collection/editorial-story.webp" alt="" /></span>
                <span className="template-trigger-copy"><strong>{t('templates')}</strong><small>{t('findYourStartingPoint')}</small></span>
                <span className="template-trigger-explore" aria-hidden="true">{t('explore') + ' '}<ArrowUpRight size={14} /></span>
              </button>

              {/* Starter Demo Dropdown Popover */}
              {showDemoTemplatesMenu && (
                <>
                  <TemplateMenu canvasSize={canvasLogicalSize} onDesignedApply={handleApplyDesignedTemplate} onClose={dismissTemplateGallery} suspended={showProModal || showClaimModal || showSuccessModal} isProUnlocked={isProUnlocked} disabled={isExporting || preparingTemplate || assetBusy} busy={preparingTemplate || assetBusy} error={textError} />
                </>
              )}

            {mobileSheet.isMobile && (
              <button
                type="button"
                aria-label={t('addText')}
                disabled={isExporting || textDocument.layers.length >= 20}
                onClick={() => {
                  finishCompositionEdit();
                  setSelectedObject(null);
                  setElementSection('text');
                  setSidebarTab('text');
                  mobileSheet.openSheet('half');
                  textEditor.add();
                }}
                className="dock-add-text-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold border border-white/15 backdrop-blur-md transition-all cursor-pointer active:scale-[0.98] shrink-0 h-11 lg:h-9 disabled:opacity-40"
                title={t('addTextToTheCanvas')}
              >
                <Type className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span>{t('addText')}</span>
              </button>
            )}

            {!mobileSheet.isMobile && (
              <button
                type="button"
                onClick={handleShuffleTheme}
                className="dock-shuffle-btn flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white text-xs font-semibold border border-white/10 backdrop-blur-md transition-all cursor-pointer active:scale-[0.98] shrink-0 h-9"
                title={t('randomizeGradientFrameStyle')}
              >
                <Shuffle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{t('shuffle')}</span>
              </button>
            )}
          </div>  
            <input 
              ref={fileInputRef}
              aria-label={t('mainScreenshotFile')}
              type="file" 
              accept="image/*" 
              onChange={handleFileUpload} 
              className="hidden" 
            />
            <input 
              ref={secondaryFileInputRef}
              aria-label={t('secondScreenshotFile')}
              type="file" 
              accept="image/*" 
              onChange={handleSecondaryFileUpload} 
              className="hidden" 
            />
        </section>

        {/* Mobile Tall-Sheet Overlay Backdrop */}
        {mobileSheet.isMobile && mobileSheet.sheetState === 'tall' && !mobileSheet.isKeyboardOpen && (
          <div
            data-mobile-sheet-backdrop
            className="fixed inset-0 top-14 z-[25] bg-black/45 lg:hidden"
            onClick={() => mobileSheet.shrinkToHalf()}
          />
        )}

        {/* Right: Customization Controls Panel with Segmented Inspector (Mobile Bottom Sheet on < 1024px) */}
        <aside
          data-mobile-sheet={mobileSheet.isMobile ? (mobileSheet.isKeyboardOpen ? 'keyboard' : mobileSheet.sheetState) : undefined}
          data-hide-mobile-picker={mobileSheet.isMobile && (sidebarTab === 'export' || (!compositionDocument && textDocument.layers.length === 0 && sidebarTab !== 'text')) ? 'true' : undefined}
          className={`studio-inspector w-full lg:w-[360px] xl:w-[380px] 2xl:w-[420px] shrink-0 lg:my-3 lg:mr-3 lg:rounded-2xl border-l lg:border border-white/[0.08] bg-[#0c0d14]/90 backdrop-blur-2xl flex flex-col lg:h-[calc(100vh-64px-24px)] p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.5)]${isMobileExportOpen ? ' export-popover' : ''}`}
        >
          {/* Mobile Sheet Header (Visible when sheet is open on < 1024px) */}
          {mobileSheet.isMobile && (
          <div className="mobile-sheet-header lg:hidden">
            <div className="mobile-sheet-grabber" aria-hidden="true" />
            <div className="mobile-sheet-header-row">
              <span className="mobile-sheet-title">{mobileTabLabel[sidebarTab]}</span>
              <div className="mobile-sheet-actions">
                <button
                  type="button"
                  data-mobile-sheet-expand
                  onClick={() => mobileSheet.toggleTall()}
                  aria-label={mobileSheet.sheetState === 'tall' ? t('halfHeightPanel') : t('expandPanel')}
                  title={mobileSheet.sheetState === 'tall' ? t('halfHeight') : t('expandPanel')}
                  className="mobile-sheet-ctrl-btn"
                >
                  {mobileSheet.sheetState === 'tall' ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  data-mobile-sheet-close
                  onClick={() => mobileSheet.collapseSheet()}
                  aria-label={t('closePanel')}
                  title={t('closePanel')}
                  className="mobile-sheet-ctrl-btn"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
          )}

          <div className="hidden lg:flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400" />
              <span>{t('studioInspector')}</span>
            </h2>
            <button
              onClick={handleReset}
              className="text-[11px] text-white/50 hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
              title={t('resetDefaultStylingCanvasTextIsPreserved')}
            >
              <RefreshCw className="w-3 h-3" />
              <span>{t('reset')}</span>
            </button>
          </div>
          <p data-reset-preserves-text className="hidden lg:block text-[11px] text-white/50">{t('resetsMockupStylingAndClearsAnnotationsUndoRestores')}</p>
          <ElementPicker document={compositionDocument} texts={textDocument} context={templateContext} selected={selectedCompositionObject} onSelect={selectObject} onChange={changeComposition} />


          {/* Shared Inspector: keep canvas properties out of the artwork viewport. */}
          <div data-inspector-tabs className="grid grid-cols-5 gap-1 p-1 bg-white/[0.03] border border-white/[0.06] rounded-xl">
            <button
              type="button"
              data-active={sidebarTab === 'style' && (!mobileSheet.isMobile || mobileSheet.sheetState !== 'collapsed') ? 'true' : 'false'}
              onClick={() => mobileSheet.handleTabPress('style', sidebarTab, Boolean(textEditor.editingId), switchInspectorTab)}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                sidebarTab === 'style'
                  ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                  : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>{t('frame')}</span>
            </button>

            <button
              type="button"
              data-active={sidebarTab === 'background' && (!mobileSheet.isMobile || mobileSheet.sheetState !== 'collapsed') ? 'true' : 'false'}
              onClick={() => mobileSheet.handleTabPress('background', sidebarTab, Boolean(textEditor.editingId), switchInspectorTab)}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                sidebarTab === 'background'
                  ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                  : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{t('canvas')}</span>
            </button>

            <button type="button" data-elements-tab
              data-active={sidebarTab === 'text' && (!mobileSheet.isMobile || mobileSheet.sheetState !== 'collapsed') ? 'true' : 'false'}
              onClick={() => mobileSheet.handleTabPress('text', sidebarTab, Boolean(textEditor.editingId), switchInspectorTab)}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${sidebarTab === 'text' ? 'bg-white/10 text-white border border-white/15 shadow-sm' : 'text-white/50 hover:text-white hover:bg-white/[0.04]'}`}>
              <Layers className="w-3.5 h-3.5" /><span>{t('elements')}</span>
            </button>
            <button
              type="button"
              data-active={sidebarTab === 'brand' && (!mobileSheet.isMobile || mobileSheet.sheetState !== 'collapsed') ? 'true' : 'false'}
              onClick={() => mobileSheet.handleTabPress('brand', sidebarTab, Boolean(textEditor.editingId), switchInspectorTab)}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] relative ${
                sidebarTab === 'brand'
                  ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30 shadow-sm'
                  : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{t('brand')}</span>
            </button>

            <button
              type="button"
              data-active={sidebarTab === 'export' && (!mobileSheet.isMobile || mobileSheet.sheetState !== 'collapsed') ? 'true' : 'false'}
              onClick={() => mobileSheet.handleTabPress('export', sidebarTab, Boolean(textEditor.editingId), switchInspectorTab)}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                sidebarTab === 'export'
                  ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                  : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('export')}</span>
            </button>
          </div>

          <div ref={mobileBodyRef} className="studio-inspector-body lg:contents">

          {sidebarTab === 'text' && <div className="elements-panel" data-elements-sections>
            <div className="elements-panel-heading"><div><h3>{t('elements')}</h3><p>{t('customizeTheDetailsOfYourVisual')}</p></div><Layers size={19} aria-hidden="true" /></div>
            <div className="elements-tabs" role="group" aria-label={t('elementType')}>
              {([['text', t('text')], ['buttons', t('buttons')], ['decor', t('decor')], ['annotations', t('annotations')]] as const).map(([section, label]) => <button type="button" key={section} data-element-section={section} aria-pressed={elementSection === section} onClick={() => { finishCompositionEdit(); if (!textEditor.finish()) return; if (section === 'text') setSelectedObject(null); else textEditor.select(null); setElementSection(section); }}>{label}</button>)}
            </div>
          </div>}
          {sidebarTab === 'style' && <SelectionControls context={templateContext} tab={sidebarTab} layoutMode={layoutMode} imageSrc={imageSrc} secondarySrc={secondarySrc} imageName={imageName} secondaryName={secondaryName} angleControls={<>              {/* 3D Perspective & Angles Selector (Shown in Inspector only on smaller screens where dedicated side rail is hidden) */}
              <details data-3d-angles className="inspector-angle-card" open={anglesOpen} onToggle={event => setAnglesOpen(event.currentTarget.open)}>
                <summary className="inspector-angle-summary">
                  <span className="inspector-angle-heading"><Compass size={15} /><span>{t('label3dPerspectiveAngles')}</span></span>
                  <span className="inspector-angle-current">{(() => { const p = LAYOUT_PRESETS.find(item => item.id === layoutPreset); return p ? describeAngle(p.id, p.name, p.subtitle).name : ''; })()}</span>
                  <ChevronDown size={15} className="inspector-angle-chevron" aria-hidden="true" />
                </summary>

                <div className="grid grid-cols-2 gap-2.5 w-full min-w-0 inspector-angle-grid">
                  {LAYOUT_PRESETS.map((p) => {
                    const isActive = layoutPreset === p.id;
                    const angleCopy = describeAngle(p.id, p.name, p.subtitle);
                    return (
                      <Live3DPerspectiveCard
                        key={p.id}
                        presetId={p.id}
                        name={angleCopy.name}
                        subtitle={angleCopy.subtitle}
                        imageSrc={imageSrc}
                        secondarySrc={secondarySrc || undefined}
                        layoutMode={layoutMode}
                        duoLayout={duoLayout}
                        bgType={bgType}
                        gradient={gradient}
                        solidColor={solidColor}
                        isCustomGradient={isCustomGradient}
                        customGradColor1={customGradColor1}
                        customGradColor2={customGradColor2}
                        customGradAngle={customGradAngle}
                        selectedPattern={selectedPattern}
                        isActive={isActive}
                        onClick={() => {
                          setLayoutPreset(p.id);
                          trackEvent('preset_change', { layout: p.id, type: 'layout' });
                        }}
                      />
                    );
                  })}
                </div>
              </details>

</>} starterControls={<div className="advanced-option advanced-starters"><strong>{t('quickStarterDemos')}</strong><p>{t('replaceImage1WithASampleScreenshot')}</p><div className="advanced-starter-grid">{MOCKUP_PRESETS.map(preset => <button key={preset.id} type="button" title={t('replaceSample', { preset: preset.name })} onClick={() => handleApplyPreset(preset)}>{preset.name}</button>)}</div></div>} document={compositionDocument} selected={selectedObject || textEditor.activeId} size={canvasLogicalSize} customLogo={isProUnlocked && !!logoDataUrl} onSelect={selectObject} onChange={changeComposition} onStart={beginCompositionEdit} onFinish={finishCompositionEdit}
            onIndependent={() => { if (textEditor.finish()) editorHistory.applyCommand({ ...editorHistory.getLatestSnapshot(), ...(aspectRatio.id === 'auto' ? { aspectRatioId: 'custom', customCanvasSize: { ...canvasLogicalSize } } : {}), compositionDocument: compositionDocument ? { ...compositionDocument, mediaLayout: 'independent' } : createIndependentComposition() }); }}
            onResetTemplate={() => {
              if (!compositionDocument?.templateId || !window.confirm(t('resetAllTemplateTextScreenshotsAndDesignSettings'))) return;
              const id = compositionDocument.templateId;
              if (isCuratedTemplateAvailable(id)) void handleApplyDesignedTemplate(id, true);
            }}
            onReplace={slot => (slot === 'main' ? fileInputRef : secondaryFileInputRef).current?.click()} onRestore={handleRestoreTemplateLayout}
            onRemoveDetail={() => { if (textEditor.finish() && compositionDocument) editorHistory.applyCommand({ ...editorHistory.getLatestSnapshot(), secondarySrc: null, secondaryName: '', secondaryMediaOrigin: { kind: 'unknown' }, ...(compositionDocument.mediaLayout === 'legacy' ? { layoutMode: 'single' as const } : {}), compositionDocument: { ...compositionDocument, detailVisible: false } }); }} />}
          {sidebarTab === 'text' && elementSection !== 'text' && <section className="elements-object-panel">
            {elementSection === 'annotations' && <><div className="elements-object-heading"><div><h3>{t('annotations')}</h3><p>{t('pointOutDetailsWithArrowsOutlinesAndHighlights')}</p></div></div><AnnotationTools selectedKind={compositionDocument?.objects.filter(isAnnotation).find(node => node.id === selectedObject)?.annotation} onAdd={kind => {
                leaveBrandEdit(); finishCompositionEdit(); if (exportLock.current || !textEditor.finish()) return;
                const before = editorHistory.getLatestSnapshot();
                const document = before.compositionDocument || { ...createIndependentComposition(), mediaLayout: 'legacy' as const, detailVisible: before.layoutMode === 'duo' };
                const id = crypto.randomUUID();
                if (editorHistory.applyCommand({ ...before, compositionDocument: addAnnotation(document, kind, id, canvasLogicalSize) })) { textEditor.select(null); setSelectedObject(id); }
              }} /></>}
            {elementSection === 'decor' && <div className="elements-object-heading"><div><h3>{t('decorations')}</h3><p>{t('customizeDecorativeElementsFromYourTemplate')}</p></div></div>}
              {elementSection === 'buttons' && <button type="button" className="elements-add" onClick={() => { finishCompositionEdit(); if (!textEditor.finish()) return; const document = compositionDocument || { ...createIndependentComposition(), mediaLayout: 'legacy' as const, detailVisible: layoutMode === 'duo' }; const id = crypto.randomUUID(); changeComposition({ ...document, objects: [...document.objects, { id, name: 'Button', kind: 'button', frame: { centerX: .5, centerY: .8, widthRatio: .25, heightRatio: .07, rotation: 0 }, text: 'Get started', fill: '#272617', color: '#ffffff', fontSize: 20, radius: 8, padding: 16, autoWidth: false, arrow: true }], order: [...document.order, id] }); textEditor.select(null); setSelectedObject(id); }}><Plus size={16} aria-hidden="true" />{' ' + t('addButton')}</button>}
            {(() => {
              const items = [...(compositionDocument?.objects || []), ...(compositionDocument?.decorations || [])].filter(node => elementSection === 'annotations' ? isAnnotation(node) : elementSection === 'buttons' ? node.kind === 'button' : node.kind === 'shape' && node.shape !== 'mark' && !isAnnotation(node));
              const current = items.find(node => node.id === selectedObject);
              return <><label className="elements-select-label">{t(elementSection === 'annotations' ? 'selectedAnnotation' : elementSection === 'buttons' ? 'selectedButton' : 'selectedDecoration')}<select aria-label={elementSection === 'annotations' ? t('currentAnnotation') : elementSection === 'buttons' ? t('currentButton') : t('currentDecoration')} value={current?.id || ''} onChange={event => { if (event.target.value) selectObject(event.target.value); else setSelectedObject(null); }}><option value="">{t('chooseAnElement')}</option>{items.map(node => <option value={node.id} key={node.id}>{node.name}</option>)}</select></label>
                {current && isAnnotation(current) && compositionDocument ? <AnnotationControls document={compositionDocument} selected={current.id} onChange={changeComposition} onFinish={finishCompositionEdit} /> : current ? <ObjectControls document={compositionDocument} selected={current.id} size={canvasLogicalSize} onChange={changeComposition} onStart={beginCompositionEdit} onFinish={finishCompositionEdit} /> : <p className="elements-empty">{items.length ? t('selectAnElementAboveOrOnTheCanvas') : elementSection === 'annotations' ? t('addAnAnnotationToMarkADetail') : elementSection === 'buttons' ? t('addAButtonToStartCustomizingIt') : t('applyATemplateWithDecorationsToEditThem')}</p>}
              </>;
            })()}
          </section>}
          <div hidden={sidebarTab !== 'text' || elementSection !== 'text'} className="elements-text-panel">
            {blockTextUntilUpload ? <div data-seo-text-gate className="rounded-xl border border-indigo-400/40 bg-indigo-500/10 p-4 text-sm text-white space-y-3">
              <p className="font-semibold">{t('uploadYourScreenshotBeforeAddingText')}</p>
              <p className="text-white/70 leading-relaxed">{t('theImageOnTheCanvasIsASample')}</p>
              <button type="button" className="rounded-full bg-indigo-500 px-4 py-2 text-xs font-bold text-white" onClick={() => fileInputRef.current?.click()}>{t('uploadYourScreenshot')}</button>
            </div> : <TextControls document={textDocument} editor={textEditor} disabled={isExporting} onDuplicateText={id => {
              if (!textEditor.finish() || textDocument.layers.length >= 20) return;
              const before = editorHistory.getLatestSnapshot(), layer = before.textDocument.layers.find(item => item.id === id); if (!layer) return;
              const node = [...(canvasRef.current?.querySelectorAll<HTMLElement>('[data-canvas-text]') || [])].find(item => item.dataset.canvasText === id);
              const height = node?.offsetHeight || layer.fontSize * (layer.lineHeight ?? 1.25), half = height / canvasLogicalSize.height / 2;
              const below = layer.centerY + height / canvasLogicalSize.height + 16 / canvasLogicalSize.height;
              const above = layer.centerY - height / canvasLogicalSize.height - 16 / canvasLogicalSize.height;
              const copy = validateText({ ...layer, id: crypto.randomUUID(), centerX: Math.max(layer.widthRatio / 2, Math.min(1 - layer.widthRatio / 2, layer.centerX + 24 / canvasLogicalSize.width)), centerY: below + half <= 1 ? below : above - half >= 0 ? above : Math.max(half, Math.min(1 - half, layer.centerY + 24 / canvasLogicalSize.height)) });
              const composition = before.compositionDocument;
              flushSync(() => { editorHistory.applyCommand({ ...before, textDocument: { ...before.textDocument, layers: [...before.textDocument.layers, copy] }, compositionDocument: composition ? { ...composition, knownTextIds: [...new Set([...(composition.knownTextIds || []), copy.id])], order: [...composition.order, copy.id] } : composition }); });
              setSelectedObject(null); textEditor.select(copy.id); setElementSection('text'); setSidebarTab('text');
            }} />}
            {(customBrandWatermark !== '' || editingLegacyBrandText) && <section data-legacy-brand-text className="brand-controls" aria-label={t('savedBrandText')}>
              <h3 className="text-xs font-semibold mb-2">{t('savedBrandText')}</h3>
              <input aria-label={t('savedBrandText')} type="text" className="w-full rounded border bg-transparent p-2 text-xs"
                value={customBrandWatermark} onFocus={() => { startBrandEdit(); setEditingLegacyBrandText(true); }} onBlur={() => { finishBrandEdit(); setEditingLegacyBrandText(false); }}
                onChange={e => patchBrandSettings({ customBrandWatermark: e.target.value })} />
              <button type="button" className="brand-remove" onClick={() => patchBrandSettings({ customBrandWatermark: '' })}>{t('removeSavedBrandText')}</button>
            </section>}
          </div>

          {/* TAB 1: FRAME & 3D LAYOUT */}
          {sidebarTab === 'style' && (!compositionDocument || !selectedCompositionObject || selectedCompositionObject === 'main') && (
            <div className="mobile-frame-panel space-y-5">
              {/* Mobile Quick Horizontal Device Frame Selector (Above Rounding & Padding) */}
              {mobileSheet.isMobile && (
                <div data-mobile-quick-frames className="mobile-quick-frames space-y-1.5">
                  <div className="flex items-center justify-between gap-2 min-h-[22px]">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5 shrink-0">
                      {(windowTheme === 'iphone-17' || windowTheme === 'phone-clay') ? (
                        <Smartphone className="w-3.5 h-3.5 text-indigo-400" />
                      ) : windowTheme === 'studio-display' ? (
                        <Monitor className="w-3.5 h-3.5 text-indigo-400" />
                      ) : (
                        <Laptop className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                      <span>{t('deviceFrame')}</span>
                    </label>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setHideMockup(!hideMockup);
                          trackEvent('hide_mockup_toggle', { hide: !hideMockup });
                        }}
                        className={`mobile-quick-hide-btn flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer shrink-0 ${
                          hideMockup
                            ? 'is-active bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-sm'
                            : 'bg-white/[0.04] text-white/50 border-white/10 hover:text-white hover:bg-white/[0.08]'
                        }`}
                        title={t('hideMockupFrameAndRenderPureImageCard')}
                      >
                        <EyeOff className="w-3 h-3" />
                        <span>{t('hideMockup')}</span>
                      </button>
                      <span className="hidden min-[360px]:inline text-[11px] text-white/50 font-semibold uppercase tracking-wider truncate max-w-[100px]">
                        {describeFrame(windowTheme, DEVICE_FRAME_OPTIONS.find(f => f.id === windowTheme)?.label || windowTheme)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-nowrap overflow-x-auto gap-1.5 pb-0.5 mobile-no-scrollbar">
                    {DEVICE_FRAME_OPTIONS.map((style) => {
                      const IconComp = style.icon;
                      const isActive = windowTheme === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => {
                            setWindowTheme(style.id);
                            trackEvent('preset_change', { frame: style.id, type: 'device_frame' });
                          }}
                          className={`mobile-frame-pill shrink-0 whitespace-nowrap min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer active:scale-[0.98] inline-flex items-center gap-1.5 ${
                            isActive
                              ? 'is-active bg-white/[0.12] border-white/30 text-white shadow-sm ring-1 ring-white/20'
                              : 'bg-white/[0.03] border-white/[0.08] text-white/70 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          <IconComp className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          <span>{describeFrame(style.id, style.label)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dual-Image Layout Selector (Only visible in Duo mode) */}
              {layoutMode === 'duo' && compositionDocument?.mediaLayout !== 'independent' && (
                <div className="mobile-frame-duo space-y-2 p-3 rounded-2xl bg-white/[0.03] border border-white/10 shadow-sm">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{t('duoLayouts4')}</span>
                    </label>
                    <span className="text-[11px] text-indigo-300 font-medium">
                      {duoLayout === 'side' ? t('sideBySide') : duoLayout === 'stack' ? t('overlapStack') : duoLayout === 'hero' ? t('heroSplit') : t('stackedVertical')}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 w-full min-w-0">
                    {([
                      { id: 'side', name: t('sideBySide'), desc: t('duoSideDesc') },
                      { id: 'stack', name: t('overlapStack'), desc: t('duoStackDesc') },
                      { id: 'hero', name: t('heroSplit'), desc: t('duoHeroDesc') },
                      { id: 'vertical', name: t('stackedVertical'), desc: t('duoVerticalDesc') },
                    ] as const).map((opt) => {
                      const isActive = duoLayout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => {
                            setDuoLayout(opt.id);
                            trackEvent('duo_layout_change', { layout: opt.id });
                          }}
                          className={`flex flex-col items-center p-1.5 rounded-xl border transition-all cursor-pointer group active:scale-[0.96] ${
                            isActive
                              ? 'bg-white/[0.12] border-white/30 text-white shadow-sm ring-1 ring-white/20'
                              : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:text-white hover:border-white/15 hover:bg-white/[0.05]'
                          }`}
                          title={opt.desc}
                        >
                          <DuoThumbnail
                            type={opt.id}
                            gradient={gradient}
                            bgType={bgType}
                            solidColor={solidColor}
                          />
                          <span className="text-[11px] font-medium truncate w-full text-center leading-tight mt-1">
                            {opt.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {compositionDocument?.mediaLayout !== 'independent' && <>
              {/* Mockup Zoom & Position (Shots.so Alignment: Entire Mockup Scaling & Pan) */}
              <div data-mockup-camera className="mobile-frame-camera space-y-3 p-3 rounded-2xl bg-white/[0.03] border border-white/10 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-white/50">{t('mockupZoomPosition')}</label>
                    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      {t('camera')}
                    </span>
                  </div>
                  {(mockupZoom !== 100 || mockupOffsetX !== 0 || mockupOffsetY !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMockupZoom(100);
                        setMockupOffsetX(0);
                        setMockupOffsetY(0);
                        trackEvent('mockup_zoom_change', { zoom: 100, offsetX: 0, offsetY: 0 });
                      }}
                      className="text-[11px] text-indigo-400 hover:text-indigo-300 cursor-pointer font-medium"
                      title={t('resetMockupZoomPosition')}
                    >
                      {t('reset')}
                    </button>
                  )}
                </div>

                {/* Mockup Zoom Slider & Number (75% to 400%) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span className="font-medium">{t('zoom')}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="75"
                        max="400"
                        aria-label={t('mockupZoom')}
                        value={mockupZoom}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val)) setMockupZoom(Math.max(75, Math.min(400, val)));
                        }}
                        className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                      />
                      <span className="text-white/40 text-[11px]">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="75"
                    max="400"
                    step="1"
                    value={mockupZoom}
                    onChange={(e) => setMockupZoom(parseInt(e.target.value))}
                    className="w-full accent-indigo-400 cursor-pointer"
                  />
                </div>

                {/* Mockup Pan X Offset */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span className="font-medium">{t('mockupPositionX')}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="-50"
                        max="50"
                        aria-label={t('mockupPositionX2')}
                        value={mockupOffsetX}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val)) setMockupOffsetX(Math.max(-50, Math.min(50, val)));
                        }}
                        className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                      />
                      <span className="text-white/40 text-[11px]">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="-50"
                    max="50"
                    step="1"
                    value={mockupOffsetX}
                    onChange={(e) => setMockupOffsetX(parseInt(e.target.value))}
                    className="w-full accent-indigo-400 cursor-pointer"
                  />
                </div>

                {/* Mockup Pan Y Offset */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span className="font-medium">{t('mockupPositionY')}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="-50"
                        max="50"
                        value={mockupOffsetY}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val)) setMockupOffsetY(Math.max(-50, Math.min(50, val)));
                        }}
                        className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                      />
                      <span className="text-white/40 text-[11px]">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="-50"
                    max="50"
                    step="1"
                    value={mockupOffsetY}
                    onChange={(e) => setMockupOffsetY(parseInt(e.target.value))}
                    className="w-full accent-indigo-400 cursor-pointer"
                  />
                </div>
              </div>

              </>}
              {/* In-Frame Image Fit & Position (Slot 1 Crop & Screen Focus) - Hidden from Studio Inspector per v1.0 spec */}
              {false && (
                <div className="space-y-3 p-3 rounded-2xl bg-white/[0.03] border border-white/10 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-white/50">{t('imageFitPosition')}</label>
                      <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {t('slot1Only')}
                      </span>
                    </div>
                    {(imageZoom !== 100 || imageOffsetX !== 0 || imageOffsetY !== 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setImageZoom(100);
                          setImageOffsetX(0);
                          setImageOffsetY(0);
                          trackEvent('zoom_change', { zoom: 100, offsetX: 0, offsetY: 0 });
                        }}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer font-medium"
                        title={t('resetImageFitPosition')}
                      >
                        {t('reset')}
                      </button>
                    )}
                  </div>

                  {/* Image Fit Scale Slider & Number (50% to 300%) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-white/70">
                      <span className="font-medium">{t('fitScale')}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="50"
                          max="300"
                          value={imageZoom}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val)) setImageZoom(Math.max(50, Math.min(300, val)));
                          }}
                          className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                        />
                        <span className="text-white/40 text-[11px]">%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="50"
                      max="300"
                      step="1"
                      value={imageZoom}
                      onChange={(e) => setImageZoom(parseInt(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>

                  {/* Image Offset X */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-white/70">
                      <span className="font-medium">{t('cropPositionX')}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="-50"
                          max="50"
                          value={imageOffsetX}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val)) setImageOffsetX(Math.max(-50, Math.min(50, val)));
                          }}
                          className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                        />
                        <span className="text-white/40 text-[11px]">%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="-50"
                      max="50"
                      step="1"
                      value={imageOffsetX}
                      onChange={(e) => setImageOffsetX(parseInt(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>

                  {/* Image Offset Y */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-white/70">
                      <span className="font-medium">{t('cropPositionY')}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="-50"
                          max="50"
                          value={imageOffsetY}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val)) setImageOffsetY(Math.max(-50, Math.min(50, val)));
                          }}
                          className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                        />
                        <span className="text-white/40 text-[11px]">%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="-50"
                      max="50"
                      step="1"
                      value={imageOffsetY}
                      onChange={(e) => setImageOffsetY(parseInt(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>
              )}

              <details data-device-styles open={deviceStylesOpen} onToggle={event => setDeviceStylesOpen(event.currentTarget.open)} className="mobile-frame-device-styles inspector-device-styles inspector-frame-card"><summary className="inspector-frame-summary"><Box size={16} aria-hidden="true" /><span>{mobileSheet.isMobile ? t('moreStyles') : t('deviceStyles')}</span><ChevronDown size={15} className="inspector-frame-chevron" aria-hidden="true" /></summary><div className="inspector-device-content">
              {/* Curated Layout Presets (1-Click Aesthetic Compositions) */}
              {compositionDocument?.mediaLayout !== 'independent' && <div className="mobile-device-curated space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{t('curatedCompositions')}{CURATED_LAYOUT_PRESETS.length})</span>
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-white/50 capitalize font-mono">
                    {t('preset') + ' '}{isCuratedIntact && activeCuratedPreset ? activeCuratedPreset.name : t('custom')}
                  </span>
                </div>
                
                <div className="grid grid-cols-3 gap-2 w-full min-w-0">
                  {CURATED_LAYOUT_PRESETS.map((p) => {
                    const isActive = isCuratedIntact && activeCuratedLayout === p.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() => {
                          if (templateContext) {
                            if (exportLock.current || artworkTasks.current!.pending || sizingAction.current?.active) return;
                            let valid = false;
                            flushSync(() => { valid = textEditor.finish(); });
                            if (!valid || editorHistory.isInTransaction()) return;
                            const next = releaseTemplateMediaRegion(editorHistory.getLatestSnapshot());
                            preserveAutoCanvas(p.padding);
                            editorHistory.applyCommand({ ...next, activeCuratedLayout: p.id, layoutPreset: p.layout, cornerStyle: p.corner, padding: p.padding, shadowLevel: p.shadow });
                            trackEvent('preset_change', { curated: p.id, type: 'curated_composition' });
                            return;
                          }
                          preserveAutoCanvas(p.padding);
                          setActiveCuratedLayout(p.id);
                          setLayoutPreset(p.layout);
                          setCornerStyle(p.corner);
                          setPadding(p.padding);
                          setShadowLevel(p.shadow);
                          trackEvent('preset_change', { curated: p.id, type: 'curated_composition' });
                        }}
                        className={`flex flex-col items-center p-1.5 rounded-xl border transition-all cursor-pointer group active:scale-[0.97] ${
                          isActive 
                            ? 'bg-[#eef2ff] border-indigo-300 text-indigo-950 dark:bg-[#242746] dark:border-indigo-500/50 dark:text-white shadow-sm ring-1 ring-indigo-300 dark:ring-indigo-500/30' 
                            : 'bg-[#f8fafc] border-slate-200/80 text-slate-800 hover:text-slate-950 hover:bg-slate-200/60 dark:bg-[#151726] dark:border-white/[0.08] dark:text-white/80 dark:hover:text-white dark:hover:border-white/15 dark:hover:bg-[#1e2136]'
                        }`}
                        title={templateContext ? t('templateReflowHelp', { description: p.desc }) : p.desc}
                      >
                        <CuratedThumbnail
                          id={p.id}
                          imageSrc={imageSrc}
                          secondarySrc={secondarySrc || undefined}
                          layoutMode={layoutMode}
                          duoLayout={duoLayout}
                          bgType={bgType}
                          gradient={gradient}
                          solidColor={solidColor}
                          isCustomGradient={isCustomGradient}
                          customGradColor1={customGradColor1}
                          customGradColor2={customGradColor2}
                          customGradAngle={customGradAngle}
                          selectedPattern={selectedPattern}
                        />
                        <span className={`text-[11px] font-medium truncate w-full text-center leading-tight mt-1 ${
                          isActive ? 'text-indigo-950 dark:text-white font-semibold' : 'text-slate-800 dark:text-white/80'
                        }`}>
                          {p.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>}

              {/* 12 Corner & Frame Styles Grid */}
              <div className="mobile-device-corners space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                    <Box className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{t('cornerFrameStyles')}{CORNER_STYLES.length})</span>
                  </label>
                  <span className="text-[11px] text-white/40 capitalize">
                    {CORNER_STYLES.find(c => c.id === cornerStyle)?.name}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {CORNER_STYLES.map((c) => {
                    const isActive = cornerStyle === c.id;
                    return (
                      <button
                        key={c.id}
                        onClick={() => {
                          preserveAutoCanvas();
                          setCornerStyle(c.id);
                          trackEvent('preset_change', { cornerStyle: c.id, type: 'corner' });
                        }}
                        className={`flex flex-col items-center p-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.96] group ${
                          isActive 
                            ? 'bg-white/[0.08] border-white/30 text-white shadow-sm ring-1 ring-white/20' 
                            : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:border-white/15 hover:bg-white/[0.05] hover:text-white'
                        }`}
                        title={c.name}
                      >
                        <div className="w-full aspect-[4/3] rounded-lg overflow-hidden flex items-center justify-center bg-black/60 border border-white/5 mb-1.5 group-hover:scale-105 transition-transform">
                          <CornerThumbnail style={c.id} />
                        </div>
                        <span className={`text-[11px] font-medium truncate w-full text-center leading-tight ${
                          isActive ? 'text-white' : 'text-white/60 group-hover:text-white'
                        }`}>
                          {c.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mockup & Device Frame Selector */}
              <div className="mobile-device-frames space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                    {(windowTheme === 'iphone-17' || windowTheme === 'phone-clay') ? (
                      <Smartphone className="w-3.5 h-3.5 text-indigo-400" />
                    ) : windowTheme === 'studio-display' ? (
                      <Monitor className="w-3.5 h-3.5 text-indigo-400" />
                    ) : (
                      <Laptop className="w-3.5 h-3.5 text-indigo-400" />
                    )}
                    <span>{t('mockupDeviceFrame')}</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setHideMockup(!hideMockup);
                        trackEvent('hide_mockup_toggle', { hide: !hideMockup });
                      }}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer ${
                        hideMockup 
                          ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-sm' 
                          : 'bg-white/[0.04] text-white/50 border-white/10 hover:text-white hover:bg-white/[0.08]'
                      }`}
                      title={t('hideMockupFrameAndRenderPureImageCard')}
                    >
                      <EyeOff className="w-3 h-3" />
                      <span>{t('hideMockup')}</span>
                    </button>
                    <span className="text-[11px] text-white/50 font-semibold uppercase tracking-wider">
                      {describeFrame(windowTheme, DEVICE_FRAME_OPTIONS.find(f => f.id === windowTheme)?.label || windowTheme)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 w-full min-w-0">
                  {DEVICE_FRAME_OPTIONS.map((style) => {
                    const IconComp = style.icon;
                    const isActive = windowTheme === style.id;
                    return (
                      <button
                        key={style.id}
                        onClick={() => {
                          setWindowTheme(style.id);
                          trackEvent('preset_change', { frame: style.id, type: 'device_frame' });
                        }}
                        className={`px-2.5 py-2 rounded-xl border text-xs font-medium text-left transition-all cursor-pointer active:scale-[0.98] flex items-center justify-between min-w-0 w-full ${
                          isActive 
                            ? 'bg-white/[0.08] border-white/30 text-white shadow-sm ring-1 ring-white/20' 
                            : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.05] hover:border-white/15'
                        }`}
                      >
                        <span className="truncate min-w-0 flex-1 pr-1 flex items-center gap-2">
                          <IconComp className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          <span>{describeFrame(style.id, style.label)}</span>
                        </span>
                        {style.badge && (
                          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-white/10 text-white/80 border border-white/15 shrink-0">
                            {t(FRAME_BADGES[style.badge as keyof typeof FRAME_BADGES])}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              </div></details>
              {/* Window Title or Browser URL Input */}
              {windowTheme !== 'none' && windowTheme !== 'phone-clay' && (
                <div className="mobile-frame-window-title space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                    {windowTheme === 'browser' ? t('browserAddressBarUrl') : windowTheme === 'iphone-17' ? t('appLabelWindowTitle') : t('windowTitle')}
                  </label>
                  <input
                    type="text"
                    value={windowTitle}
                    onChange={(e) => setWindowTitle(e.target.value)}
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/30 focus:bg-white/[0.05] transition-all"
                    placeholder={windowTheme === 'browser' ? t('eGDevsnapkitComOrAppPulseIo') : t('eGIndexTsxOrDevsnapkit')}
                  />
                </div>
              )}

              {/* Sliders: Canvas Padding & Corner Rounding */}
              <div className="mobile-frame-spacing-corners space-y-3 pt-3 border-t border-white/[0.06]">
                <div className="mobile-frame-padding space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span className="font-medium">{t('canvasPadding')}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="200"
                        aria-label={t('canvasPadding2')}
                        data-canvas-sizing onFocus={startSizing} onBlur={finishSizing}
                        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { finishSizing(); event.currentTarget.blur(); } }}
                        value={padding}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val)) setPadding(Math.max(0, Math.min(200, val)));
                        }}
                        className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                      />
                      <span className="text-white/40 text-[11px]">px</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="200"
                    step="4"
                    aria-label={t('canvasPaddingSlider')} data-canvas-sizing onPointerDown={startSizing} onPointerUp={finishSizing} onPointerCancel={finishSizing} onLostPointerCapture={finishSizing} onBlur={finishSizing}
                    onKeyDown={event => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) startSizing(); }}
                    onKeyUp={finishSizing}
                    value={padding}
                    onChange={(e) => setPadding(parseInt(e.target.value))}
                    className="w-full accent-indigo-400 cursor-pointer"
                  />
                </div>

                <div className="mobile-frame-rounding space-y-2">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span className="font-medium">{t('cornerRounding')}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="48"
                        value={roundedCorners}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val)) setRoundedCorners(Math.max(0, Math.min(48, val)));
                        }}
                        className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                      />
                      <span className="text-white/40 text-[11px]">px</span>
                    </div>
                  </div>

                  {/* Corner Rounding Presets (F5: Sharp / Curved / Round) */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'sharp', label: 'Sharp', val: 0 },
                      { id: 'curved', label: 'Curved', val: 14 },
                      { id: 'round', label: 'Round', val: 40 },
                    ].map((p) => {
                      const isActive = roundedCorners === p.val;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setRoundedCorners(p.val)}
                          className={`py-1 px-2 rounded-lg text-[11px] font-medium border transition-all cursor-pointer ${
                            isActive
                              ? 'bg-white/15 text-white border-white/25 shadow-sm'
                              : 'bg-white/[0.02] border-white/[0.06] text-white/50 hover:text-white hover:bg-white/[0.05]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="48"
                    step="2"
                    value={roundedCorners}
                    onChange={(e) => setRoundedCorners(parseInt(e.target.value))}
                    className="w-full accent-indigo-400 cursor-pointer"
                  />
                </div>
              </div>

              {/* Shadow Depth & Opacity */}
              <div className="mobile-frame-shadow space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-white/50">{t('shadowDepth')}</label>
                  <span className="text-[11px] text-white/40 capitalize">{shadowLevel}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['none', 'soft', 'dramatic', '3d'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setShadowLevel(lvl)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium capitalize border transition-all cursor-pointer active:scale-[0.98] ${
                        shadowLevel === lvl 
                          ? 'bg-white/[0.08] border-white/30 text-white shadow-sm' 
                          : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                {shadowLevel !== 'none' && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs text-white/70">
                      <span className="text-[11px] font-medium">{t('shadowOpacity')}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={shadowOpacity}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val)) setShadowOpacity(Math.max(0, Math.min(100, val)));
                          }}
                          className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                        />
                        <span className="text-white/40 text-[11px]">%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={shadowOpacity}
                      onChange={(e) => setShadowOpacity(parseInt(e.target.value))}
                      className="w-full accent-indigo-400 cursor-pointer"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CANVAS BACKGROUNDS & THEMES */}
          {sidebarTab === 'background' && (
            <div className="space-y-4">
              {/* Background Mode Selector (5 Types) */}
              <div className="grid grid-cols-5 gap-1 p-1 bg-white/[0.03] rounded-xl border border-white/[0.06]">
                <button
                  onClick={() => {
                    setBgType('gradient');
                    trackEvent('bg_type_change', { type: 'gradient' });
                  }}
                  className={`py-1.5 px-0.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-[0.98] ${
                    bgType === 'gradient'
                      ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                      : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span className="truncate">{t('gradient')}</span>
                </button>
                <button
                  onClick={() => {
                    setBgType('solid');
                    trackEvent('bg_type_change', { type: 'solid' });
                  }}
                  className={`py-1.5 px-0.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-[0.98] ${
                    bgType === 'solid'
                      ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                      : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Pipette className="w-3.5 h-3.5" />
                  <span className="truncate">{t('solid')}</span>
                </button>
                <button
                  onClick={() => {
                    setBgType('pattern');
                    trackEvent('bg_type_change', { type: 'pattern' });
                  }}
                  className={`py-1.5 px-0.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-[0.98] ${
                    bgType === 'pattern'
                      ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                      : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span className="truncate">{t('pattern')}</span>
                </button>
                <button
                  onClick={() => {
                    setBgType('transparent');
                    trackEvent('bg_type_change', { type: 'transparent' });
                  }}
                  className={`py-1.5 px-0.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-[0.98] ${
                    bgType === 'transparent'
                      ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                      : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span className="truncate">{t('alpha')}</span>
                </button>
                <button
                  onClick={() => {
                    setBgType('image');
                    trackEvent('bg_type_change', { type: 'image' });
                  }}
                  className={`py-1.5 px-0.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-[0.98] ${
                    bgType === 'image'
                      ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                      : 'text-white/50 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span className="truncate">{t('image')}</span>
                </button>
              </div>

              {/* MODE 1: GRADIENT (Curated 32 Studio Themes OR Custom 2-Color Gradient) */}
              {bgType === 'gradient' && (
                <div className="space-y-3">
                  <div className="flex items-center pb-1.5 border-b border-white/[0.06]">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setIsCustomGradient(false)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                          !isCustomGradient ? 'bg-white/10 text-white border border-white/15 shadow-sm' : 'text-white/50 hover:text-white'
                        }`}
                      >
                        {t('studioThemes')}{GRADIENTS.length})
                      </button>
                      <button
                        onClick={() => setIsCustomGradient(true)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                          isCustomGradient ? 'bg-white/10 text-white border border-white/15 shadow-sm' : 'text-white/50 hover:text-white'
                        }`}
                      >
                        <span>{t('custom2Color')}</span>
                        <span className="text-[11px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded font-bold">{t('free')}</span>
                      </button>
                    </div>
                  </div>

                  {!isCustomGradient ? (
                    <>
                      <div className="grid grid-cols-6 gap-2 max-h-64 overflow-y-auto pr-1">
                        {filteredGradients.map((g) => (
                          <button
                            key={g.id}
                            onClick={() => {
                              if (g.isPro && !isProUnlocked) {
                                setShowProModal(true);
                                return;
                              }
                              setGradient(g);
                              trackEvent('theme_change', { theme: g.id, name: g.name });
                            }}
                            className={`w-full aspect-square rounded-xl transition-all relative cursor-pointer border active:scale-[0.95] ${g.className} ${
                              gradient.id === g.id ? 'ring-2 ring-white/70 scale-105 border-white shadow-md' : 'border-white/10 hover:scale-105'
                            }`}
                            title={`${g.name}${g.isPro ? ' (Pro)' : ''}`}
                          >
                            {g.isPro && !isProUnlocked && (
                              <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px] rounded-xl flex items-center justify-center">
                                <Lock className="w-3 h-3 text-white/90" />
                              </div>
                            )}
                          </button>
                        ))}
                      </div>

                      <button
                        onClick={handleShuffleTheme}
                        className="w-full py-2 px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] text-white/70 hover:text-white text-xs font-medium border border-white/[0.08] flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-amber-400" />
                        <span>{t('shuffleStudioPalette')}</span>
                      </button>
                    </>
                  ) : (
                    /* Custom 2-Color Gradient with 360° Angle Slider */
                    <div className="space-y-3 p-3 bg-white/[0.02] rounded-xl border border-white/[0.06]">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-white/70 font-medium">{t('color1Start')}</label>
                          <div className="flex items-center gap-1.5 p-1 bg-white/[0.04] rounded-lg border border-white/10">
                            <input
                              type="color"
                              value={customGradColor1}
                              onChange={(e) => setCustomGradColor1(e.target.value)}
                              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                            />
                            <input
                              type="text"
                              value={customGradColor1}
                              onChange={(e) => setCustomGradColor1(e.target.value)}
                              className="w-full bg-transparent text-[11px] font-mono text-white uppercase focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-white/70 font-medium">{t('color2End')}</label>
                          <div className="flex items-center gap-1.5 p-1 bg-white/[0.04] rounded-lg border border-white/10">
                            <input
                              type="color"
                              value={customGradColor2}
                              onChange={(e) => setCustomGradColor2(e.target.value)}
                              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                            />
                            <input
                              type="text"
                              value={customGradColor2}
                              onChange={(e) => setCustomGradColor2(e.target.value)}
                              className="w-full bg-transparent text-[11px] font-mono text-white uppercase focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Angle Slider with Direct Number Input */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs text-white/70">
                          <span className="flex items-center gap-1 text-[11px] font-medium">
                            <RotateCw className="w-3 h-3 text-indigo-400" />
                            <span>{t('gradientAngle')}</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="360"
                              value={customGradAngle}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                if (!isNaN(val)) setCustomGradAngle(Math.max(0, Math.min(360, val)));
                              }}
                              className="w-12 bg-white/[0.04] border border-white/10 rounded-md px-1.5 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                            />
                            <span className="text-white/40 text-[11px]">{t('deg')}</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="360"
                          step="5"
                          value={customGradAngle}
                          onChange={(e) => setCustomGradAngle(parseInt(e.target.value))}
                          className="w-full accent-indigo-400 cursor-pointer"
                        />
                        {/* Quick Angles */}
                        <div className="flex items-center justify-between gap-1 pt-1">
                          {[0, 45, 90, 135, 180, 270].map((deg) => (
                            <button
                              key={deg}
                              onClick={() => setCustomGradAngle(deg)}
                              className={`flex-1 py-0.5 rounded text-[11px] font-mono border transition-all cursor-pointer ${
                                customGradAngle === deg 
                                  ? 'bg-white/15 border-white/30 text-white font-medium' 
                                  : 'bg-white/[0.03] border-white/5 text-white/50 hover:text-white'
                              }`}
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Live Gradient Swatch Preview */}
                      <div 
                        className="w-full h-7 rounded-lg border border-white/15 shadow-inner"
                        style={{
                          backgroundImage: `linear-gradient(${customGradAngle}deg, ${customGradColor1}, ${customGradColor2})`
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* MODE 2: SOLID STUDIO COLORS */}
              {bgType === 'solid' && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                      {t('curatedStudioSolids')}
                    </label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {SOLID_COLOR_PRESETS.map((item) => (
                        <button
                          key={item.color}
                          onClick={() => {
                            setSolidColor(item.color);
                            trackEvent('theme_change', { solid: item.color, name: item.name });
                          }}
                          className={`flex flex-col items-center p-1.5 rounded-xl border transition-all cursor-pointer group active:scale-[0.95] ${
                            solidColor === item.color
                              ? 'bg-white/[0.08] border-white/30 text-white shadow-sm ring-1 ring-white/20'
                              : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15 text-white/60 hover:text-white'
                          }`}
                          title={item.name}
                        >
                          <div
                            className="w-6 h-6 rounded-lg border border-white/20 shadow-sm mb-1"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-[11px] font-medium truncate w-full text-center">
                            {item.name.split(' ')[0]}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Free Unrestricted Color Picker */}
                  <div className="p-3 bg-white/[0.02] rounded-xl border border-white/[0.06] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                        <Pipette className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{t('customColorPicker')}</span>
                      </span>
                      <span className="text-[11px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded font-bold">
                        {t('unrestrictedFree')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="color"
                        value={solidColor}
                        onChange={(e) => setSolidColor(e.target.value)}
                        className="w-10 h-10 rounded-xl cursor-pointer border border-white/20 bg-transparent p-0"
                      />
                      <div className="flex-1 space-y-0.5">
                        <input
                          type="text"
                          value={solidColor}
                          onChange={(e) => setSolidColor(e.target.value)}
                          className="w-full bg-white/[0.04] border border-white/10 rounded-lg px-2.5 py-1.5 font-mono text-xs text-white uppercase focus:outline-none focus:border-white/30"
                          placeholder="#0B0F19"
                        />
                        <span className="text-[11px] text-white/40">{t('enterAnyHexColorValue')}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* MODE 3: PATTERN MESH (Offline Geometric CSS Grids) */}
              {bgType === 'pattern' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{t('cssGeometricMeshes')}</span>
                    </label>
                    <span className="text-[11px] text-emerald-400 font-semibold">{t('label100Offline')}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {PATTERN_PRESETS.map((p) => {
                      const isActive = selectedPattern === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => {
                            setSelectedPattern(p.id as any);
                            trackEvent('theme_change', { pattern: p.id });
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.98] space-y-1.5 ${
                            isActive
                              ? 'bg-white/[0.08] border-white/30 text-white shadow-sm ring-1 ring-white/20'
                              : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15 hover:bg-white/[0.05] text-white/60 hover:text-white'
                          }`}
                        >
                          {/* Mini Pattern Thumbnail Preview */}
                          <div 
                            className={`w-full h-12 rounded-lg border border-white/10 ${
                              p.id === 'dots'
                                ? 'bg-slate-950 bg-[radial-gradient(rgba(255,255,255,0.4)_1.5px,transparent_1.5px)] [background-size:12px_12px]'
                                : p.id === 'grid'
                                ? 'bg-slate-950 bg-[linear-gradient(to_right,rgba(255,255,255,0.15)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.15)_1px,transparent_1px)] [background-size:14px_14px]'
                                : p.id === 'spotlight'
                                ? 'bg-[#0a0c14] bg-[radial-gradient(ellipse_80%_80%_at_50%_0%,rgba(120,119,198,0.7),transparent)]'
                                : 'bg-[#060814] bg-[radial-gradient(circle_at_20%_20%,rgba(99,102,241,0.6)_0%,transparent_50%),radial-gradient(circle_at_80%_80%,rgba(236,72,153,0.5)_0%,transparent_50%)]'
                            }`}
                          />
                          <div>
                            <div className="text-xs font-semibold leading-tight text-white">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-white/40 truncate">
                              {p.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MODE 4: ALPHA TRANSPARENCY */}
              {bgType === 'transparent' && (
                <div className="p-3.5 bg-white/[0.02] rounded-xl border border-white/[0.06] space-y-2.5">
                  <div className="flex items-center gap-2 text-white">
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-bold text-white">{t('alphaTransparentExport')}</span>
                  </div>
                  <p className="text-[11px] text-white/60 leading-relaxed">
                    {t('zeroBackgroundPixelsExportedIn') + ' '}<strong className="text-white">PNG</strong>{' ' + t('and') + ' '}<strong className="text-white">WebP</strong>{' ' + t('formatsPerfectForDirectIntegrationIntoKeynoteSlides')}
                  </p>
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/5 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded border border-white/20 shrink-0 bg-[radial-gradient(#64748b_1.5px,transparent_1.5px)] [background-size:8px_8px]" />
                    <div className="text-[11px] text-white/40">
                      {t('canvasPreviewShowsAReferenceDotGridSo')}
                    </div>
                  </div>
                </div>
              )}

              {/* MODE 5: CUSTOM IMAGE BACKGROUND (F3) */}
              {bgType === 'image' && (
                <div className="space-y-3.5 p-3.5 bg-white/[0.02] rounded-xl border border-white/[0.06]">
                  <input
                    ref={bgFileInputRef}
                    data-testid="bg-file-input"
                    type="file"
                    accept="image/*"
                    onChange={handleBgImageUpload}
                    className="hidden"
                  />

                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{t('customImageBackground')}</span>
                    </label>
                    <span className="text-[11px] text-emerald-400 font-semibold">{t('localUpload')}</span>
                  </div>

                  {!bgImageSrc ? (
                    <button
                      onClick={() => bgFileInputRef.current?.click()}
                      className="w-full py-7 border-2 border-dashed border-white/20 hover:border-white/40 rounded-xl flex flex-col items-center justify-center gap-2 text-white/60 hover:text-white bg-white/[0.02] hover:bg-white/[0.05] transition-all cursor-pointer group"
                    >
                      <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                        <Upload className="w-5 h-5 text-indigo-400" />
                      </div>
                      <span className="text-xs font-semibold">{t('uploadBackgroundImage')}</span>
                      <span className="text-[11px] text-white/40">{t('pngJpgWebpUpTo2560px')}</span>
                    </button>
                  ) : (
                    <div className="space-y-3">
                      {/* Image Thumbnail and Action Buttons */}
                      <div className="flex items-center gap-3 p-2 bg-white/[0.03] rounded-xl border border-white/[0.08]">
                        <div className="w-16 h-12 rounded-lg overflow-hidden border border-white/10 bg-black/40 flex-shrink-0">
                          <img
                            src={bgImageSrc}
                            alt={t('backgroundPreview')}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 flex gap-2">
                          <button
                            onClick={() => bgFileInputRef.current?.click()}
                            className="flex-1 py-1.5 px-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{t('replace')}</span>
                          </button>
                          <button
                            onClick={() => { artworkTasks.current!.clear('background'); setBgImageSrc(null); }}
                            className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 transition-all cursor-pointer flex items-center justify-center"
                            title={t('removeBackgroundImage')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Blur Slider */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-white/60 font-medium">{t('blur')}</span>
                          <span className="font-mono text-white/40 text-[11px]">{bgImageBlur}px</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="40"
                          value={bgImageBlur}
                          onChange={(e) => setBgImageBlur(parseInt(e.target.value))}
                          className="w-full accent-indigo-400 cursor-pointer"
                        />
                      </div>

                      {/* Opacity Slider */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-white/60 font-medium">{t('opacity')}</span>
                          <span className="font-mono text-white/40 text-[11px]">{bgImageOpacity}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={bgImageOpacity}
                          onChange={(e) => setBgImageOpacity(parseInt(e.target.value))}
                          className="w-full accent-indigo-400 cursor-pointer"
                        />
                      </div>

                      {/* Fit Mode Toggle */}
                      <div className="space-y-1.5">
                        <span className="text-xs text-white/60 font-medium">{t('fitMode')}</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            onClick={() => setBgImageFit('cover')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                              bgImageFit === 'cover'
                                ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                                : 'text-white/40 hover:text-white bg-white/[0.02] border border-white/[0.06]'
                            }`}
                          >
                            {t('cover')}
                          </button>
                          <button
                            onClick={() => setBgImageFit('contain')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                              bgImageFit === 'contain'
                                ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                                : 'text-white/40 hover:text-white bg-white/[0.02] border border-white/[0.06]'
                            }`}
                          >
                            {t('contain')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* VFX OPTICAL LIGHTING & FILM NOISE PANEL (For all background modes) */}
              <div className="pt-3 border-t border-white/[0.06] space-y-3">
                <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{t('opticalEffectsLighting')}</span>
                  </span>
                  <span className="text-[11px] text-white/40 font-normal">Studio VFX</span>
                </label>

                {/* Backlight Ambient Glow */}
                <div className="p-2.5 bg-white/[0.02] rounded-xl border border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={vfxGlow}
                        onChange={(e) => setVfxGlow(e.target.checked)}
                        className="accent-indigo-400 rounded cursor-pointer"
                      />
                      <span className="text-xs font-medium text-white/80">{t('ambientBacklightGlow')}</span>
                    </label>
                    {vfxGlow && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={vfxGlowColor}
                          onChange={(e) => setVfxGlowColor(e.target.value)}
                          className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                          title={t('glowColor')}
                        />
                        <span className="font-mono text-[11px] text-white/40 uppercase">{vfxGlowColor}</span>
                      </div>
                    )}
                  </div>

                  {vfxGlow && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs text-white/70">
                        <span className="text-[11px] font-medium">{t('glowOpacity')}</span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            max="80"
                            value={vfxGlowOpacity}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              if (!isNaN(val)) setVfxGlowOpacity(Math.max(0, Math.min(80, val)));
                            }}
                            className="w-10 bg-white/[0.04] border border-white/10 rounded px-1 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                          />
                          <span className="text-white/40 text-[11px]">%</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="80"
                        step="5"
                        value={vfxGlowOpacity}
                        onChange={(e) => setVfxGlowOpacity(parseInt(e.target.value))}
                        className="w-full accent-indigo-400 cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                {/* Film Grain Noise Overlay */}
                <div className="p-2.5 bg-white/[0.02] rounded-xl border border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={vfxNoise}
                        onChange={(e) => setVfxNoise(e.target.checked)}
                        className="accent-indigo-400 rounded cursor-pointer"
                      />
                      <span className="text-xs font-medium text-white/80">{t('filmGrainNoise')}</span>
                    </label>
                    <span className="text-[11px] text-white/40">{t('proceduralSvg')}</span>
                  </div>

                  {vfxNoise && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs text-white/70">
                        <span className="text-[11px] font-medium">{t('grainIntensity')}</span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="1"
                            max="20"
                            value={vfxNoiseOpacity}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              if (!isNaN(val)) setVfxNoiseOpacity(Math.max(1, Math.min(20, val)));
                            }}
                            className="w-10 bg-white/[0.04] border border-white/10 rounded px-1 py-0.5 text-right font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
                          />
                          <span className="text-white/40 text-[11px]">%</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="20"
                        step="1"
                        value={vfxNoiseOpacity}
                        onChange={(e) => setVfxNoiseOpacity(parseInt(e.target.value))}
                        className="w-full accent-indigo-400 cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}

          {/* TAB 3: FREE LOGO AND QR ASSETS */}
          {sidebarTab === 'brand' && <BrandControls
            logoDataUrl={logoDataUrl} logoOpacity={logoOpacity}
            logoScale={templateLogo(compositionDocument)?.frame.heightRatio ? templateLogo(compositionDocument)!.frame.heightRatio * 100 : logoScale}
            logoPos={logoPos} logoError={logoError} isProcessingLogo={isProcessingLogo}
            templateFrame={templateLogo(compositionDocument)?.frame}
            qrUrl={qrUrl} qrDataUrl={qrDataUrl} qrScale={qrScale} qrPos={qrPos} disabled={isExporting}
            onUploadLogo={handleLogoUpload}
            onRemoveLogo={() => { artworkTasks.current!.clear('logo'); logoUploadRequested.current = false; logoRequestSerial.current++; setIsProcessingLogo(false); setLogoError(''); setTextError(''); patchBrandSettings({ logoDataUrl: null }); }}
            onLogoOpacity={value => patchBrandSettings({ logoOpacity: value })}
            onLogoScale={value => {
              const doc = brandTransaction.current?.latest.compositionDocument ?? compositionDocument;
              if (doc && templateLogo(doc)) patchBrandSettings({ compositionDocument: resizeTemplateLogo(doc, value, canvasLogicalSize) });
              else patchBrandSettings({ logoScale: value });
            }}
            onLogoPosition={value => patchBrandSettings({ logoPos: value })}
            onTemplateLogoMove={patch => {
              if (compositionDocument) patchBrandSettings({ compositionDocument: moveTemplateLogo(compositionDocument, patch, canvasLogicalSize) });
            }}
            onTemplateLogoReset={() => {
              if (!compositionDocument) return;
              const original = templateLogo(createHoneyComposition())!;
              patchBrandSettings({ compositionDocument: moveTemplateLogo(compositionDocument, { centerX: original.frame.centerX, centerY: original.frame.centerY }, canvasLogicalSize) });
            }}
            onQrUrl={value => patchBrandSettings({ qrUrl: value })}
            onQrSize={value => patchBrandSettings({ qrScale: value })}
            onQrPosition={value => patchBrandSettings({ qrPos: value })}
            onRemoveQr={() => { artworkTasks.current!.clear('qr'); setQrDataUrl(null); patchBrandSettings({ qrUrl: '' }); }}
            onStart={startBrandEdit} onFinish={finishBrandEdit}
          />}

          {/* TAB 4: EXPORT RESOLUTION, SIZES & DOWNLOAD */}
          {sidebarTab === 'export' && (
            <div className="mobile-export-panel space-y-4">
              {/* 1. Export Resolution & Format */}
              <div className="mobile-export-res p-3 bg-white/[0.02] rounded-xl border border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/50">{t('exportResolution')}</span>
                  <span className="text-[11px] text-white/80 font-mono font-medium bg-white/[0.06] px-2 py-0.5 rounded border border-white/10">
                    {dynamicExportDimensions.width} × {dynamicExportDimensions.height} ({exportFormat.toUpperCase()})
                  </span>
                </div>
                
                <div className={`grid ${sceneExport.exactSizeLabel ? 'grid-cols-2' : 'grid-cols-3'} gap-1`}>
                  {[
                    { scale: 1, label: 'Free 1x' },
                    { scale: 2, label: aspectRatio.id === '16-9' ? t('freeQhd') : t('free2x') },
                    { scale: 4, label: aspectRatio.id === '4-3' ? 'Pro 3.2K' : 'Pro 4K', isPro: true },
                  ].map((res) => (
                    <button
                      key={res.scale}
                      data-export-scale={res.scale}
                      aria-pressed={exportScale === res.scale}
                      onClick={() => {
                        if (res.isPro && !isProUnlocked) {
                          setShowProModal(true);
                          return;
                        }
                        setExportScale(res.scale);
                      }}
                      className={`${res.scale === 1 && sceneExport.exactSizeLabel ? 'col-span-2 flex-wrap' : ''} py-1.5 px-2 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] ${
                        exportScale === res.scale
                          ? 'bg-white/[0.12] border-white/30 text-white font-bold shadow-sm'
                          : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <span>{res.label}</span>
                      {res.scale === 1 && sceneExport.exactSizeLabel && <span className="text-[10px] font-normal">{sceneExport.exactSizeLabel}</span>}
                      {res.isPro && !isProUnlocked && <Lock className="w-2.5 h-2.5 text-amber-400" />}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  {(['png', 'webp', 'jpeg'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      onClick={() => setExportFormat(fmt)}
                      className={`py-1 rounded-md text-[11px] font-semibold uppercase border transition-all cursor-pointer active:scale-[0.98] ${
                        exportFormat === fmt
                          ? 'bg-white/[0.12] border-white/30 text-white font-bold shadow-sm'
                          : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Canvas Aspect Ratio */}
              <div className="mobile-export-aspect space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center justify-between">
                  <span>{t('canvasAspectRatio')}</span>
                  <span className="text-[11px] font-normal text-white/40 normal-case">{canvasLogicalSize.width} × {canvasLogicalSize.height} px</span>
                </label>
                <form noValidate className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); applyCustomCanvasSize(); }}>
                  <label className="flex-1 min-w-0 text-[11px] text-white/60">{t('w')}
                    <input aria-label={t('canvasWidth')} type="number" min="200" max="8000" step="1" value={dimensionDraft.width}
                      onChange={event => setDimensionDraft(prev => ({ ...prev, width: event.target.value }))}
                      className="mt-1 w-full min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white" />
                  </label>
                  <label className="flex-1 min-w-0 text-[11px] text-white/60">{t('h')}
                    <input aria-label={t('canvasHeight')} type="number" min="200" max="8000" step="1" value={dimensionDraft.height}
                      onChange={event => setDimensionDraft(prev => ({ ...prev, height: event.target.value }))}
                      className="mt-1 w-full min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white" />
                  </label>
                  <button type="submit" className="rounded-lg bg-indigo-100 px-3 py-1.5 text-xs font-semibold text-indigo-950 dark:bg-indigo-600 dark:text-white cursor-pointer">{t('set')}</button>
                </form>
                {dimensionError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{dimensionError}</p>}
                <div className="grid grid-cols-2 gap-1.5">
                  {aspectOptions.map((opt) => {
                    const presetMeta = PLATFORM_PRESETS.find(p => p.id === opt.id);
                    return (
                      <button
                        key={opt.id}
                        onClick={() => handleSelectCanvasSize(opt.id)}
                        className={`text-left px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer active:scale-[0.98] flex items-center gap-2 ${
                          aspectRatio.id === opt.id
                            ? 'bg-white/[0.08] border-white/30 text-white shadow-sm ring-1 ring-white/20'
                            : 'bg-white/[0.02] border-white/[0.06] text-white/60 hover:text-white hover:border-white/15 hover:bg-white/[0.05]'
                        }`}
                      >
                        <PlatformIcon kind={presetMeta?.icon || 'custom'} className="w-4 h-4 shrink-0" />
                        <span className="min-w-0">
                          <span className="block truncate">{platformLabel(opt, t)}</span>
                          <span className="block text-[10px] opacity-65 font-mono">{opt.id === 'auto' ? `${canonicalAutoW} × ${canonicalAutoH}` : opt.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Download Buttons */}
              <div className="mobile-export-actions space-y-2 pt-2">
                <button
                  onClick={handleDownload}
                  disabled={isExporting}
                  className="w-full bg-white hover:bg-white/90 text-black text-xs font-bold py-2.5 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExporting ? t('exporting') : t('downloadAtSize', { resolution: exportResolutionLabel, ...dynamicExportDimensions })}</span>
                </button>

                <button
                  onClick={handleCopyClipboard}
                  disabled={isExporting}
                  className="w-full bg-white/[0.04] hover:bg-white/[0.08] text-white/80 hover:text-white border border-white/10 text-xs font-semibold py-2 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? t('copiedToClipboard') : t('copyToClipboard2xHd')}</span>
                </button>
              </div>

              {/* Batch Multi-Size Export Section */}
              <div data-batch-export role="group" aria-label={t('batchMultiSizeExport')} tabIndex={isProUnlocked ? -1 : 0}
                onClick={event => {
                  if (!isProUnlocked) {
                    event.preventDefault();
                    if (!(event.target as HTMLElement).closest('input, button')) event.currentTarget.focus();
                    setShowProModal(true);
                  }
                }}
                onKeyDown={event => {
                  if (!isProUnlocked && event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
                    event.preventDefault(); setShowProModal(true);
                  }
                }}
                className={`mobile-export-batch p-3 bg-white/[0.02] rounded-xl border space-y-3 ${isProUnlocked ? 'border-white/[0.06]' : 'border-amber-500/20 cursor-pointer'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                    {isProUnlocked ? <Layers className="w-3.5 h-3.5 text-amber-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}
                    <span>{t('launchPackBatchExport')}</span>
                  </span>
                  {!isProUnlocked ? (
                    <span className="text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 uppercase tracking-wider">
                      PRO
                    </span>
                  ) : (
                    <span data-launch-pack-scale-badge className="text-[10.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white/[0.06] text-white/70 border border-white/10">
                      {t('output') + ' '}{exportScale === 4 ? '4K' : `${exportScale}x`}
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-white/50 leading-relaxed">
                  {isProUnlocked
                    ? t('exportAFullMultiPlatformLaunchPackIn')
                    : t('save30MinPerLaunchAutoReflowExport')}
                </p>

                {/* 1-Click Launch Pack Presets */}
                <div className="grid grid-cols-3 gap-1.5">
                  {LAUNCH_PACK_PRESETS.map(pack => {
                    const isPackSelected =
                      isProUnlocked &&
                      pack.aspectIds.length === selectedBatchAspects.length &&
                      pack.aspectIds.every(id => selectedBatchAspects.includes(id));
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        data-launch-pack-preset={pack.id}
                        onClick={event => {
                          if (!isProUnlocked) return;
                          event.stopPropagation();
                          setSelectedBatchAspects([...pack.aspectIds]);
                        }}
                        className={`text-left px-2 py-1.5 rounded-lg border text-[10.5px] transition-all cursor-pointer ${
                          isPackSelected
                            ? 'bg-amber-500/20 border-amber-400/60 text-amber-100 font-semibold'
                            : 'bg-white/[0.02] border-white/[0.08] text-white/70 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <span className="block font-bold truncate">{pack.name}</span>
                        <span className="block text-[9.5px] opacity-70 truncate">{pack.subtitle}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5 text-xs max-h-56 overflow-y-auto pr-0.5">
                  {aspectOptions.map((opt) => {
                    const isChecked = isProUnlocked && selectedBatchAspects.includes(opt.id);
                    const presetMeta = PLATFORM_PRESETS.find(p => p.id === opt.id);
                    const outDims = getCanonicalDimensions(
                      opt.id,
                      exportScale,
                      0,
                      0,
                      canonicalAutoW,
                      canonicalAutoH,
                      customCanvasSize.width,
                      customCanvasSize.height
                    );
                    return (
                      <label
                        key={opt.id}
                        data-batch-option={opt.id}
                        className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.06] hover:border-white/15 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            aria-disabled={!isProUnlocked}
                            onChange={(e) => {
                              if (!isProUnlocked) return;
                              if (e.target.checked) {
                                setSelectedBatchAspects([...selectedBatchAspects, opt.id]);
                              } else {
                                setSelectedBatchAspects(selectedBatchAspects.filter((id) => id !== opt.id));
                              }
                            }}
                            className="accent-indigo-400 rounded cursor-pointer shrink-0"
                          />
                          <PlatformIcon kind={presetMeta?.icon || 'custom'} className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-white/80 font-medium truncate">{platformLabel(opt, t)}</span>
                        </div>
                        <span className="text-[11px] font-mono text-white/40 shrink-0">{outDims.width} × {outDims.height}</span>
                      </label>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    data-launch-pack-zip
                    onClick={() => {
                      if (!isProUnlocked) {
                        setShowProModal(true);
                        return;
                      }
                      handleDownloadLaunchPackZip();
                    }}
                    disabled={isExporting || (isProUnlocked && selectedBatchAspects.length === 0)}
                    className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-bold py-2 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
                  >
                    {isProUnlocked ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>
                      {!isProUnlocked
                        ? t('unlockLaunchPackZipInPro')
                        : batchProgress
                        ? t('batchPackProgress', batchProgress)
                        : t('downloadLaunchPack', { count: selectedBatchAspects.length, scale: exportScale === 4 ? '4K' : `${exportScale}x` })}
                    </span>
                  </button>

                  {isProUnlocked && (
                    <button
                      type="button"
                      onClick={() => handleBatchExport()}
                      disabled={isExporting || selectedBatchAspects.length === 0}
                      className="w-full bg-white/[0.04] hover:bg-white/[0.08] text-white/75 hover:text-white border border-white/10 text-[11px] font-semibold py-1.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3 h-3" />
                      <span>
                        {batchProgress
                          ? t('batchExportProgress', batchProgress)
                          : t('batchExportSizes', { count: selectedBatchAspects.length, scale: exportScale === 4 ? '4K' : `${exportScale}x` })}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          </div>

        </aside>

      </main>
      </div>

      {/* Footer with Real Legal & Trust Links */}
      <footer className={`${studioMode === 'mockup' ? 'hidden lg:block ' : ''}border-t border-white/[0.06] bg-[#07080c] py-8 px-4 sm:px-6 lg:px-8 text-center text-xs text-white/40 space-y-3`}>
        <div className="flex flex-wrap items-center justify-center gap-6 text-xs font-medium text-white/60">
          <a href="/privacy/" target="_blank" rel="noopener" className="hover:text-white cursor-pointer flex items-center gap-1.5 transition-colors">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t('privacyPolicy')}</span>
          </a>
          <span>•</span>
          <a href="/terms/" target="_blank" rel="noopener" className="hover:text-white cursor-pointer flex items-center gap-1.5 transition-colors">
            <FileText className="w-3.5 h-3.5" />
            <span>{t('termsOfService')}</span>
          </a>
          <span>•</span>
          <button onClick={() => setActiveLegalModal('refund')} className="hover:text-white cursor-pointer flex items-center gap-1.5 transition-colors">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t('label30DayRefundGuarantee')}</span>
          </button>
          <span>•</span>
          <button onClick={() => setActiveLegalModal('contact')} className="hover:text-white cursor-pointer flex items-center gap-1.5 transition-colors">
            <Mail className="w-3.5 h-3.5" />
            <span>{t('contactFounder')}</span>
          </button>
          <span>•</span>
          <a href="/admin" className="hover:text-white text-white/70 cursor-pointer flex items-center gap-1.5 transition-colors">
            <Lock className="w-3.5 h-3.5" />
            <span>{t('admin')}</span>
          </a>
        </div>
        <nav aria-label={t('screenshotTools')} className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-white/60">
          <a href="/screenshot-beautifier/" className="hover:text-white">{t('screenshotBeautifier')}</a>
          <a href="/og-image-generator/" className="hover:text-white">{t('ogImageGenerator')}</a>
          <a href="/product-hunt-image-maker/" className="hover:text-white">{t('productHuntImageMaker')}</a>
          <a href="/add-text-to-image/" className="hover:text-white">{t('addTextToImage')}</a>
        </nav>
        <p className="text-[11px] text-white/60 max-w-2xl mx-auto">
          {t('label2026DevsnapkitStudioGradeVisualAssetStudioFor')}
        </p>
      </footer>

      {/* Pro Lifetime License Modal (with Creem Integration) */}
      {showProModal && (
        <Modal onClose={() => setShowProModal(false)} data-pro-modal aria-label={t('upgradeToPro')} className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl md:max-w-2xl lg:max-w-3xl w-full p-5 sm:p-6 shadow-2xl relative my-auto">
            
            <button
              onClick={() => setShowProModal(false)}
              data-modal-close aria-label={t('closeUpgradeDialog')}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer z-10"
              title={t('close')}
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header with integrated price pill */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-slate-800/80 pr-8">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-bold">
                  <Zap className="w-3.5 h-3.5 fill-amber-300" />
                  <span>{t('commercialCreatorProDeal')}</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">{locale === DEFAULT_LOCALE ? productCopy.title : t('productTitle', { product: proPricing.productName })}</h3>
                <p className="text-xs text-slate-400">{locale === DEFAULT_LOCALE ? productCopy.price : t('productPrice', { price: proPricing.displayPrice, currency: proPricing.currency })}</p>
              </div>
              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-1 shrink-0 pt-0.5">
                <div className="flex items-baseline gap-1.5">
                  <ProPrice />
                </div>
                <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  {t('lifetimeAccess')}
                </span>
              </div>
            </div>

            {/* Responsive 2-Column Content */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-4">
              <ProUpsellContent />

              {/* Right Column: Instant Checkout & Key Activation */}
              <div className="md:col-span-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t('instantCheckout')}
                  </div>

                  {/* Creem Checkout Container */}
                  <div className="w-full min-h-[44px] space-y-1.5">
                    {showPaymentDiscardedNotice && <p role="status" aria-live="polite" className="text-xs leading-relaxed text-emerald-200">{t('previousPaymentDiscardedYouCanPayAgainNow')}</p>}
                    {!pendingCreemOrder && (
                      <button
                        type="button"
                        data-creem-checkout
                        disabled={isStartingCheckout || isCapturingPayment}
                        onClick={handleStartCreemCheckout}
                        className="w-full min-h-[44px] bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold text-xs px-4 py-3 rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <Zap className="w-4 h-4 fill-white" />
                        <span>{isStartingCheckout ? t('startingSecureCreemCheckout') : t('checkoutWithCreem', { price: proPricing.displayPrice, currency: proPricing.currency })}</span>
                      </button>
                    )}
                    {isCapturingPayment && (
                      <div className="text-center py-2 text-xs font-semibold text-cyan-400 animate-pulse bg-cyan-950/40 border border-cyan-800/40 rounded-lg flex items-center justify-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>{t('verifyingCreemPaymentAndIssuingLicenseKey')}</span>
                      </div>
                    )}
                    {paymentError && <p role="alert" className="text-xs leading-relaxed text-rose-200 bg-rose-950/30 border border-rose-800/50 rounded-lg p-3">{paymentError}</p>}
                    {pendingCreemOrder && <div className="text-xs text-slate-300 rounded-lg border border-slate-700 p-3 space-y-2">
                      <p>{isCheckoutWindowActive ? t('finishOrCloseTheCreemCheckoutWindowTo') : t('anUnfinishedPaymentIsBeingCheckedAPending')}</p>
                      {fallbackCheckoutUrl && (
                        <div>
                          <a href={fallbackCheckoutUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-indigo-300 underline">
                            {t('openCreemCheckout') + ' '}<ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-2">
                        <button type="button" className="font-semibold text-cyan-300 underline disabled:opacity-50" disabled={!!pendingPaymentAction || isCapturingPayment || isCheckoutWindowActive} onClick={() => {
                          setPaymentError(t('checkingYourCreemReceipt'));
                          setPendingPaymentAction('recover');
                        }}>{t('recoverPayment')}</button>
                        <button type="button" className="font-semibold text-cyan-300 underline disabled:opacity-50" disabled={!!pendingPaymentAction || isCapturingPayment || isCheckoutWindowActive} onClick={() => {
                          setPaymentError(t('checkingYourCreemReceipt'));
                          setPendingPaymentAction('discard');
                        }}>{t('discardAndPayAgain')}</button>
                      </div>
                    </div>}
                  </div>

                  {/* Trust Badges */}
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                    <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> <span>{t('label30DayRefund')}</span></span>
                    <span className="flex items-center gap-1"><Lock className="w-3.5 h-3.5 text-indigo-400" /> <span>{t('label256BitSsl')}</span></span>
                    <span className="flex items-center gap-1"><Zap className="w-3.5 h-3.5 text-amber-400" /> <span>{t('instantKeyDelivery')}</span></span>
                  </div>
                </div>

                {/* License Key Activation input */}
                <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5 bg-slate-950 p-3 rounded-xl border border-slate-800">
                  <p className="text-[11px] text-slate-400 font-medium">{t('alreadyPurchasedEnterYourLicenseKey')}</p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={proLicenseInput}
                      onChange={(e) => {
                        setProLicenseInput(e.target.value);
                        setLicenseError('');
                      }}
                      placeholder="DSK-XXXX-XXXX-XXXX"
                      className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <button
                      onClick={handleActivatePro}
                      disabled={isVerifyingKey}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isVerifyingKey ? t('verifying') : t('activate')}
                    </button>
                  </div>
                  {licenseError && <p className="text-[11px] text-rose-400 text-center">{licenseError}</p>}
                  
                  <p className="text-[10px] text-slate-500 text-center pt-0.5">
                    {t('lostYourKey') + ' '}<button type="button" onClick={() => { setShowProModal(false); setClaimModalTab('claim'); setShowClaimModal(true); }} className="text-indigo-400 hover:underline">{t('claimWithOrderId')}</button>
                  </p>
                </div>
              </div>
            </div>

          </div>
        </Modal>
      )}

      {/* Pro License Activation & Claim Modal */}
      {showClaimModal && (
        <Modal onClose={() => setShowClaimModal(false)} data-claim-modal aria-label={t('licenseActivation')} className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-indigo-500/40 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setShowClaimModal(false)} aria-label={t('closeLicenseDialog')} data-modal-close
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 flex items-center justify-center mx-auto">
                <KeyRound className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-black text-white">{t('devsnapkitProLicense')}</h3>
              <p className="text-xs text-slate-300">
                {t('activateAnExistingLicenseKeyOrRetrieveYour')}
              </p>
            </div>

            {/* Segmented Tab Controls */}
            <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setClaimModalTab('key')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  claimModalTab === 'key'
                    ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t('enterLicenseKey')}</span>
              </button>
              <button
                type="button"
                onClick={() => setClaimModalTab('claim')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  claimModalTab === 'claim'
                    ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{t('claimViaOrderId')}</span>
              </button>
            </div>

            {/* Tab 1: Enter Existing License Key */}
            {claimModalTab === 'key' ? (
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-400">{t('devsnapkitProLicenseKey')}</label>
                  <input
                    type="text"
                    value={proLicenseInput}
                    onChange={(e) => {
                      setProLicenseInput(e.target.value);
                      setLicenseError('');
                    }}
                    placeholder="DSK-XXXX-XXXX-XXXX"
                    className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500 uppercase tracking-wider"
                  />
                </div>

                {licenseError && (
                  <p className="text-[11px] text-rose-400">{licenseError}</p>
                )}

                <button
                  onClick={handleActivatePro}
                  disabled={isVerifyingKey}
                  className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  {isVerifyingKey ? t('verifyingWithServer') : t('activateProLifetimePass')}
                </button>

                <p className="text-[11px] text-slate-400 text-center pt-1">
                  {t('donTHaveYourKeyHandy') + ' '}<button type="button" onClick={() => setClaimModalTab('claim')} className="text-indigo-400 hover:underline">{t('claimWithOrderDetails')}</button>
                </p>
              </div>
            ) : (
              /* Tab 2: Claim via Creem Receipt */
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-400">{t('creemOrderIdCheckoutIdRequired')}</label>
                  <input
                    type="text"
                    value={claimOrderId}
                    onChange={(e) => setClaimOrderId(e.target.value)}
                    placeholder={t('eGOrd4adwwxjmlpes4kj4xqnnua')}
                    className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <p className="text-[11px] text-slate-400">{t('findYourOrderIdOrdOrCheckoutId')}</p>

                {claimError && (
                  <p className="text-[11px] text-rose-400">{claimError}</p>
                )}

                <button
                  onClick={handleClaimLicense}
                  disabled={isClaiming}
                  className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  {isClaiming ? t('authenticatingOrder') : t('verifyPurchaseRetrieveKey')}
                </button>

                <p className="text-[11px] text-slate-400 text-center pt-1">
                  {t('alreadyHaveYourKey') + ' '}<button type="button" onClick={() => setClaimModalTab('key')} className="text-indigo-400 hover:underline">{t('switchToEnterLicenseKey')}</button>
                </p>
              </div>
            )}

            <p className="text-[11px] text-slate-500 text-center">
              {t('needImmediateHelpContact') + ' '}<a href="mailto:support@devsnapkit.com" className="text-indigo-400 underline">support@devsnapkit.com</a>
            </p>
          </div>
        </Modal>
      )}

      {/* Purchase Success & License Key Delivery Modal */}
      {showSuccessModal && (
        <Modal onClose={() => setShowSuccessModal(false)} aria-label={t('paymentVerified')} className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl relative">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-black text-white">{t('paymentVerified2')}</h3>
              <p className="text-xs text-slate-300">
                {locale === DEFAULT_LOCALE ? productCopy.success : t('productSuccess')}
              </p>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('yourPersonalLicenseKey')}</p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={purchasedLicenseKey}
                  className="flex-1 bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-2 text-sm font-mono font-bold text-emerald-400 select-all focus:outline-none"
                />
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(purchasedLicenseKey);
                    setKeyCopied(true);
                    setTimeout(() => setKeyCopied(false), 2000);
                  }}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold px-3 py-2 rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{keyCopied ? t('copied') : t('copy')}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-1">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{t('keepThisLicenseKeyInYourRecordsYou')}</span>
              </p>
            </div>

            <button
              onClick={() => setShowSuccessModal(false)}
              data-modal-close
              className="w-full bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm py-2.5 rounded-xl transition-all cursor-pointer"
            >
              {t('startCreatingMockups')}
            </button>
          </div>
        </Modal>
      )}

      {/* Keyboard Shortcuts Modal (F2) */}
      {showShortcutsModal && (
        <Modal onClose={() => setShowShortcutsModal(false)} aria-label={t('keyboardShortcuts2')} className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setShowShortcutsModal(false)}
              data-modal-close aria-label={t('closeShortcutsDialog')}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-bold mb-1">
                <Keyboard className="w-3.5 h-3.5" />
                <span>{t('keyboardShortcuts3')}</span>
              </div>
              <h3 className="text-xl font-black text-white">{t('keyboardShortcuts4')}</h3>
              <p className="text-xs text-slate-400">{t('boostYourWorkflowWithEssentialShortcuts')}</p>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 divide-y divide-slate-800/80 text-xs">
              <div className="flex items-center justify-between py-2.5 first:pt-0">
                <span className="text-slate-300 font-medium">{t('undo')}</span>
                <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-200">⌘Z / Ctrl+Z</kbd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-300 font-medium">{t('redo')}</span>
                <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-200">⇧⌘Z / Ctrl+Shift+Z</kbd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-300 font-medium">{t('exportDownload')}</span>
                <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-200">⌘S / Ctrl+S</kbd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-300 font-medium">{t('pasteImage')}</span>
                <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-200">⌘V / Ctrl+V</kbd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-300 font-medium">{t('singleDuoMode')}</span>
                <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-200">1 / 2</kbd>
              </div>
              <div className="flex items-center justify-between py-2.5 last:pb-0">
                <span className="text-slate-300 font-medium">{t('clearSlot2Image')}</span>
                <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-200">{t('textDeleteKeys')}</kbd>
              </div>
            </div>

            <button
              onClick={() => setShowShortcutsModal(false)}
              className="w-full bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm py-2.5 rounded-xl transition-all cursor-pointer"
            >
              {t('gotIt')}
            </button>
          </div>
        </Modal>
      )}

      {/* From URL Controlled Preview Modal */}
      {showFromUrlModal && urlKitConfig?.enabled && (
        <FromUrlModal
          config={urlKitConfig}
          initialUrl={prefilledUrlKitUrl}
          autoStart={autoStartUrlKit}
          isCheckingLicense={isCheckingSavedLicense}
          isProUnlocked={isProUnlocked}
          storedLicenseKey={purchasedLicenseKey || (() => { try { return localStorage.getItem('devsnapkit_license_key') || ''; } catch { return ''; } })()}
          onClose={() => {
            setShowFromUrlModal(false);
            setAutoStartUrlKit(false);
            setPrefilledUrlKitUrl('');
          }}
          onRequestPro={() => {
            setShowFromUrlModal(false);
            setAutoStartUrlKit(false);
            setPrefilledUrlKitUrl('');
            setShowProModal(true);
          }}
          onUploadLocalScreenshot={() => fileInputRef.current?.click()}
          onCaptureStarted={() => {
            const serial = ++urlKitRequestSerial.current;
            urlKitBaselineRef.current = editorHistory.getLatestSnapshot();
            return serial;
          }}
          hasCanvasConflict={() => Boolean(urlKitBaselineRef.current && !equalValues(urlKitBaselineRef.current, editorHistory.getLatestSnapshot()))}
          isRequestActive={serial => serial === urlKitRequestSerial.current}
          onApplyDraft={handleApplyUrlKitDraft}
        />
      )}

      {/* Legal & Support Modals */}
      <LegalModals
        activeModal={activeLegalModal}
        onClose={() => setActiveLegalModal(null)}
      />

    </div>
  );
}
