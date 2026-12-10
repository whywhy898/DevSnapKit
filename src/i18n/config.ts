import localesConfig from '../../shared/i18n/locales.json';

export type SupportedLocale = keyof typeof localesConfig.locales;
export const SUPPORTED_LOCALES = localesConfig.locales;
export const DEFAULT_LOCALE = localesConfig.defaultLocale as SupportedLocale;
export const LOCALE_STORAGE_KEY = 'devsnapkit_locale';

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SUPPORTED_LOCALES, value);
}

function matchLocale(raw?: string | null): SupportedLocale | undefined {
  const code = raw?.trim().toLowerCase();
  if (!code) return undefined;
  const locales = Object.keys(SUPPORTED_LOCALES) as SupportedLocale[];
  return locales.find(locale => locale.toLowerCase() === code) ??
    locales.find(locale => locale.toLowerCase() === code.split('-')[0]);
}

export function normalizeLocale(raw?: string | null): SupportedLocale {
  return matchLocale(raw) ?? DEFAULT_LOCALE;
}

const prefixes = (Object.entries(SUPPORTED_LOCALES) as [SupportedLocale, typeof SUPPORTED_LOCALES[SupportedLocale]][])
  .filter(([, { prefix }]) => prefix)
  .sort((a, b) => b[1].prefix.length - a[1].prefix.length);

function matchPathPrefix(path: string) {
  return prefixes.find(([, { prefix }]) => path === prefix || path.startsWith(prefix + '/'));
}

export function stripLocalePrefix(path: string): string {
  const match = matchPathPrefix(path);
  return match ? path.slice(match[1].prefix.length) || '/' : path;
}

const marketingParameter = /^(utm_[a-z0-9_]+|ref|via|source|gclid|gbraid|wbraid|fbclid|msclkid|yclid|twclid|li_fat_id|mc_cid|mc_eid|_ga|_gl)$/i;

export function resolveInitialLocale(
  search = typeof window === 'undefined' ? '' : window.location.search,
  referrer = typeof document === 'undefined' ? '' : document.referrer,
  origin = typeof window === 'undefined' ? '' : window.location.origin,
): SupportedLocale {
  const explicit = matchLocale(new URLSearchParams(search).get('lang'));
  if (explicit) return explicit;
  try {
    const url = new URL(referrer);
    if (url.origin === origin) {
      const prefixed = matchPathPrefix(url.pathname);
      if (prefixed) return prefixed[0];
      const studioUrl = url.pathname === '/' && [...url.searchParams.keys()].some(key => !marketingParameter.test(key));
      if (!studioUrl && !url.pathname.startsWith('/admin')) return DEFAULT_LOCALE;
    }
  } catch {
    // A missing or malformed referrer carries no language information.
  }
  try {
    return normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return DEFAULT_LOCALE;
  }
}

export function persistLocale(locale: SupportedLocale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage may be unavailable in private or embedded contexts.
  }
}

export function studioReturnQuery(locale: SupportedLocale): string {
  const query = new URLSearchParams({ editor: '1' });
  if (locale !== DEFAULT_LOCALE) query.set('lang', locale);
  return '?' + query.toString();
}

export function syncLocaleToDocumentAndUrl(locale: SupportedLocale, persist = true): void {
  if (typeof window === 'undefined') return;
  document.documentElement.lang = locale;
  if (persist) persistLocale(locale);
  const url = new URL(window.location.href);
  if (locale === DEFAULT_LOCALE && !url.searchParams.has('lang')) return;
  if (locale !== DEFAULT_LOCALE && url.searchParams.get('lang') === locale) return;
  if (locale === DEFAULT_LOCALE) url.searchParams.delete('lang');
  else url.searchParams.set('lang', locale);
  window.history.replaceState(window.history.state, '', url);
}
