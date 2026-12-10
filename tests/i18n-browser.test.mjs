import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clickButton, downloadPng, launchBrowser } from './helpers/browser.mjs';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const fixture = fileURLToPath(new URL('../public/seo/examples/og-original.png', import.meta.url));
const secondFixture = fileURLToPath(new URL('../public/seo/examples/ph-secondary-original.png', import.meta.url));
const registry = JSON.parse(await fs.readFile(new URL('../shared/i18n/locales.json', import.meta.url), 'utf8'));
const load = createTypeScriptLoader(fileURLToPath(new URL('../', import.meta.url)));
const localized = ['es', 'fr', 'de'];
const messages = Object.fromEntries(localized.map(locale => [locale, load(`src/i18n/messages/${locale}.ts`)[locale + 'Messages']]));
const viewport = { width: 1440, height: 1100, deviceScaleFactor: 1 };
const checkoutId = 'ch_localized123';
const transactionId = 'ord_localized123';
const licenseKey = 'DSK-AAAA-BBBB-CCCC';
const received = [];
const checkoutRequests = [];
let server, origin, browser, evidence;

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8',
};
const config = { enabled: true, allowAnyPublicDomain: true, freeTrialLimit: 3, proDailyLimit: 20, inviteRequired: false };
const json = (res, data, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
};

async function requestBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

before(async () => {
  await fs.access(path.join(dist, 'es', 'index.html'));
  const screenshot = 'data:image/png;base64,' + (await fs.readFile(fixture)).toString('base64');
  server = http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname === '/api/telemetry/event') {
        received.push(await requestBody(req));
        return json(res, { ok: true });
      }
      if (pathname === '/api/url-to-kit/config') return json(res, config);
      if (pathname === '/api/url-to-kit') {
        const { url } = await requestBody(req);
        const { hostname } = new URL(url);
        if (hostname === 'blocked.example') {
          return json(res, { ok: false, code: 'login_or_challenge_wall', error: 'The website requires a login.' }, 422);
        }
        return json(res, {
          ok: true, status: 'ready', hostname,
          screenshotDataUrl: screenshot, screenshotLabel: 'Website hero', screenshotWidth: 1280, screenshotHeight: 800,
          captureKind: 'website_hero', headline: 'Plan your next release', headlineSource: 'From <h1>',
          description: 'A simple workspace for small teams.', descriptionSource: 'From hero subtitle',
          brandName: 'Release Board', extractor: 'rules', recommendedStyle: 'brand',
          quota: { tier: 'free', userUsed: 1, userLimit: 3, userRemaining: 2, dailyUsed: 1, dailyLimit: 50 },
        });
      }
      if (pathname === '/api/creem-create-checkout') {
        checkoutRequests.push(await requestBody(req));
        return json(res, { id: checkoutId, checkoutUrl: 'https://checkout.creem.io/' + checkoutId });
      }
      if (pathname === '/api/creem-verify-checkout') return json(res, { success: true, status: 'COMPLETED', licenseKey });
      if (pathname === '/api/verify-license') return json(res, { valid: true, tier: 'pro_lifetime' });
      if (pathname === '/api/claim-license') return json(res, { success: true, licenseKey });
      if (pathname.startsWith('/api/')) return json(res, { ok: true });
      const target = path.resolve(dist, '.' + decodeURIComponent(pathname), pathname.endsWith('/') ? 'index.html' : '');
      if (!target.startsWith(dist)) return res.writeHead(404).end();
      const bytes = await fs.readFile(target);
      res.writeHead(200, { 'Content-Type': mime[path.extname(target)] ?? 'application/octet-stream' });
      res.end(bytes);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') {
        res.writeHead(404, { 'Content-Type': mime['.html'] });
        res.end(await fs.readFile(path.join(dist, '404.html')));
      } else {
        json(res, { message: error.message }, 500);
      }
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await launchBrowser();
  evidence = await fs.mkdtemp(path.join(dist, '.i18n-browser-'));
});

after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  if (evidence && path.dirname(path.resolve(evidence)) === path.resolve(dist)) {
    await fs.rm(evidence, { recursive: true, force: true, maxRetries: 3 });
  }
});

