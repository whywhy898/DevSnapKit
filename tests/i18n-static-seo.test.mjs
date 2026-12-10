import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const registry = JSON.parse(read('shared/i18n/locales.json'));
const translated = Object.keys(registry.locales).filter(locale => locale !== registry.defaultLocale);
const absolute = path => new URL(path, registry.siteUrl).href;
const pageFile = path => path === '/' ? 'index.html' : 'public' + path + 'index.html';
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => entities[name]);
const gitStatus = () => execFileSync('git', ['status', '--porcelain'], { cwd: fileURLToPath(root), encoding: 'utf8' });

test('the generator agrees byte-for-byte and a normal build leaves the source status unchanged', { timeout: 180_000 }, () => {
  const cwd = fileURLToPath(root);
  const before = gitStatus();
  execFileSync(process.execPath, ['scripts/build-i18n-pages.mjs', '--check'], { cwd });
  const npm = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'npm';
  const args = process.platform === 'win32' ? ['/d', '/c', 'npm run build'] : ['run', 'build'];
  execFileSync(npm, args, { cwd, timeout: 150_000 });
  assert.equal(gitStatus(), before);
  for (const page of registry.pairedPages) {
    for (const locale of translated) {
      const html = read(pageFile(page.paths[locale]).replace(/^public/, 'dist'));
      const assets = ['landing.css', 'landing.js', 'attribution.js', 'pending-image.js'];
      if (page.id === 'add-text-to-image') assets.push('text-guide.css', 'text-demo.js');
      for (const asset of assets) {
        assert.match(html, new RegExp('/seo/' + asset.replace('.', '\\.') + '\\?v=[a-f0-9]{10}'));
      }
    }
  }
});

test('exactly the translated page pairs expose reciprocal alternates and matching sitemap entries', () => {
  const sitemap = read('public/sitemap.xml');
  assert.match(sitemap, /xmlns:xhtml="http:\/\/www.w3.org\/1999\/xhtml"/);
  const rows = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, xml]) => [xml.match(/<loc>([^<]+)<\/loc>/)[1], xml]);
  assert.equal(rows.length, 42);
  assert.equal((sitemap.match(/<xhtml:link\b/g) ?? []).length, 120);
  assert.equal(registry.additionalSitemapPages.length, 18);
  assert.equal(new Set(rows.map(([url]) => url)).size, rows.length);
  const pairedUrls = new Set(registry.pairedPages.flatMap(page => Object.values(page.paths).map(absolute)));
  for (const page of registry.pairedPages) {
    const expected = [...Object.entries(page.paths), ['x-default', page.paths[registry.defaultLocale]]]
      .map(([lang, path]) => [lang, absolute(path)]);
    for (const [locale, path] of Object.entries(page.paths)) {
      const html = read(pageFile(path));
      assert.doesNotMatch(html, /\r/, path);
      assert.ok(html.includes('<html lang="' + locale + '">'), path);
      assert.ok(html.includes('rel="canonical" href="' + absolute(path) + '"'), path);
      assert.ok(html.includes('property="og:url" content="' + absolute(path) + '"'), path);
      assert.ok(html.includes('property="og:locale" content="' + registry.locales[locale].ogLocale + '"'), path);
      assert.deepEqual([...html.matchAll(/rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(match => match.slice(1)), expected);
      const xml = rows.find(([url]) => url === absolute(path))[1];
      assert.deepEqual([...xml.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)].map(match => match.slice(1)), expected);
      const menu = html.match(/<details class="lang-menu">([\s\S]*?)<\/details>/)[1];
      assert.doesNotMatch(menu, /<p\b|button-small|href="\/\?editor/);
      assert.equal((menu.match(/aria-current="page"/g) || []).length, 1);
      for (const [lang, target] of Object.entries(page.paths)) {
        assert.ok(menu.includes('href="' + target + '" hreflang="' + lang + '" lang="' + lang + '"'));
      }
    }
  }
  for (const [url, xml] of rows) {
    if (pairedUrls.has(url)) continue;
    const html = read(pageFile(new URL(url).pathname));
    assert.doesNotMatch(html, /rel="alternate" hreflang=/, url);
    assert.doesNotMatch(xml, /<xhtml:link\b/, url);
  }
  for (const locale of translated) {
    assert.equal(readdirSync(new URL(`public/${locale}`, root), { recursive: true }).filter(name => /\.html$/.test(name)).length, 6);
  }
});

