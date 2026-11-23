export type PlatformIconKind =
  | 'auto'
  | 'x'
  | 'instagram'
  | 'story'
  | 'facebook'
  | 'linkedin'
  | 'youtube'
  | 'appstore'
  | 'producthunt'
  | 'landscape'
  | 'custom';

export interface PlatformPreset {
  id: string;
  label: string;
  shortLabel: string;
  desc: string;
  icon: PlatformIconKind;
  showInPicker?: boolean;
}

export interface LaunchPackPreset {
  id: string;
  name: string;
  subtitle: string;
  aspectIds: string[];
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  { id: 'auto', label: 'Auto', shortLabel: 'Auto', desc: 'fits the image', icon: 'auto', showInPicker: true },
  { id: 'og', label: 'Facebook / OG', shortLabel: 'Twitter', desc: '1200 × 630', icon: 'facebook', showInPicker: true },
  { id: '16-9', label: '16:9 Landscape', shortLabel: '16:9', desc: '1920 × 1080', icon: 'landscape', showInPicker: false },
  { id: '1-1', label: 'X Square', shortLabel: '1:1', desc: '1080 × 1080', icon: 'x', showInPicker: true },
  { id: 'x-post', label: 'X', shortLabel: 'X', desc: '1600 × 900', icon: 'x', showInPicker: true },
  { id: 'product-hunt', label: 'Product Hunt', shortLabel: 'Product Hunt', desc: '1270 × 760', icon: 'producthunt', showInPicker: true },
  { id: 'linkedin', label: 'LinkedIn', shortLabel: 'LinkedIn', desc: '1200 × 627', icon: 'linkedin', showInPicker: true },
  { id: 'youtube', label: 'YouTube', shortLabel: 'YouTube', desc: '1280 × 720', icon: 'youtube', showInPicker: true },
  { id: 'ig-post', label: 'Instagram', shortLabel: 'Instagram', desc: '1080 × 1350', icon: 'instagram', showInPicker: true },
  { id: 'ig-story', label: 'Story', shortLabel: 'Story', desc: '1080 × 1920', icon: 'story', showInPicker: true },
  { id: 'app-store-iphone', label: 'App Store iPhone', shortLabel: 'iPhone', desc: '1320 × 2868', icon: 'appstore', showInPicker: true },
  { id: 'app-store-ipad', label: 'App Store iPad', shortLabel: 'iPad', desc: '2064 × 2752', icon: 'appstore', showInPicker: true },
  { id: '4-3', label: '4:3 Showcase', shortLabel: '4:3', desc: '1200 × 900', icon: 'landscape', showInPicker: false },
];

/** Ordered display list for the destination-first Platform Size Picker dropdown. */
export const PICKER_ORDER = [
  'auto',
  'x-post',
  '1-1',
  'ig-post',
  'ig-story',
  'og',
  'linkedin',
  'youtube',
  'app-store-iphone',
  'app-store-ipad',
  'product-hunt',
] as const;

export const LAUNCH_PACK_PRESETS: LaunchPackPreset[] = [
  {
    id: 'indie-launch',
    name: 'Indie Launch',
    subtitle: 'PH · X · LinkedIn · OG',
    aspectIds: ['product-hunt', 'x-post', 'linkedin', 'og'],
  },
  {
    id: 'social-pack',
    name: 'Social Pack',
    subtitle: 'X · Square · IG · Story',
    aspectIds: ['x-post', '1-1', 'ig-post', 'ig-story'],
  },
  {
    id: 'app-store',
    name: 'App Store Kit',
    subtitle: 'iPhone · iPad · X',
    aspectIds: ['app-store-iphone', 'app-store-ipad', 'x-post'],
  },
];
