import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const root = new URL('../', import.meta.url);
const load = createTypeScriptLoader(fileURLToPath(root));
const registry = JSON.parse(fs.readFileSync(new URL('shared/i18n/locales.json', root), 'utf8'));
const translated = Object.keys(registry.locales).filter(locale => locale !== registry.defaultLocale);
const backendCodes = [
  'service_disabled', 'misconfigured', 'unauthorized', 'turnstile_failed', 'invite_required', 'quota_exceeded',
  'daily_quota_exceeded', 'rate_limited', 'concurrency_limited', 'idempotency_conflict', 'in_progress',
  'invalid_url', 'ssrf_blocked', 'domain_not_allowed', 'outbound_blocked', 'robots_disallowed',
  'login_or_challenge_wall', 'untrustworthy_page', 'redirect_limit_exceeded', 'redirect_loop',
  'capture_timeout', 'cancelled', 'capture_failed', 'network_error',
];

for (const locale of translated) test(`the compiled ${locale} dictionary covers English messages and all 31 capture errors`, async () => {
  const { enMessages } = load('src/i18n/messages/en.ts');
  const { [locale + 'Messages']: messages } = load(`src/i18n/messages/${locale}.ts`);
  assert.deepEqual(Object.keys(messages).sort(), Object.keys(enMessages).sort());
  for (const key of Object.keys(enMessages)) {
    assert.ok(messages[key].trim().length > 0, key);
    const placeholders = message => [...message.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();
    assert.deepEqual(placeholders(messages[key]), placeholders(enMessages[key]), key);
  }
  const { preloadLocale } = load('src/i18n/context.tsx');
  const { localizeUrlKitError } = load('src/i18n/urlKitErrors.ts');
  const { normalizeClientUrl } = load('src/urlToKit/client.ts');
  const localized = await preloadLocale(locale);
  assert.equal(localized.locale, locale);
  const client = [
    ['', 'url_empty'],
    ['https://example.com/' + 'a'.repeat(2048), 'url_too_long'],
    ['https://%', 'url_invalid_syntax'],
    ['ftp://example.com', 'url_unsupported_protocol'],
    ['https://user:password@example.com', 'url_embedded_credentials'],
    ['https://example.com:444', 'url_non_standard_port'],
    ['http://localhost', 'url_private_or_ip'],
  ];
  for (const [url, code] of client) {
    const result = normalizeClientUrl(url);
    assert.equal(result.ok, false);
    assert.equal(result.errorCode, code);
    assert.equal(result.error, enMessages['urlError_' + code]);
  }
  for (const code of [...backendCodes, ...client.map(([, code]) => code)]) {
    const key = 'urlError_' + code;
    assert.notEqual(messages[key], enMessages[key], code);
    assert.equal(localizeUrlKitError(code, 'English fallback', key => localized.messages[key]), messages[key]);
  }
  assert.equal(localizeUrlKitError('unlisted', 'English fallback', key => localized.messages[key]), messages.urlError_unknown);
});

test('Studio resolves explicit locale, same-origin landing and saved preference in order', () => {
  const replacements = [];
  const values = new Map([['devsnapkit_locale', 'es']]);
  const origin = registry.siteUrl;
  const document = { documentElement: { lang: 'en' } };
  const window = {
    localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    location: new URL(origin + '/?editor=1&aspect=og#from_url=https%3A%2F%2Fexample.com'),
    history: { state: { key: 'unchanged' }, replaceState: (state, _, url) => replacements.push({ state, url }) },
  };
  const browser = createTypeScriptLoader(fileURLToPath(root), { window, document });
  const { DEFAULT_LOCALE, SUPPORTED_LOCALES, normalizeLocale, resolveInitialLocale, stripLocalePrefix, syncLocaleToDocumentAndUrl } =
    browser('src/i18n/config.ts');
  assert.deepEqual(Object.keys(SUPPORTED_LOCALES), Object.keys(registry.locales));
  assert.equal(DEFAULT_LOCALE, registry.defaultLocale);
  for (const code of ['es', 'ES', 'es-ES', 'es-419']) assert.equal(normalizeLocale(code), 'es');
  for (const code of [undefined, 'it', '<invalid>', '']) assert.equal(normalizeLocale(code), 'en');
  assert.equal(normalizeLocale('FR-ca'), 'fr');
  assert.equal(normalizeLocale('de-DE'), 'de');
  assert.equal(resolveInitialLocale('', origin + '/fr/product-hunt-image-maker/', origin), 'fr');
  assert.equal(stripLocalePrefix('/de/add-text-to-image/'), '/add-text-to-image/');
  assert.equal(resolveInitialLocale('?lang=en', origin + '/es/', origin), 'en');
  assert.equal(resolveInitialLocale('?lang=es', origin + '/og-image-generator/', origin), 'es');
  assert.equal(resolveInitialLocale('', origin + '/es/og-image-generator/', origin), 'es');
  assert.equal(resolveInitialLocale('', origin + '/og-image-generator/', origin), 'en');
  assert.equal(resolveInitialLocale('', origin + '/?utm_campaign=test', origin), 'en');
  assert.equal(resolveInitialLocale('', origin + '/?editor=1', origin), 'es');
  assert.equal(resolveInitialLocale('', 'https://referrer.example/es/', origin), 'es');
  assert.equal(resolveInitialLocale('', '', origin), 'es');
  assert.equal(stripLocalePrefix('/es'), '/');
  assert.equal(stripLocalePrefix('/es/og-image-generator/'), '/og-image-generator/');
  assert.equal(stripLocalePrefix('/esoteric/'), '/esoteric/');
  const { seoFunnelFromParams } = browser('src/seoEntry.ts');
  assert.equal(seoFunnelFromParams(new URLSearchParams(), origin + '/es/og-image-generator/', origin), 'og');
  assert.equal(seoFunnelFromParams(new URLSearchParams(), 'https://other.example/es/og-image-generator/', origin), null);
  syncLocaleToDocumentAndUrl('es');
  assert.equal(document.documentElement.lang, 'es');
  const [{ state, url }] = replacements;
  assert.equal(String(url), origin + '/?editor=1&aspect=og&lang=es#from_url=https%3A%2F%2Fexample.com');
  assert.equal(state, window.history.state);
  window.location = url;
  syncLocaleToDocumentAndUrl('en');
  assert.equal(values.get('devsnapkit_locale'), 'en');
  assert.equal(String(replacements[1].url), origin + '/?editor=1&aspect=og#from_url=https%3A%2F%2Fexample.com');
});

test('scene placeholders choose the entry language and retain default English values', () => {
  const { buildCuratedSnapshot } = load('src/templates/collection/apply.ts');
  const { openProductHuntGallerySlots } = load('src/templates/collection/scenes.ts');
  const base = { imageSrc: 'own.png', primaryMediaOrigin: { kind: 'user' }, textDocument: { version: 1, layers: [] }, layoutMode: 'single' };
  const copy = next => Array.from(next.textDocument.layers, layer => layer.content);
  for (const id of ['scene-og', 'scene-producthunt']) {
    assert.deepEqual(copy(buildCuratedSnapshot(base, id, 'scene')), ['Your headline here', 'Your subheading here']);
    for (const [locale, expected] of Object.entries({
      es: ['Tu titular aquí', 'Tu subtítulo aquí'],
      fr: ['Votre titre ici', 'Votre sous-titre ici'],
      de: ['Deine Überschrift hier', 'Dein Untertitel hier'],
    })) {
      assert.deepEqual(copy(buildCuratedSnapshot(base, id, 'scene', locale)), expected);
      if (id === 'scene-producthunt') {
        const english = buildCuratedSnapshot(base, id, 'scene');
        assert.deepEqual(copy(openProductHuntGallerySlots(english, locale)), expected);
        assert.deepEqual(copy(openProductHuntGallerySlots(english)), ['Your headline here', 'Your subheading here']);
      }
    }
  }
});

test('each translated dictionary ships in its own dynamic chunk', () => {
  const dist = new URL('dist/assets/', root);
  const chunks = fs.readdirSync(dist).filter(name => name.endsWith('.js'));
  const contents = name => fs.readFileSync(new URL(name, dist), 'utf8');
  for (const locale of translated) {
    const dictionary = chunks.filter(name => name.startsWith(locale + '-'));
    const marker = load(`src/i18n/messages/${locale}.ts`)[locale + 'Messages'].yourCurrentCanvasRemainsSafeUntilYouReview;
    assert.equal(dictionary.length, 1);
    assert.ok(contents(dictionary[0]).includes(marker));
    assert.ok(chunks.filter(name => name !== dictionary[0]).every(name => !contents(name).includes(marker)));
    assert.ok(chunks.some(name => /^studio-/.test(name) && contents(name).includes(dictionary[0])));
  }
});

test('Creem checkout validates optional locale before appending it to the success URL', async () => {
  const successUrls = [];
  const checkout = createTypeScriptLoader(fileURLToPath(root), {
    AbortSignal, Headers, Request, Response,
    fetch: async (url, options) => {
      assert.equal(url, 'https://test-api.creem.io/v1/checkouts');
      successUrls.push(JSON.parse(options.body).success_url);
      return Response.json({ id: 'ch_test123', checkout_url: 'https://checkout.creem.io/ch_test123' });
    },
  })('functions/api/creem-create-checkout.ts');
  const env = {
    CREEM_MODE: 'test', CREEM_API_KEY: 'creem_test_key', CREEM_PRODUCT_ID: 'prod_test',
    DSK_SERVER_SECRET: 'mock-secret-used-only-by-local-tests',
  };
  for (const locale of [undefined, 'en', ...translated, 'es-ES', 'toString', { code: 'es' }]) {
    const request = new Request('https://devsnapkit.com/api/creem-create-checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currency: 'USD', locale }),
    });
    const response = await checkout.onRequestPost({ request, env });
    assert.equal(response.status, 200);
    assert.equal(successUrls.at(-1), registry.siteUrl + '/?editor=1&creem_return=1' + (translated.includes(locale) ? '&lang=' + locale : ''));
  }
});
