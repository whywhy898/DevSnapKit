// The shared runtime is loaded before the studio entry in index.html.
declare global {
  interface Window {
    DevSnapKitAnalytics?: { track(event: string, metadata?: Record<string, unknown>): void };
  }
}

export type TelemetryEventType = 
  | 'seo_landing_view'
  | 'seo_editor_open'
  | 'page_view'
  | 'upload_image'
  | 'upload_logo'
  | 'preset_change'
  | 'theme_change'
  | 'bg_type_change'
  | 'export_image'
  | 'copy_image'
  | 'pro_modal_open'
  | 'checkout_click'
  | 'media_slot_add'
  | 'media_slot_replace'
  | 'layout_mode_change'
  | 'duo_layout_change'
  | 'undo_action'
  | 'redo_action'
  | 'hide_mockup_toggle'
  | 'zoom_change'
  | 'mockup_zoom_change'
  | 'bg_image_upload'
  | 'theme_mode_toggle'
  | 'poster_open'
  | 'poster_asset_replaced'
  | 'poster_export_success'
  | 'poster_export_failed'
  | 'url_kit_start'
  | 'url_kit_draft_ready'
  | 'url_kit_applied'
  | 'url_kit_exported'
  | 'url_kit_failed';

const TRACKED_EVENTS = new Set<TelemetryEventType>([
  'seo_landing_view',
  'seo_editor_open',
  'page_view',
  'upload_image',
  'upload_logo',
  'media_slot_add',
  'media_slot_replace',
  'preset_change',
  'theme_change',
  'bg_type_change',
  'export_image',
  'copy_image',
  'pro_modal_open',
  'checkout_click',
  'url_kit_start',
  'url_kit_draft_ready',
  'url_kit_applied',
  'url_kit_exported',
  'url_kit_failed',
]);

const URL_KIT_SAFE_KEYS = new Set([
  'status',
  'errorCode',
  'latencyBucket',
  'degraded',
  'extractor',
  'hasImage',
  'replacedImage',
  'canvasAspect',
  'method',
  'locale',
]);

function sanitizeUrlKitMetadata(metadata?: Record<string, any>): Record<string, string | number | boolean> | undefined {
  if (!metadata || typeof metadata !== 'object') return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (!URL_KIT_SAFE_KEYS.has(key)) continue;
    if (typeof value === 'boolean') clean[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value;
    else if (typeof value === 'string') clean[key] = value.slice(0, 48);
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

const SESSION_DEDUPED_EVENTS = new Set<TelemetryEventType>([
  'preset_change',
  'theme_change',
  'bg_type_change',
]);

const emittedDedupedEvents = new Set<TelemetryEventType>();

export function trackEvent(eventType: TelemetryEventType, metadata?: Record<string, any>) {
  if (typeof window === 'undefined') return;
  if (!TRACKED_EVENTS.has(eventType)) return;
  if (SESSION_DEDUPED_EVENTS.has(eventType)) {
    if (emittedDedupedEvents.has(eventType)) return;
    emittedDedupedEvents.add(eventType);
  }
  const safeMeta = eventType.startsWith('url_kit_') ? sanitizeUrlKitMetadata(metadata) : metadata;
  try { window.DevSnapKitAnalytics?.track(eventType, safeMeta); } catch {}
}
