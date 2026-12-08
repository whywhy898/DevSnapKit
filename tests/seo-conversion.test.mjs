import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const root = new URL('../', import.meta.url);
const publicRoot = new URL('public/', root);
const read = path => readFileSync(new URL(path, publicRoot), 'utf8');
const load = createTypeScriptLoader(fileURLToPath(new URL('src/', root)));
const loadRepo = createTypeScriptLoader(fileURLToPath(root));
const visible = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const pages = {
  'screenshot-beautifier': {
    title: 'Screenshot Beautifier — Add Frames, Shadows & Backgrounds | DevSnapKit',
    description: 'Import your screenshot, then add backgrounds, padding, rounded corners, shadows and device frames. Export a polished PNG or WebP in your browser—free to start.',
    h1: 'Beautify your screenshot with frames and shadows',
    cta: 'Upload a screenshot to beautify',
  },
  'og-image-generator': {
    title: 'Free OG Image Generator — Open Graph 1200×630 from Screenshots | DevSnapKit',
    description: 'Free OG / Open Graph image generator. Upload a screenshot, add a headline and background, export 1200×630 for link previews — in your browser, nothing uploaded to a server.',
    h1: 'Free OG image generator Open Graph 1200×630 from your screenshot',
    cta: 'Upload a screenshot for OG 1200×630',
  },
  'product-hunt-image-maker': {
    title: 'Create Product Hunt Launch Graphics from Screenshots | DevSnapKit',
    description: 'Create Product Hunt launch graphics in your browser: upload screenshots, add a headline, export 1270×760 gallery images. Free to start; Pro adds batch size export.',
    h1: 'Create Product Hunt launch graphics from your screenshots',
    cta: 'Upload screenshots for Product Hunt',
  },
  'add-text-to-image': {
    title: 'Type on a Screenshot Online — Add Text Free | DevSnapKit',
    description: 'Type on a screenshot online: upload your image, add an editable headline or caption, download PNG, WebP, or JPEG. Free to start; your file stays in the browser.',
    h1: 'Type on a screenshot add text online, free',
    cta: 'Upload a screenshot to add text',
  },
};

test('four funnel pages use the upload title, description, H1, CTA and file input', () => {
  for (const [slug, copy] of Object.entries(pages)) {
    const html = read(`${slug}/index.html`);
    assert.equal(html.match(/<title>([^<]+)<\/title>/)[1], copy.title, slug);
    assert.equal(html.match(/<meta name="description" content="([^"]+)">/)[1], copy.description, slug);
    assert.equal(html.match(/<meta property="og:title" content="([^"]+)">/)[1], copy.title, slug);
    assert.equal(html.match(/<meta property="og:description" content="([^"]+)">/)[1], copy.description, slug);
    assert.equal(html.match(/<meta name="twitter:title" content="([^"]+)">/)[1], copy.title, slug);
    assert.equal(html.match(/<meta name="twitter:description" content="([^"]+)">/)[1], copy.description, slug);
    const h1 = visible(html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/)[0]).replace(/\s+/g, ' ').trim();
    assert.equal(h1, copy.h1, slug);
    assert.ok(html.includes(`data-studio-cta-label="${copy.cta}"`), slug);
    assert.ok(html.includes('data-seo-upload'), `${slug}: file input`);
    assert.ok(html.includes('src="/seo/pending-image.js"'), slug);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, slug);
  }
  const text = read('add-text-to-image/index.html');
  assert.match(text, /Win<\/kbd>.*Shift<\/kbd>.*S<\/kbd>/);
  assert.match(text, /Upload your screenshot before adding text|before adding text/);
  assert.doesNotMatch(text, /Take the screenshot first/);
});

test('ShotGenio comparison uses the same one-time Pro price as the rest of the site', () => {
  const html = read('shotgenio-alternative/index.html');
  assert.doesNotMatch(html, /one-time \$1(?!\d)/);
  assert.match(html, /one-time \$9\.9/);
  const description = html.match(/<meta name="description" content="([^"]+)">/)[1];
  assert.ok(description.length >= 110 && description.length <= 170, description.length);
});

