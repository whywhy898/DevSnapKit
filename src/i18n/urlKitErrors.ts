import type { Translate } from './context';
import type { UrlKitStylePreset } from '../urlToKit/types';
import { enMessages, type MessageKey } from './messages/en';

export type ClientUrlErrorCode =
  | 'url_empty'
  | 'url_too_long'
  | 'url_invalid_syntax'
  | 'url_unsupported_protocol'
  | 'url_embedded_credentials'
  | 'url_non_standard_port'
  | 'url_private_or_ip';

const layoutKeys: Record<UrlKitStylePreset, [MessageKey, MessageKey]> = {
  brand: ['urlLayoutEditorial', 'urlHintEditorial'],
  minimal: ['urlLayoutCenter', 'urlHintCenter'],
  dark: ['urlLayoutDark', 'urlHintDark'],
  spotlight: ['urlLayoutSplit', 'urlHintSplit'],
  paper: ['urlLayoutDuo', 'urlHintDuo'],
};

export function urlKitLayoutCopy(style: UrlKitStylePreset, t: Translate) {
  const [label, hint] = layoutKeys[style];
  return { label: t(label), hint: t(hint) };
}

export function localizeUrlKitError(code: string, fallbackMessage: string, t: Translate): string {
  const key = `urlError_${code}` as MessageKey;
  if (Object.prototype.hasOwnProperty.call(enMessages, key)) return t(key);
  const generic = t('urlError_unknown');
  return generic === enMessages.urlError_unknown && fallbackMessage ? fallbackMessage : generic;
}