async function openPage(t, size = viewport, theme = 'light') {
  const context = await browser.createBrowserContext();
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.setDefaultTimeout(15_000);
  await page.setViewport(size);
  await page.evaluateOnNewDocument(theme => {
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('shotcraft_theme_mode', theme);
    localStorage.setItem('devsnapkit_landing_theme', theme);
    window.open = () => null;
    const observer = new MutationObserver(() => {
      if (!document.querySelector('#studio-canvas')) return;
      window.firstStudioLanguage = document.documentElement.lang;
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  }, theme);
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => {
    if (dialog.type() === 'beforeunload') {
      void dialog.accept();
      return;
    }
    errors.push(`Unexpected ${dialog.type()} dialog: ${dialog.message()}`);
    void dialog.dismiss();
  });
  await page.setRequestInterception(true);
  page.on('request', request => {
    requests.push(request.url());
    const { hostname } = new URL(request.url());
    // Local fixtures exercise the shipped fallback without depending on Google's font CDN.
    if (hostname === 'fonts.googleapis.com' || hostname === 'fonts.gstatic.com') {
      void request.respond({ status: 200, contentType: 'text/css', body: '' });
    } else {
      void request.continue();
    }
  });
  return { page, errors, requests };
}

const waitText = (page, selector, text) => page.waitForFunction((selector, text) =>
  document.querySelector(selector)?.textContent.includes(text), {}, selector, text);
const canvasSize = page => page.$eval('#studio-canvas', node => ({ width: node.offsetWidth, height: node.offsetHeight }));
const dataSession = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('dsk_attribution_v1')).sid);
const pathname = page => new URL(page.url()).pathname;
const query = page => new URL(page.url()).search;
async function waitForEvents(session, expected) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const events = received.filter(event => event.sessionId === session).sort((a, b) => a.metadata.event_sequence - b.metadata.event_sequence);
    let cursor = -1;
    const chain = [];
    for (const name of expected) {
      cursor = events.findIndex((event, index) => index > cursor && event.event === name);
      if (cursor === -1) break;
      chain.push(events[cursor]);
    }
    if (chain.length === expected.length) return chain;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.fail('Missing ordered telemetry events: ' + expected.join(', '));
}

async function switchStudioLanguage(page, locale) {
  await page.click('[data-studio-lang-trigger]');
  await page.click('[data-studio-lang-option="' + locale + '"]');
  await page.waitForFunction(locale => document.documentElement.lang === locale, {}, locale);
}

async function switchLandingLanguage(page, locale) {
  await page.click('.lang-menu summary');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.click('.lang-menu a[hreflang="' + locale + '"]'),
  ]);
}

test('Spanish landing links work by keyboard and English Studio requests no translated chunk', { timeout: 45_000 }, async t => {
  const { page, errors, requests } = await openPage(t);
  await page.goto(origin + '/es/', { waitUntil: 'domcontentloaded' });
  await page.focus('.lang-menu summary');
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval('.lang-menu', el => el.open), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.lang-menu', el => el.open), false);
  await switchLandingLanguage(page, 'en');
  assert.equal(pathname(page), '/');
  await switchLandingLanguage(page, 'es');
  assert.equal(pathname(page), '/es/');
  await page.evaluate(() => localStorage.setItem('devsnapkit_locale', 'es'));
  await switchLandingLanguage(page, 'en');
  await Promise.all([page.waitForNavigation(), page.click('#landing .hero-alt-link')]);
  await page.waitForSelector('#studio-canvas', { visible: true });
  assert.equal(await page.evaluate(() => window.firstStudioLanguage), 'en');
  assert.ok(!requests.some(url => /\/assets\/(?:es|fr|de)-[^/]+\.js$/.test(url)));
  await page.goto(origin + '/og-image-generator/', { waitUntil: 'domcontentloaded' });
  await Promise.all([page.waitForNavigation(), page.click('.hero-actions a.button')]);
  await page.waitForSelector('#studio-canvas', { visible: true });
  assert.equal(await page.evaluate(() => window.firstStudioLanguage), 'en');
  assert.ok(!requests.some(url => /\/assets\/(?:es|fr|de)-[^/]+\.js$/.test(url)));
  assert.deepEqual(errors, []);
});