test('www host redirects to the https apex and other hosts stay put', () => {
  const { wwwRedirectTarget } = loadRepo('functions/_middleware.ts');
  assert.equal(wwwRedirectTarget('https://www.devsnapkit.com/og-image-generator/?utm_source=google'), 'https://devsnapkit.com/og-image-generator/?utm_source=google');
  assert.equal(wwwRedirectTarget('http://www.devsnapkit.com/screenshot-beautifier/'), 'https://devsnapkit.com/screenshot-beautifier/');
  assert.equal(wwwRedirectTarget('https://WWW.devsnapkit.com/'), 'https://devsnapkit.com/');
  assert.equal(wwwRedirectTarget('https://devsnapkit.com/'), null);
  assert.equal(wwwRedirectTarget('https://devsnapkit.pages.dev/'), null);
  assert.match(readFileSync(new URL('public/_redirects', root), 'utf8'), /functions\/_middleware\.ts/);
});

test('OG and Product Hunt scenes use placeholder copy, and the gallery entry opens two slots at 1270×760', () => {
  const { buildCuratedSnapshot } = load('templates/collection/apply.ts');
  const { isProductHuntGalleryEntry, openProductHuntGallerySlots } = load('templates/collection/scenes.ts');
  const { placementBounds } = load('composition/document.ts');
  const { seoFunnelFromParams } = load('seoEntry.ts');
  const base = { imageSrc: 'mine.png', imageName: 'My screenshot', primaryMediaOrigin: { kind: 'user' }, secondarySrc: 'detail.png', secondaryName: 'Detail', secondaryMediaOrigin: { kind: 'user' }, textDocument: { version: 1, layers: [] }, windowTitle: 'My app', layoutMode: 'duo' };
  const clear = (a, b) => a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top;
  for (const id of ['scene-og', 'scene-producthunt']) {
    const next = buildCuratedSnapshot(base, id, 'scene');
    const copy = Array.from(next.textDocument.layers, layer => layer.content);
    assert.deepEqual(copy, ['Your headline here', 'Your subheading here'], id);
    assert.equal(next.compositionDocument.detailVisible, false, id);
  }
  const og = buildCuratedSnapshot(base, 'scene-og', 'scene');
  const ogMedia = placementBounds(og.compositionDocument.placements.main, og.customCanvasSize);
  assert.ok(ogMedia.width / ogMedia.height > 1.4, 'OG frame is landscape, not a tall square');
  assert.equal(isProductHuntGalleryEntry(new URLSearchParams('editor=1&mode=duo&scene=producthunt&aspect=twitter')), false);
  assert.equal(isProductHuntGalleryEntry(new URLSearchParams('editor=1&mode=duo&aspect=og&scene=producthunt')), true);
  assert.equal(isProductHuntGalleryEntry(new URLSearchParams('editor=1&mode=duo&scene=producthunt&slots=2')), true);
  const gallery = openProductHuntGallerySlots(buildCuratedSnapshot(base, 'scene-producthunt', 'gallery'));
  assert.equal(gallery.aspectRatioId, 'product-hunt');
  assert.equal(gallery.customCanvasSize.width, 1270);
  assert.equal(gallery.customCanvasSize.height, 760);
  assert.equal(gallery.secondarySrc, null);
  assert.equal(gallery.compositionDocument.detailVisible, true);
  assert.equal(gallery.layoutMode, 'duo');
  const frames = ['main', 'secondary'].map(slot => placementBounds(gallery.compositionDocument.placements[slot], gallery.customCanvasSize));
  assert.notEqual(frames[0].left, frames[1].left);
  for (const layer of gallery.textDocument.layers) {
    const height = layer.fontSize * (layer.lineHeight ?? 1.25) * layer.content.split('\n').length;
    const box = { left: (layer.centerX - layer.widthRatio / 2) * 1270, top: layer.centerY * 760 - height / 2, width: layer.widthRatio * 1270, height };
    assert.ok(box.left >= -0.5 && box.top >= -0.5 && box.left + box.width <= 1270.5 && box.top + box.height <= 760.5, layer.content);
    for (const frame of frames) assert.ok(clear(box, frame), `${layer.content} overlaps a screenshot`);
  }
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1&tool=text')), null);
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1&tool=text&from=add-text-to-image')), 'text');
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1&from=screenshot-beautifier')), 'beautifier');
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1&aspect=og&scene=og')), 'og');
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1&aspect=twitter&scene=og')), null);
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1'), 'https://devsnapkit.com/add-text-to-image/', 'https://devsnapkit.com'), 'text');
  assert.equal(seoFunnelFromParams(new URLSearchParams('editor=1'), 'https://example.com/add-text-to-image/', 'https://devsnapkit.com'), null);
});

test('homepage title stays a screenshot studio title', () => {
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.match(title, /Screenshot Mockup/);
  assert.doesNotMatch(title, /URL to Launch/);
  assert.ok(html.includes('src="/seo/pending-image.js"'));
});
