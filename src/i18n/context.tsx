import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_LOCALE, syncLocaleToDocumentAndUrl, type SupportedLocale } from './config';
import { enMessages, type MessageKey } from './messages/en';

type Messages = Record<MessageKey, string>;
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;
export type LoadedLocale = { locale: SupportedLocale; messages: Messages };

const LOCALE_LOADERS: Record<SupportedLocale, () => Promise<Messages>> = {
  en: async () => enMessages,
  es: () => import('./messages/es').then(module => module.esMessages),
  fr: () => import('./messages/fr').then(module => module.frMessages),
  de: () => import('./messages/de').then(module => module.deMessages),
};

const fallback: LoadedLocale = { locale: DEFAULT_LOCALE, messages: enMessages };

export async function preloadLocale(locale: SupportedLocale): Promise<LoadedLocale> {
  if (locale === DEFAULT_LOCALE) return fallback;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Locale load timed out')), 4000);
    });
    const messages = await Promise.race([LOCALE_LOADERS[locale](), timeout]);
    return { locale, messages };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

function translator(messages: Messages): Translate {
  return (key, values) => {
    const message = messages[key];
    return values ? message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : placeholder) : message;
  };
}

const I18nContext = createContext({
  locale: DEFAULT_LOCALE,
  setLocale: (_locale: SupportedLocale): void => {},
  isLoadingLocale: false,
  t: translator(enMessages),
});

export function I18nProvider({ initial, children }: { initial: LoadedLocale; children: ReactNode }) {
  const [loaded, setLoaded] = useState(initial);
  const [isLoadingLocale, setLoadingLocale] = useState(false);
  const request = useRef(0);
  const setLocale = useCallback(async (locale: SupportedLocale) => {
    const id = ++request.current;
    setLoadingLocale(true);
    const next = await preloadLocale(locale);
    if (id !== request.current) return;
    syncLocaleToDocumentAndUrl(next.locale);
    setLoaded(next);
    setLoadingLocale(false);
  }, []);
  const value = useMemo(() => ({
    locale: loaded.locale,
    setLocale,
    isLoadingLocale,
    t: translator(loaded.messages),
  }), [loaded, setLocale, isLoadingLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