test('Spanish OG upload, text edit, live language changes, history and a 2400×1260 PNG', { timeout: 75_000 }, async t => {
  const { page, errors } = await openPage(t);
  await page.goto(origin + '/es/og-image-generator/', { waitUntil: 'domcontentloaded' });
  const session = await dataSession(page);
  const upload = await page.waitForSelector('[data-seo-upload]');
  await Promise.all([page.waitForNavigation(), upload.uploadFile(fixture)]);
  await page.waitForSelector('#studio-canvas');
  await waitText(page, '#studio-canvas', 'Tu titular aquí');
  await waitText(page, '#studio-canvas', 'Tu subtítulo aquí');
  assert.equal(await page.evaluate(() => window.firstStudioLanguage), 'es');
  assert.equal(query(page), '?editor=1&aspect=og&scene=og&from=og-image-generator&lang=es');
  assert.deepEqual(await canvasSize(page), { width: 1200, height: 630 });
  await waitForEvents(session, ['seo_landing_view', 'seo_editor_open', 'upload_image']);

  await page.$eval('[data-text-hit]', button => button.click());
  await page.waitForSelector('textarea[data-text-content]');
  await page.keyboard.type('Mi próximo lanzamiento');
  await clickButton(page, 'Lienzo');
  await waitText(page, '#studio-canvas', 'Mi próximo lanzamiento');
  const beforeSwitch = await page.$eval('#studio-canvas', node => {
    window.i18nCanvas = node;
    const image = node.querySelector('[data-composition-object="main"] img');
    return { source: image?.src, loaded: image?.naturalWidth > 0 };
  });
  assert.ok(beforeSwitch.loaded);
  await switchStudioLanguage(page, 'en');
  assert.ok(!new URL(page.url()).searchParams.has('lang'));
  assert.equal(await page.$eval('#studio-canvas', node => node === window.i18nCanvas), true);
  await waitText(page, '#studio-canvas', 'Mi próximo lanzamiento');
  await clickButton(page, 'Undo');
  await waitText(page, '#studio-canvas', 'Tu titular aquí');
  await clickButton(page, 'Redo');
  await waitText(page, '#studio-canvas', 'Mi próximo lanzamiento');
  await switchStudioLanguage(page, 'es');
  assert.equal(await page.$eval('#studio-canvas [data-composition-object="main"] img', node => node.src), beforeSwitch.source);
  await clickButton(page, 'Descargar');
  const png = await downloadPng(page, evidence, 'spanish-og.png', () => clickButton(page, 'Descargar 2x (2400×1260)'));
  const bytes = await fs.readFile(png.path);
  assert.deepEqual({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }, { width: 2400, height: 1260 });
  const chain = await waitForEvents(session, ['seo_landing_view', 'seo_editor_open', 'upload_image', 'export_image']);
  assert.ok(chain.every(event => event.metadata.seo_entry === '/es/og-image-generator/' && event.metadata.locale === 'es'));
  assert.deepEqual(errors, []);
});