test('localized tool pages wire their entry options, case studies and text walkthroughs', () => {
  const timing = locale => read(`public/seo/video/add-text-flow.${locale}.vtt`).match(/^\d\d:.* --> .*$/gm);
  const englishTiming = timing('en');
  assert.equal(englishTiming.length, 11);
  for (const locale of translated) {
    const tool = name => read(pageFile(`/${locale}/${name}/`));
    const beautifier = tool('screenshot-beautifier');
    const gallery = tool('product-hunt-image-maker');
    const text = tool('add-text-to-image');
    const target = html => decode(html.match(/data-studio-cta="([^"]+)"/)[1]);
    assert.equal(target(beautifier), `/?editor=1&from=screenshot-beautifier&lang=${locale}`);
    assert.equal(target(gallery), `/?editor=1&mode=duo&scene=producthunt&slots=2&from=product-hunt-image-maker&lang=${locale}`);
    assert.equal(target(text), `/?editor=1&tool=text&from=add-text-to-image&lang=${locale}`);
    for (const name of ['github', 'mdn', 'astro']) assert.ok(beautifier.includes(`/seo/examples/${name}-styled.webp`));
    assert.ok(beautifier.includes(`href="/${locale}/url-to-launch-image/"`));
    assert.match(gallery, /data-seo-upload[^>]+\bmultiple\b/);
    assert.match(gallery, /class="compare-before compare-source-pair"><img[^>]+ph-original\.png[^>]*><img[^>]+ph-secondary-original\.png/);
    assert.match(gallery, /1270×760/);
    assert.match(gallery, /\$9\.9 USD/);
    for (const html of [gallery, text]) assert.equal((html.match(/<article data-scenario>/g) ?? []).length, 3);
    assert.match(text, /class="hero-demo"/);
    assert.match(text, /class="demo-dialog"/);
    assert.ok(text.includes(`src="/seo/video/add-text-flow.${locale}.vtt" srclang="${locale}"`));
    assert.deepEqual(timing(locale), englishTiming);
    const steps = text.match(/<ol class="guide-steps">([\s\S]+?)<\/ol>/)[1];
    assert.equal((steps.match(/<li>/g) ?? []).length, 4);
    assert.match(steps, /<kbd>Win<\/kbd>.*<kbd>Shift<\/kbd>.*<kbd>S<\/kbd>/);
    assert.doesNotMatch(text, /aria-label="(?:Play walkthrough|Expand walkthrough|Close expanded walkthrough)"/);
    for (const html of [read(pageFile(`/${locale}/`)), tool('url-to-launch-image')]) {
      assert.equal(decode(html.match(/data-studio-target="([^"]+)"/)[1]), `/?editor=1&lang=${locale}`);
    }
  }
});

test('the Spanish pages publish usable Spanish entry content and matching structured data', () => {
  const home = read('public/es/index.html');
  const tool = read('public/es/og-image-generator/index.html');
  const launch = read('public/es/url-to-launch-image/index.html');
  const schema = html => JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(schema(home)['@type'], 'WebApplication');
  assert.equal(schema(home).name, 'DevSnapKit Studio');
  assert.equal(schema(home).inLanguage, 'es');
  assert.equal(schema(home).url, absolute('/es/'));
  assert.ok(schema(home).offers.some(offer => offer.price === '9.90' && offer.priceCurrency === 'USD'));
  assert.equal(schema(launch)['@type'], 'FAQPage');
  const visibleFaq = launch.match(/<div class="faq-list">([\s\S]*?)<\/div>/)[1];
  const visible = [...visibleFaq.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/g)].map(match => match.slice(1).map(decode));
  assert.deepEqual(schema(launch).mainEntity.map(item => [item.name, item.acceptedAnswer.text]), visible);
  for (const html of [home, launch]) {
    assert.equal(decode(html.match(/data-studio-target="([^"]+)"/)[1]), '/?editor=1&lang=es');
    assert.match(html, /id="landing-default-cta"/);
    assert.match(html, /Crear desde URL con IA/);
    assert.match(html, /placeholder="Pega una URL/);
  }
  assert.doesNotMatch(tool, /id="landing-default-cta"/);
  assert.match(home, /class="localized-landing localized-home"/);
  assert.match(home, /<link rel="preload" href="\/welcome\/url-to-kit-hero-poster\.webp" as="image" fetchpriority="high">/);
  assert.equal(decode(tool.match(/data-studio-cta="([^"]+)"/)[1]), '/?editor=1&aspect=og&scene=og&from=og-image-generator&lang=es');
  for (const html of [home, tool, launch]) {
    assert.match(html, /<link rel="preload" href="\/seo\/manrope-latin\.woff2" as="font" type="font\/woff2" crossorigin>/);
    assert.match(html, /<meta property="og:image:width" content="\d+">/);
    assert.match(html, /<meta property="og:image:height" content="\d+">/);
    assert.doesNotMatch(html, />\s*(?:Open the Studio|Upload your screenshot|AI Launch from URL|Main navigation)\s*</);
    assert.match(html, /href="\/terms\/" hreflang="en"[^>]*>[^<]+en inglés/);
    assert.match(html, /href="\/privacy\/" hreflang="en"[^>]*>[^<]+en inglés/);
  }
});
