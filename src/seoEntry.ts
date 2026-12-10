import { isProductHuntGalleryEntry } from './templates/collection/scenes';
import { stripLocalePrefix } from './i18n/config';

export type SeoFunnel = 'beautifier' | 'og' | 'producthunt' | 'text';

const PATHS: Record<string, SeoFunnel> = {
  '/screenshot-beautifier/': 'beautifier',
  '/og-image-generator/': 'og',
  '/product-hunt-image-maker/': 'producthunt',
  '/add-text-to-image/': 'text',
};

/** Which SEO landing opened the studio. Plain `/?editor=1` and `?tool=text` stay the generic editor. */
export function seoFunnelFromParams(params: { get(name: string): string | null }, referrer = '', origin = ''): SeoFunnel | null {
  const from = params.get('from');
  if (from === 'screenshot-beautifier') return 'beautifier';
  if (from === 'og-image-generator') return 'og';
  if (from === 'product-hunt-image-maker') return 'producthunt';
  if (from === 'add-text-to-image') return 'text';
  if (params.get('scene') === 'og' && params.get('aspect') === 'og') return 'og';
  if (isProductHuntGalleryEntry(params)) return 'producthunt';
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (origin && url.origin !== origin) return null;
    const pathname = stripLocalePrefix(url.pathname);
    const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
    return PATHS[path] ?? null;
  } catch {
    return null;
  }
}