test('Spanish URL form validates and captures, keeps entry attribution across translated pages, and exports PNG', { timeout: 75_000 }, async t => {
  const { page, errors } = await openPage(t);
  await page.goto(origin + '/es/url-to-launch-image/', { waitUntil: 'domcontentloaded' });
  const session = await dataSession(page);
  await switchLandingLanguage(page, 'en');
  await switchLandingLanguage(page, 'es');
  const input = '#landing-url-kit-input';
  const submit = '#landing-url-kit-form button[type="submit"]';
  await page.click(submit);
  await waitText(page, '[data-landing-url-kit-error]', 'Introduce la URL pública');
  await page.type(input, 'http://localhost');
  await page.click(submit);
  await waitText(page, '[data-landing-url-kit-error]', 'No se admiten localhost');
  await page.$eval(input, el => { el.value = ''; });
  await page.type(input, 'https://product.example');
  const navigation = page.waitForNavigation();
  await page.click(submit);
  await navigation;
  await page.waitForSelector('[data-url-kit-preview]', { visible: true });
  assert.equal(query(page), '?editor=1&lang=es');
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(await page.evaluate(() => window.firstStudioLanguage), 'es');
  assert.equal(await page.$eval('[data-url-kit-headline-input]', el => el.value), 'Plan your next release');
  await page.click('[data-url-kit-style="minimal"]');
  await waitText(page, '[data-url-kit-style="minimal"]', 'Centro');
  await clickButton(page, 'Aplicar al lienzo');
  await waitText(page, '#studio-canvas', 'Plan your next release');
  await clickButton(page, 'Descargar');
  const downloadLabel = await page.evaluate(() => [...document.querySelectorAll('button')]
    .find(button => button.getClientRects().length && /^Descargar 2x \(\d+×\d+\)$/.test(button.textContent.trim()))?.textContent.trim());
  assert.ok(downloadLabel);
  const png = await downloadPng(page, evidence, 'spanish-url.png', () => clickButton(page, downloadLabel));
  const bytes = await fs.readFile(png.path);
  const [, width, height] = downloadLabel.match(/\((\d+)×(\d+)\)/);
  assert.equal(bytes.readUInt32BE(16), Number(width));
  assert.equal(bytes.readUInt32BE(20), Number(height));
  const chain = await waitForEvents(session, ['seo_landing_view', 'seo_editor_open', 'url_kit_applied', 'url_kit_exported']);
  assert.equal(chain[1].metadata.method, 'landing_url_form');
  assert.ok(chain.every(event => event.metadata.seo_entry === '/es/url-to-launch-image/' && event.metadata.locale === 'es'));
  const alternate = received.find(event => event.sessionId === session && event.path === '/url-to-launch-image/');
  assert.equal(alternate.metadata.seo_entry, '/es/url-to-launch-image/');
  assert.equal(alternate.metadata.locale, 'en');
  assert.deepEqual(errors, []);
});

test('a blocked website shows a Spanish error with a working local screenshot fallback', { timeout: 45_000 }, async t => {
  const { page, errors } = await openPage(t);
  await page.goto(origin + '/es/url-to-launch-image/', { waitUntil: 'domcontentloaded' });
  await page.type('#landing-url-kit-input', 'https://blocked.example');
  await Promise.all([page.waitForNavigation(), page.click('#landing-url-kit-form button[type="submit"]')]);
  await waitText(page, '[data-url-kit-error-view] [data-url-kit-error]', 'requiere iniciar sesión');
  const chooser = page.waitForFileChooser();
  await page.click('[data-url-kit-upload-fallback]');
  await (await chooser).accept([fixture]);
  await page.waitForFunction(() => [...document.querySelectorAll('#studio-canvas img')].some(img => img.naturalWidth > 0));
  assert.equal(await page.$('[data-url-kit-error-view]'), null);
  assert.deepEqual(errors, []);
});

test('French gallery uploads two images, preserves them through language and history changes, and exports PNG', { timeout: 75_000 }, async t => {
  const { page, errors } = await openPage(t);
  const entry = '/fr/product-hunt-image-maker/';
  await page.goto(origin + entry, { waitUntil: 'domcontentloaded' });
  const session = await dataSession(page);
  const upload = await page.waitForSelector('[data-seo-upload][multiple]');
  await Promise.all([page.waitForNavigation(), upload.uploadFile(fixture, secondFixture)]);
  assert.equal(query(page), '?editor=1&mode=duo&scene=producthunt&slots=2&from=product-hunt-image-maker&lang=fr');
  await waitText(page, '#studio-canvas', 'Votre titre ici');
  await waitText(page, '#studio-canvas', 'Votre sous-titre ici');
  assert.deepEqual(await canvasSize(page), { width: 1270, height: 760 });
  const slots = '#studio-canvas [data-composition-object="main"] img, #studio-canvas [data-composition-object="secondary"] img';
  await page.waitForFunction(selector => {
    const images = [...document.querySelectorAll(selector)];
    return images.length === 2 && images.every(image => image.naturalWidth > 0 && image.src.startsWith('data:image/'));
  }, {}, slots);
  const sources = await page.$$eval(slots, images => images.map(image => image.src));
  assert.notEqual(sources[0], sources[1]);
  await page.$eval('[data-text-hit]', button => button.click());
  await page.waitForSelector('textarea[data-text-content]');
  await page.keyboard.type('Nouveau lancement');
  await clickButton(page, messages.fr.canvas);
  await waitText(page, '#studio-canvas', 'Nouveau lancement');
  await switchStudioLanguage(page, 'en');
  await clickButton(page, 'Undo');
  await waitText(page, '#studio-canvas', 'Votre titre ici');
  await clickButton(page, 'Redo');
  await waitText(page, '#studio-canvas', 'Nouveau lancement');
  await switchStudioLanguage(page, 'fr');
  assert.deepEqual(await page.$$eval(slots, images => images.map(image => image.src)), sources);
  await clickButton(page, messages.fr.download);
  const label = messages.fr.downloadAtSize.replace('{resolution}', '2x').replace('{width}', '2540').replace('{height}', '1520');
  const png = await downloadPng(page, evidence, 'french-gallery.png', () => clickButton(page, label));
  const bytes = await fs.readFile(png.path);
  assert.equal(bytes.readUInt32BE(16), 2540);
  assert.equal(bytes.readUInt32BE(20), 1520);
  const chain = await waitForEvents(session, ['seo_landing_view', 'seo_editor_open', 'upload_image', 'export_image']);
  assert.ok(chain.every(event => event.metadata.seo_entry === entry && event.metadata.locale === 'fr'));
  assert.deepEqual(errors, []);
});

test('German URL form, capture and fallback keep the editor in German and export a PNG', { timeout: 90_000 }, async t => {
  const { page, errors } = await openPage(t);
  const entry = '/de/url-to-launch-image/';
  const submit = '#landing-url-kit-form button[type="submit"]';
  await page.goto(origin + entry, { waitUntil: 'domcontentloaded' });
  const session = await dataSession(page);
  await page.click(submit);
  await waitText(page, '[data-landing-url-kit-error]', 'Gib die öffentliche URL');
  await page.type('#landing-url-kit-input', 'https://product.example');
  await Promise.all([page.waitForNavigation(), page.click(submit)]);
  await page.waitForSelector('[data-url-kit-preview]', { visible: true });
  assert.equal(query(page), '?editor=1&lang=de');
  await clickButton(page, messages.de.applyToCanvas);
  await waitText(page, '#studio-canvas', 'Plan your next release');
  await clickButton(page, messages.de.download);
  const downloadLabel = await page.$$eval('button', buttons => buttons.find(button =>
    button.getClientRects().length && /2x.*\(\d+×\d+\)/.test(button.textContent))?.textContent.trim());
  assert.ok(downloadLabel);
  const png = await downloadPng(page, evidence, 'german-url.png', () => clickButton(page, downloadLabel));
  const bytes = await fs.readFile(png.path);
  const [, width, height] = downloadLabel.match(/\((\d+)×(\d+)\)/);
  assert.equal(bytes.readUInt32BE(16), Number(width));
  assert.equal(bytes.readUInt32BE(20), Number(height));
  const chain = await waitForEvents(session, ['seo_landing_view', 'seo_editor_open', 'url_kit_applied', 'url_kit_exported']);
  assert.ok(chain.every(event => event.metadata.seo_entry === entry && event.metadata.locale === 'de'));
  await page.goto(origin + entry, { waitUntil: 'domcontentloaded' });
  await page.type('#landing-url-kit-input', 'https://blocked.example');
  await Promise.all([page.waitForNavigation(), page.click(submit)]);
  await waitText(page, '[data-url-kit-error-view] [data-url-kit-error]', messages.de.urlError_login_or_challenge_wall);
  const chooser = page.waitForFileChooser();
  await page.click('[data-url-kit-upload-fallback]');
  await (await chooser).accept([fixture]);
  await page.waitForFunction(() => [...document.querySelectorAll('#studio-canvas img')].some(img => img.naturalWidth > 0));
  assert.equal(await page.$('[data-url-kit-error-view]'), null);
  assert.deepEqual(errors, []);
});

for (const locale of ['es', 'de']) test(`${locale} new localized tools and text walkthrough open the requested Studio routes`, { timeout: 75_000 }, async t => {
  const { page, errors } = await openPage(t);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const tools = locale === 'es' ? ['screenshot-beautifier', 'product-hunt-image-maker', 'add-text-to-image'] : ['add-text-to-image'];
  const suffix = {
    'screenshot-beautifier': 'from=screenshot-beautifier',
    'product-hunt-image-maker': 'mode=duo&scene=producthunt&slots=2&from=product-hunt-image-maker',
    'add-text-to-image': 'tool=text&from=add-text-to-image',
  };
  for (const tool of tools) {
    const response = await page.goto(origin + `/${locale}/${tool}/`, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    assert.equal(await page.$eval('html', element => element.lang), locale);
    if (tool === 'add-text-to-image') {
      const captions = await page.$eval('video track', track => ({ src: track.getAttribute('src'), language: track.srclang }));
      assert.deepEqual(captions, { src: `/seo/video/add-text-flow.${locale}.vtt`, language: locale });
      await page.waitForFunction(() => document.querySelector('video[data-demo-player]').readyState >= 1);
      assert.ok(await page.$eval('[data-demo-player]', video => video.paused));
      await page.click('[data-demo-play]');
      await page.waitForFunction(() => {
        const video = document.querySelector('[data-demo-player]');
        return !video.paused && video.currentTime > 0;
      });
      assert.equal(await page.$eval('[data-demo-play]', button => button.getAttribute('aria-label')),
        locale === 'es' ? 'Pausar el tutorial' : 'Anleitung pausieren');
      await page.click('[data-demo-play]');
      await page.waitForFunction(() => document.querySelector('[data-demo-player]').paused);
      const label = await page.$eval('[data-demo-expand]', button => button.getAttribute('aria-label'));
      assert.equal(label, locale === 'es' ? 'Ampliar el tutorial' : 'Anleitung vergrößern');
      await page.click('[data-demo-expand]');
      await page.waitForSelector('dialog[open] video', { visible: true });
      await page.click('[data-demo-close]');
      await page.waitForSelector('dialog[open]', { hidden: true });
      assert.ok(await page.$eval('[data-demo-status]', status => status.hidden));
      assert.equal(await page.$$eval('.guide-steps > li', items => items.length), 4);
    }
    await Promise.all([page.waitForNavigation(), page.click('.hero-actions a.button')]);
    await page.waitForSelector('#studio-canvas');
    assert.equal(query(page), `?editor=1&${suffix[tool]}&lang=${locale}`);
    assert.equal(await page.evaluate(() => window.firstStudioLanguage), locale);
  }
  assert.deepEqual(errors, []);
});

for (const locale of localized) test(`${locale} payment, order claim and reload retain language through URL cleanup`, { timeout: 60_000 }, async t => {
  const copy = messages[locale];
  const { page, errors } = await openPage(t);
  await page.goto(origin + '/?editor=1&lang=' + locale);
  await page.waitForSelector('#studio-canvas');
  await page.click('.pro-upgrade-button');
  await waitText(page, '[data-pro-modal]', copy.checkoutWithCreem.split('(')[0].trim());
  const checkout = page.waitForResponse(response => new URL(response.url()).pathname === '/api/creem-create-checkout');
  await page.click('[data-creem-checkout]');
  await checkout;
  assert.deepEqual(checkoutRequests.at(-1), { currency: 'USD', locale });
  assert.equal(await page.evaluate(() => localStorage.getItem('devsnapkit_locale')), locale);

  await page.goto(origin + '/?editor=1&creem_return=1&checkout_id=' + checkoutId + '&lang=' + locale);
  await waitText(page, `[aria-label=${JSON.stringify(copy.paymentVerified)}]`, copy.paymentVerified2);
  assert.equal(query(page), '?editor=1&lang=' + locale);
  await page.reload();
  await page.waitForSelector('#studio-canvas');
  assert.equal(await page.evaluate(() => window.firstStudioLanguage), locale);
  assert.equal(query(page), '?editor=1&lang=' + locale);

  await page.goto(origin + '/?editor=1&claim=true&tx=' + transactionId + '&lang=' + locale);
  await waitText(page, '[data-claim-modal]', copy.verifyPurchaseRetrieveKey);
  assert.equal(await page.$eval('[data-claim-modal] input', input => input.value), transactionId);
  assert.equal(query(page), '?editor=1&lang=' + locale);
  await clickButton(page, copy.verifyPurchaseRetrieveKey);
  await waitText(page, `[aria-label=${JSON.stringify(copy.paymentVerified)}]`, copy.paymentVerified2);
  await page.reload();
  await page.waitForSelector('#studio-canvas');
  assert.equal(await page.evaluate(() => window.firstStudioLanguage), locale);
  assert.equal(query(page), '?editor=1&lang=' + locale);
  assert.deepEqual(errors, []);
});

for (const locale of localized) test(`${locale} Studio and six landings fit in both themes`, { timeout: 150_000 }, async t => {
  const expectedTabs = {
    es: ['Marco', 'Lienzo', 'Elementos', 'Marca', 'Exportar'],
    fr: ['Cadre', 'Fond', 'Éléments', 'Marque', 'Export'],
    de: ['Rahmen', 'Leinwand', 'Elemente', 'Marke', 'Export'],
  }[locale];
  for (const [width, height] of [[360, 800], [390, 844], [1440, 1100]]) {
    for (const theme of ['light', 'dark']) {
      const size = width < 1024 ? { width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { ...viewport, width, height };
      const { page, errors } = await openPage(t, size, theme);
      const label = width + '×' + height + ' ' + theme;
      const horizontalFit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
      for (const { id, paths } of registry.pairedPages) {
        const route = paths[locale];
        await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
        assert.equal(await page.$eval('html', html => html.dataset.theme), theme);
        assert.ok(await horizontalFit(), label + ' ' + route);
        if (id === 'home' || id === 'url-to-launch-image') {
          assert.equal(await page.$eval('#landing-default-cta', el => getComputedStyle(el).display), 'none', label + ' ' + route);
        }
        await page.click('.lang-menu summary');
        assert.ok(await horizontalFit(), label + ' open menu ' + route);
        assert.equal(await page.$$eval('.lang-menu li', rows => rows.length), 4);
        assert.ok(await page.$eval('.lang-menu-list', list => list.getBoundingClientRect().right <= innerWidth + 1));
      }
      await page.goto(origin + '/?editor=1&lang=' + locale, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#studio-canvas', { visible: true });
      assert.ok(await page.$('.theme-' + theme));
      assert.ok(await horizontalFit(), label + ' Studio');
      if (width < 1024) {
        const measurements = await page.evaluate(() => {
          const workspace = document.querySelector('.studio-workspace');
          const canvas = document.querySelector('.studio-canvas-viewport');
          const dock = document.querySelector('[data-canvas-dock]');
          return {
            vertical: document.documentElement.scrollHeight <= innerHeight + 1,
            share: canvas.getBoundingClientRect().height / workspace.getBoundingClientRect().height,
            dockFit: dock.scrollWidth <= dock.clientWidth + 1 && dock.getBoundingClientRect().height <= 48,
            tabs: [...document.querySelectorAll('[data-inspector-tabs] > button')].map(button => button.textContent.trim()),
            singleRow: [...document.querySelectorAll('[data-inspector-tabs] > button')].every(button => {
              const label = document.createRange();
              label.selectNodeContents(button.querySelector('span'));
              return label.getClientRects().length === 1 && button.scrollWidth <= button.clientWidth + 1;
            }),
          };
        });
        assert.ok(measurements.vertical && measurements.dockFit, label + ' ' + JSON.stringify(measurements));
        assert.ok(measurements.share >= .55, label + ' canvas share ' + measurements.share);
        assert.deepEqual(measurements.tabs, expectedTabs);
        assert.ok(measurements.singleRow, label + ' tab labels fit');
        assert.equal(await page.$('[data-studio-lang-trigger]'), null);
        await page.click('[data-mobile-more-trigger]');
        const buttons = '[data-mobile-more-menu] [data-mobile-lang-option]';
        await page.waitForSelector(buttons, { visible: true });
        const cells = await page.$$eval(buttons, nodes => nodes.map(button => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return { x, y, width, height };
        }));
        assert.equal(cells.length, 4);
        assert.ok(cells.every(cell => cell.height >= 44 && cell.width === cells[0].width));
        assert.equal(cells[0].x, cells[2].x);
        assert.equal(cells[1].x, cells[3].x);
        assert.equal(cells[0].y, cells[1].y);
        assert.equal(cells[2].y, cells[3].y);
        assert.ok(cells[0].x < cells[1].x && cells[0].y < cells[2].y);
        await page.click('[data-mobile-more-menu] [data-mobile-lang-option="en"]');
        await page.waitForFunction(() => document.documentElement.lang === 'en');
        assert.equal(await page.$('[data-mobile-more-menu]'), null);
      } else {
        await page.waitForSelector('[data-from-url-trigger]', { visible: true });
        for (const [w, h] of [[1280, 800], [1400, 900], [width, height]]) {
          await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
          const bar = await page.evaluate(() => {
            const box = sel => {
              const r = document.querySelector(sel)?.getBoundingClientRect();
              return r ? { left: r.left, right: r.right, top: r.top } : null;
            };
            const stage = box('[data-stage-top-bar]');
            const picker = box('[data-platform-size-picker]');
            const toolbar = box('[data-canvas-toolbar]');
            const ai = box('[data-from-url-trigger]');
            return stage && picker && toolbar && ai ? { stage, picker, toolbar, ai } : null;
          });
          assert.ok(bar, `${label} ${w}x${h} top stage bar elements exist`);
          assert.ok(bar.picker.right + 4 <= bar.toolbar.left, `${label} ${w}x${h} picker overlaps toolbar`);
          assert.ok(bar.toolbar.right + 4 <= bar.ai.left, `${label} ${w}x${h} toolbar overlaps AI CTA`);
          assert.ok(bar.ai.right <= bar.stage.right + 1, `${label} ${w}x${h} AI CTA overflows stage bar`);
          assert.ok(Math.abs(bar.picker.top - bar.ai.top) <= 8, `${label} ${w}x${h} top bar wrapped unexpectedly`);
        }
        const anglesText = await page.$eval('[data-3d-angles]', el => el.textContent);
        for (const key of ['angleFlatName', 'angleTiltLeftName', 'angleTiltRightName', 'angleDramaticName', 'angleFloatName', 'angleHorizonName']) {
          assert.ok(anglesText.includes(messages[locale][key]), `${label} ${locale} ${key}`);
        }
        assert.ok(!anglesText.includes('Front Flat'), label + ' English angle leak');
        if (theme === 'light') {
          const colors = await page.evaluate(() => {
            const parseRgb = value => (value.match(/\d+/g) || []).slice(0, 3).map(Number);
            const modeBg = parseRgb(getComputedStyle(document.querySelector('[data-canvas-dock] .dock-mode-switch')).backgroundColor);
            const replaceEl = document.querySelector('[data-canvas-dock] .dock-replace-btn');
            const shuffleEl = document.querySelector('[data-canvas-dock] .dock-shuffle-btn');
            return {
              modeBg,
              replaceBg: getComputedStyle(replaceEl).backgroundColor,
              replaceText: getComputedStyle(replaceEl.querySelector('span')).color,
              shuffleBg: getComputedStyle(shuffleEl).backgroundColor,
              shuffleText: getComputedStyle(shuffleEl.querySelector('span')).color,
            };
          });
          assert.ok(colors.modeBg.every(c => c >= 240), label + ' light mode switch bg: ' + JSON.stringify(colors.modeBg));
          assert.equal(colors.replaceBg, 'rgb(255, 255, 255)');
          assert.equal(colors.replaceText, 'rgb(15, 23, 42)');
          assert.equal(colors.shuffleBg, 'rgb(255, 255, 255)');
          assert.equal(colors.shuffleText, 'rgb(15, 23, 42)');
        }
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
});
