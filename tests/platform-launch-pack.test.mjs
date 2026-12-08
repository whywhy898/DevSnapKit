import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './helpers/browser.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadModule() {
  const cache = new Map();
  function load(relative) {
    let filename = path.resolve(root, relative);
    if (!path.extname(filename)) {
      filename = ['.ts', '.tsx'].map(ext => filename + ext).find(p => fsSync.existsSync(p)) || filename;
    }
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = { exports: {} };
    cache.set(filename, mod);
    const js = ts.transpileModule(fsSync.readFileSync(filename, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const localRequire = name =>
      name.startsWith('.') ? load(path.relative(root, path.resolve(path.dirname(filename), name))) : require(name);
    new Function('require', 'module', 'exports', js)(localRequire, mod, mod.exports);
    return mod.exports;
  }
  return load;
}

const load = loadModule();

async function serveBuild(t) {
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(root, 'dist', pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(path.resolve(root, 'dist') + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const bytes = await fs.readFile(file);
      const types = {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.html': 'text/html',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
      };
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}/?editor=1`;
}

test('canvasDimensions supports X, Product Hunt, App Store iPhone and iPad presets cleanly', () => {
  const { getCanonicalDimensions } = load('src/canvasDimensions.ts');
  assert.deepEqual(getCanonicalDimensions('x-post', 1, 0, 0), { width: 1600, height: 900 });
  assert.deepEqual(getCanonicalDimensions('product-hunt', 1, 0, 0), { width: 1270, height: 760 });
  assert.deepEqual(getCanonicalDimensions('app-store-iphone', 1, 0, 0), { width: 1320, height: 2868 });
  assert.deepEqual(getCanonicalDimensions('app-store-ipad', 1, 0, 0), { width: 2064, height: 2752 });
  // App Store presets stay exact Apple Retina submission pixels at default 2x scale
  assert.deepEqual(getCanonicalDimensions('app-store-iphone', 2, 0, 0), { width: 1320, height: 2868 });
  assert.deepEqual(getCanonicalDimensions('app-store-ipad', 2, 0, 0), { width: 2064, height: 2752 });
  assert.deepEqual(getCanonicalDimensions('x-post', 4, 0, 0), { width: 3840, height: 2160 });
  assert.deepEqual(getCanonicalDimensions('app-store-iphone', 4, 0, 0), { width: 1767, height: 3840 });
});

test('buildZipBlob writes valid PKZIP local headers, central directory, and EOCD', async () => {
  const { buildZipBlob } = load('src/export/zip.ts');
  const blob = buildZipBlob([
    { name: '01-product-hunt-1270x760.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]) },
    { name: '02-x-post-1600x900.png', data: new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]) },
  ]);
  assert.equal(blob.type, 'application/zip');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50, 'starts with PKZIP local file header');
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50, 'ends with PKZIP EOCD record');
  assert.equal(view.getUint16(bytes.length - 12, true), 2, 'reports 2 entries in EOCD');
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.includes('01-product-hunt-1270x760.png'));
  assert.ok(text.includes('02-x-post-1600x900.png'));
});

test('adaptCuratedLayoutToCanvas reflows curated templates cleanly across landscape, square, and portrait sizes', () => {
  const { buildCuratedSnapshot } = load('src/templates/collection/apply.ts');
  const { adaptCuratedLayoutToCanvas } = load('src/templates/collection/responsive.ts');
  const { getCanonicalDimensions } = load('src/canvasDimensions.ts');

  const baseSnapshot = {
    exportScale: 2,
    exportFormat: 'png',
    templateContext: null,
    primaryMediaOrigin: { kind: 'builtin' },
    secondaryMediaOrigin: { kind: 'builtin' },
    compositionDocument: null,
    textDocument: { version: 1, layers: [] },
    gradientId: 'sunset',
    selectedPreset: 'saas-dashboard',
    imageSrc: '',
    imageName: '',
    windowTheme: 'browser',
    windowTitle: 'demo.example',
    padding: 48,
    roundedCorners: 12,
    shadowLevel: 'soft',
    shadowOpacity: 35,
    activeCuratedLayout: null,
    cornerStyle: 'default',
    layoutPreset: 'flat',
    aspectRatioId: 'auto',
    customCanvasSize: { width: 1500, height: 900 },
    secondarySrc: null,
    secondaryName: '',
    layoutMode: 'single',
    duoLayout: 'side',
    bgType: 'solid',
    solidColor: '#ffffff',
    isCustomGradient: false,
    customGradColor1: '#000000',
    customGradColor2: '#ffffff',
    customGradAngle: 135,
    selectedPattern: 'dots',
    vfxNoise: false,
    vfxNoiseOpacity: 20,
    vfxGlow: false,
    vfxGlowColor: '#6366f1',
    vfxGlowOpacity: 30,
    customBrandWatermark: '',
    logoDataUrl: null,
    logoPos: 'bottom-left',
    logoScale: 1,
    logoOpacity: 1,
    qrUrl: '',
    qrPos: 'bottom-right',
    qrScale: 1,
    bgImageSrc: null,
    bgImageBlur: 0,
    bgImageOpacity: 1,
    bgImageFit: 'cover',
    hideMockup: false,
    mockupZoom: 100,
    mockupOffsetX: 0,
    mockupOffsetY: 0,
    imageZoom: 100,
    imageOffsetX: 0,
    imageOffsetY: 0,
  };

  const templateIds = ['paper-launch-duo', 'night-signal-duo', 'feature-spotlight', 'editorial-story', 'before-after'];
  const platformIds = ['x-post', 'product-hunt', '1-1', 'ig-post', 'ig-story', 'linkedin', 'youtube', 'app-store-iphone', 'app-store-ipad'];

  for (const tid of templateIds) {
    const applied = buildCuratedSnapshot(baseSnapshot, tid, `test-${tid}`);
    // Simulate a custom user edit on the headline to ensure user copy survives reflow
    const headlineId = applied.templateContext.textRoles.headline;
    applied.textDocument = {
      ...applied.textDocument,
      layers: applied.textDocument.layers.map(l =>
        l.id === headlineId ? { ...l, content: 'Ship faster.\nLaunch everywhere.', runs: undefined } : l
      ),
    };

    for (const pid of platformIds) {
      const targetSize = getCanonicalDimensions(pid, 1, 0, 0);
      const res = adaptCuratedLayoutToCanvas({
        templateContext: applied.templateContext,
        compositionDocument: applied.compositionDocument,
        textDocument: applied.textDocument,
        targetSize,
      });
      assert.equal(res.adapted, true, `${tid} should adapt for ${pid}`);
      const headline = res.textDocument.layers.find(l => l.id === headlineId);
      assert.equal(headline.content, 'Ship faster.\nLaunch everywhere.', 'user headline copy must be preserved');
      for (const layer of res.textDocument.layers) {
        assert.ok(layer.centerX > 0 && layer.centerX < 1, `${tid}/${pid}/${layer.id} centerX in bounds`);
        assert.ok(layer.centerY > 0 && layer.centerY < 1, `${tid}/${pid}/${layer.id} centerY in bounds`);
        assert.ok(layer.widthRatio > 0 && layer.widthRatio <= 0.95, `${tid}/${pid}/${layer.id} widthRatio in bounds`);
        assert.ok(layer.fontSize >= 10 && layer.fontSize <= 240, `${tid}/${pid}/${layer.id} fontSize sane`);
      }
      if (tid === 'feature-spotlight' && pid === 'app-store-iphone') {
        const redPanel = res.compositionDocument.decorations.find(d => d.id === 'motive-panel');
        assert.equal(redPanel.frame.widthRatio, 1, 'left split panel rotates into full-width top header panel in portrait');
        assert.ok(redPanel.frame.heightRatio < 0.5, 'top header panel covers upper copy region');
        assert.equal(redPanel.frame.centerY, 0.21);
      }
    }

    // P1 regression: path independence across Product Hunt -> iPhone vs Product Hunt -> iPhone -> X Square -> iPhone
    const phSize = getCanonicalDimensions('product-hunt', 1, 0, 0);
    const iphoneSize = getCanonicalDimensions('app-store-iphone', 1, 0, 0);
    const squareSize = getCanonicalDimensions('1-1', 1, 0, 0);
    const stepPh = adaptCuratedLayoutToCanvas({
      templateContext: applied.templateContext,
      compositionDocument: applied.compositionDocument,
      textDocument: applied.textDocument,
      targetSize: phSize,
    });
    const directIphone = adaptCuratedLayoutToCanvas({
      templateContext: applied.templateContext,
      compositionDocument: stepPh.compositionDocument,
      textDocument: stepPh.textDocument,
      targetSize: iphoneSize,
    });
    const viaSquare = adaptCuratedLayoutToCanvas({
      templateContext: applied.templateContext,
      compositionDocument: directIphone.compositionDocument,
      textDocument: directIphone.textDocument,
      targetSize: squareSize,
    });
    const roundtripIphone = adaptCuratedLayoutToCanvas({
      templateContext: applied.templateContext,
      compositionDocument: viaSquare.compositionDocument,
      textDocument: viaSquare.textDocument,
      targetSize: iphoneSize,
    });
    assert.deepEqual(roundtripIphone.compositionDocument, directIphone.compositionDocument, `${tid} composition must be path-independent`);
    assert.deepEqual(roundtripIphone.textDocument, directIphone.textDocument, `${tid} text layout must be path-independent`);
  }
});

test('all 19 catalog templates are 100% path-independent across 7x7 target/intermediate matrix (931 combinations) and preserve custom user text baselines', () => {
  const { CURATED_TEMPLATE_CATALOG } = load('src/templates/collection/catalog.ts');
  const { buildCuratedSnapshot } = load('src/templates/collection/apply.ts');
  const { adaptCuratedLayoutToCanvas } = load('src/templates/collection/responsive.ts');
  const { getCanonicalDimensions } = load('src/canvasDimensions.ts');

  const baseSnapshot = {
    exportScale: 2, exportFormat: 'png', templateContext: null,
    primaryMediaOrigin: { kind: 'builtin' }, secondaryMediaOrigin: { kind: 'builtin' },
    compositionDocument: null, textDocument: { version: 1, layers: [] },
    gradientId: 'sunset', selectedPreset: 'saas-dashboard', imageSrc: '', imageName: '',
    windowTheme: 'browser', windowTitle: 'demo.example', padding: 48, roundedCorners: 12,
    shadowLevel: 'soft', shadowOpacity: 35, activeCuratedLayout: null, cornerStyle: 'default',
    layoutPreset: 'flat', aspectRatioId: 'auto', customCanvasSize: { width: 1500, height: 900 },
    secondarySrc: null, secondaryName: '', layoutMode: 'single', duoLayout: 'side',
    bgType: 'solid', solidColor: '#ffffff', isCustomGradient: false,
    customGradColor1: '#000000', customGradColor2: '#ffffff', customGradAngle: 135,
    selectedPattern: 'dots', vfxNoise: false, vfxNoiseOpacity: 20, vfxGlow: false,
    vfxGlowColor: '#6366f1', vfxGlowOpacity: 30, customBrandWatermark: '', logoDataUrl: null,
    logoPos: 'bottom-left', logoScale: 1, logoOpacity: 1, qrUrl: '', qrPos: 'bottom-right',
    qrScale: 1, bgImageSrc: null, bgImageBlur: 0, bgImageOpacity: 1, bgImageFit: 'cover',
    hideMockup: false, mockupZoom: 100, mockupOffsetX: 0, mockupOffsetY: 0,
    imageZoom: 100, imageOffsetX: 0, imageOffsetY: 0,
  };

  const sizes = ['product-hunt', 'x-post', '1-1', 'ig-post', 'ig-story', 'app-store-iphone', 'app-store-ipad']
    .map(id => ({ id, size: getCanonicalDimensions(id, 1, 0, 0) }));

  assert.equal(CURATED_TEMPLATE_CATALOG.length, 19);
  let checked = 0;
  for (const tpl of CURATED_TEMPLATE_CATALOG) {
    const applied = buildCuratedSnapshot(baseSnapshot, tpl.id, `matrix-${tpl.id}`);
    for (const target of sizes) {
      const direct = adaptCuratedLayoutToCanvas({
        templateContext: applied.templateContext,
        compositionDocument: applied.compositionDocument,
        textDocument: applied.textDocument,
        sourceSize: applied.customCanvasSize,
        targetSize: target.size,
      });
      for (const mid of sizes) {
        const viaMid = adaptCuratedLayoutToCanvas({
          templateContext: applied.templateContext,
          compositionDocument: applied.compositionDocument,
          textDocument: applied.textDocument,
          sourceSize: applied.customCanvasSize,
          targetSize: mid.size,
        });
        const indirect = adaptCuratedLayoutToCanvas({
          templateContext: applied.templateContext,
          compositionDocument: viaMid.compositionDocument,
          textDocument: viaMid.textDocument,
          sourceSize: mid.size,
          targetSize: target.size,
        });
        assert.deepEqual(
          indirect.compositionDocument,
          direct.compositionDocument,
          `${tpl.id}: composition drifted via ${mid.id} -> ${target.id}`
        );
        assert.deepEqual(
          indirect.textDocument,
          direct.textDocument,
          `${tpl.id}: text drifted via ${mid.id} -> ${target.id}`
        );
        checked++;
      }
    }
  }
  assert.equal(checked, 19 * 7 * 7);

  // User-added custom text ("Manual note") restores exact 48px and box on iPhone after X Square and 200x200
  const paper = buildCuratedSnapshot(baseSnapshot, 'paper-launch-duo', 'custom-text-test');
  const iphoneSize = getCanonicalDimensions('app-store-iphone', 1, 0, 0);
  const squareSize = getCanonicalDimensions('1-1', 1, 0, 0);
  const tinySize = { width: 200, height: 200 };
  const onIphone = adaptCuratedLayoutToCanvas({
    templateContext: paper.templateContext,
    compositionDocument: paper.compositionDocument,
    textDocument: paper.textDocument,
    sourceSize: paper.customCanvasSize,
    targetSize: iphoneSize,
  });
  const manualLayer = {
    id: 'user-manual-note',
    content: 'Manual note',
    centerX: 0.5,
    centerY: 0.42,
    widthRatio: 0.45,
    font: 'manrope',
    fontSize: 48,
    weight: 700,
    italic: false,
    color: '#111827',
    align: 'center',
    lineHeight: 1.2,
  };
  const withManual = {
    templateContext: paper.templateContext,
    compositionDocument: {
      ...onIphone.compositionDocument,
      order: [...onIphone.compositionDocument.order, manualLayer.id],
      knownTextIds: [...(onIphone.compositionDocument.knownTextIds ?? []), manualLayer.id],
    },
    textDocument: { ...onIphone.textDocument, layers: [...onIphone.textDocument.layers, manualLayer] },
  };
  const viaSquare = adaptCuratedLayoutToCanvas({ ...withManual, sourceSize: iphoneSize, targetSize: squareSize });
  const viaTiny = adaptCuratedLayoutToCanvas({
    templateContext: paper.templateContext,
    compositionDocument: viaSquare.compositionDocument,
    textDocument: viaSquare.textDocument,
    sourceSize: squareSize,
    targetSize: tinySize,
  });
  const backOnIphone = adaptCuratedLayoutToCanvas({
    templateContext: paper.templateContext,
    compositionDocument: viaTiny.compositionDocument,
    textDocument: viaTiny.textDocument,
    sourceSize: tinySize,
    targetSize: iphoneSize,
  });
  const restoredManual = backOnIphone.textDocument.layers.find(l => l.id === manualLayer.id);
  assert.equal(restoredManual.fontSize, 48);
  assert.equal(restoredManual.centerX, 0.5);
  assert.equal(restoredManual.centerY, 0.42);
  assert.equal(restoredManual.widthRatio, 0.45);
});

test('Platform Size Picker, responsive template reflow, and Launch Pack ZIP export work end-to-end in browser', async t => {
  const base = await serveBuild(t);
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    localStorage.setItem('devsnapkit_license_key', 'DSK-AAAA-BBBB-CCCC');
    localStorage.setItem('devsnapkit_pro_unlocked', 'true');
    // Capture the real Blob passed to URL.createObjectURL for the ZIP download
    window.__capturedDownloads = [];
    const blobByUrl = new Map();
    const origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = function (blob) {
      const u = origCreateObjectURL.call(URL, blob);
      blobByUrl.set(u, blob);
      return u;
    };
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && this.href?.startsWith('blob:')) {
        const blob = blobByUrl.get(this.href);
        const dl = { name: this.download, size: 0, text: '' };
        window.__capturedDownloads.push(dl);
        if (blob) {
          blob.arrayBuffer().then(buf => {
            const bytes = new Uint8Array(buf);
            const tail = bytes.slice(Math.max(0, bytes.length - 8192));
            dl.size = buf.byteLength;
            dl.bytes = Array.from(bytes);
            dl.text = Array.from(tail, b => String.fromCharCode(b)).join('');
          });
        }
        return;
      }
      return origClick.apply(this, arguments);
    };
  });

  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (url.pathname === '/api/verify-license') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ valid: true, tier: 'pro_lifetime' }),
      });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      return;
    }
    await req.continue();
  });

  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-platform-size-trigger]');

  // 1. Open Platform Size Picker and verify destination presets exist
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-size-menu]');
  const optionIds = await page.$$eval('[data-platform-option]', els => els.map(el => el.getAttribute('data-platform-option')));
  for (const required of ['auto', 'x-post', '1-1', 'ig-post', 'ig-story', 'og', 'linkedin', 'youtube', 'app-store-iphone', 'app-store-ipad', 'product-hunt']) {
    assert.ok(optionIds.includes(required), `missing platform preset ${required}`);
  }

  // Optional visual evidence output
  const screenshotDir = process.env.LAUNCH_PACK_SCREENSHOT_DIR;
  if (screenshotDir) {
    await fs.mkdir(screenshotDir, { recursive: true });
    await page.screenshot({ path: path.join(screenshotDir, '01-platform-picker.png') });
  }

  // 2. Select Product Hunt (1270×760)
  await page.click('[data-platform-option="product-hunt"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1270 × 760'));

  // 3. Apply Paper Launch Duo template (free) and verify it adapts cleanly into Product Hunt & App Store iPhone without layout errors
  await page.click('[data-template-trigger]');
  await page.waitForSelector('[data-template-gallery]');
  await page.click('button[aria-label="Apply Paper Launch Duo template"]');
  await page.waitForSelector('[data-template-gallery]', { hidden: true, timeout: 10000 });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.$('[data-text-layout-errors]'), null, 'Paper Launch Duo adapts cleanly to Product Hunt 1270x760');
  if (screenshotDir) {
    await page.screenshot({ path: path.join(screenshotDir, '02-template-product-hunt.png') });
  }

  // Switch active template to App Store iPhone (1320×2868)
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-option="app-store-iphone"]');
  await page.click('[data-platform-option="app-store-iphone"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1320 × 2868'));
  await new Promise(r => setTimeout(r, 350));
  assert.equal(await page.$('[data-text-layout-errors]'), null, 'Paper Launch Duo adapts cleanly to App Store iPhone 1320x2868');
  if (screenshotDir) {
    await page.screenshot({ path: path.join(screenshotDir, '03-template-app-store-iphone.png') });
  }

  // Switch active template to X (1600×900)
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-option="x-post"]');
  await page.click('[data-platform-option="x-post"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1600 × 900'));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.$('[data-text-layout-errors]'), null, 'Paper Launch Duo adapts cleanly to X 1600x900');

  // 4. Open Export tab, select Indie Launch preset, and export Launch Pack ZIP
  await page.evaluate(() => {
    const tab = [...document.querySelectorAll('aside button')].find(b => b.textContent?.trim() === 'Export');
    tab?.click();
  });
  await page.waitForSelector('[data-launch-pack-preset="indie-launch"]');
  await page.click('[data-launch-pack-preset="indie-launch"]');
  if (screenshotDir) {
    await page.screenshot({ path: path.join(screenshotDir, '04-launch-pack-sidebar.png') });
  }
  // Use 1x scale for fast rasterization in CI
  await page.click('[data-export-scale="1"]');
  await page.click('[data-launch-pack-zip]');
  await page.waitForFunction(
    () =>
      (window.__capturedDownloads.length === 1 && window.__capturedDownloads[0].size > 1000) ||
      Boolean(document.querySelector('[data-text-export-error]')),
    { timeout: 60000 }
  );
  const exportErr = await page.$eval('[data-text-export-error]', el => el.textContent).catch(() => null);
  assert.equal(exportErr, null, `Launch Pack export should not fail: ${exportErr}`);
  const dl = await page.evaluate(() => ({
    name: window.__capturedDownloads[0].name,
    size: window.__capturedDownloads[0].size,
    hasPH: window.__capturedDownloads[0].text.includes('01-product-hunt-1270x760.png'),
    hasX: window.__capturedDownloads[0].text.includes('02-x-post-1600x900.png'),
    hasLI: window.__capturedDownloads[0].text.includes('03-linkedin-1200x627.png'),
    hasOG: window.__capturedDownloads[0].text.includes('04-og-1200x630.png'),
  }));
  assert.match(dl.name, /^devsnapkit-launch-pack-\d+\.zip$/);
  assert.equal(dl.hasPH, true);
  assert.equal(dl.hasX, true);
  assert.equal(dl.hasLI, true);
  assert.equal(dl.hasOG, true);

  // 5. Verify P3 unified naming for Facebook / OG in sidebar AND top-left PlatformSizePicker, and confirm duplicate bottom-dock switcher is removed
  const sidebarOgLabel = await page.$eval('[data-batch-option="og"]', el => el.textContent || '');
  assert.ok(sidebarOgLabel.includes('Facebook / OG'), `Expected unified Facebook / OG label, got: ${sidebarOgLabel}`);
  assert.equal(await page.$('.dock-aspect-switcher'), null, 'Duplicate bottom-dock size switcher must not render');
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-size-menu]');
  const pickerOgLabel = await page.$eval('[data-platform-option="og"]', el => el.textContent || '');
  assert.ok(pickerOgLabel.includes('Facebook / OG'), `Expected unified Facebook / OG label in picker, got: ${pickerOgLabel}`);
  await page.click('[data-platform-size-trigger]');

  // 6. Verify P2 App Store Kit default 2x output labels match exact Apple pixels (1320×2868, 2064×2752)
  await page.click('[data-export-scale="2"]');
  await page.click('[data-launch-pack-preset="app-store"]');
  const iphoneRow = await page.$eval('[data-batch-option="app-store-iphone"]', el => el.textContent || '');
  const ipadRow = await page.$eval('[data-batch-option="app-store-ipad"]', el => el.textContent || '');
  const xRow = await page.$eval('[data-batch-option="x-post"]', el => el.textContent || '');
  assert.ok(iphoneRow.includes('1320 × 2868'), `Expected exact 1320 × 2868 at 2x, got: ${iphoneRow}`);
  assert.ok(ipadRow.includes('2064 × 2752'), `Expected exact 2064 × 2752 at 2x, got: ${ipadRow}`);
  assert.ok(xRow.includes('2560 × 1440'), `Expected actual 2x X output 2560 × 1440, got: ${xRow}`);

  // 7. Verify P2 tiny custom 200×200 canvas on Paper Launch Duo has zero layout errors AND exports cleanly at 1x
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-size-menu]');
  await page.evaluate(() => {
    const w = document.querySelector('input[aria-label="Custom canvas width"]');
    const h = document.querySelector('input[aria-label="Custom canvas height"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(w, '200'); w.dispatchEvent(new Event('input', { bubbles: true }));
    setter.call(h, '200'); h.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('[data-platform-size-menu] button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('200 × 200'));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.$('[data-text-layout-errors]'), null, 'Paper Launch Duo at 200x200 must have zero text layout errors');
  await page.click('[data-export-scale="1"]');
  const beforeDlCount = await page.evaluate(() => window.__capturedDownloads.length);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('aside button')].find(b => /Download 1x \(200×200\)/.test(b.textContent || ''));
    btn?.click();
  });
  await page.waitForFunction(
    prev => window.__capturedDownloads.length > prev || Boolean(document.querySelector('[data-text-export-error]')),
    { timeout: 30000 },
    beforeDlCount
  );
  const tinyErr = await page.$eval('[data-text-export-error]', el => el.textContent).catch(() => null);
  assert.equal(tinyErr, null, `200x200 export should succeed cleanly: ${tinyErr}`);

  // 8. Verify P1 path independence on Feature Spotlight in browser DOM (red panel stays at top ~21% after X Square roundtrip)
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-option="product-hunt"]');
  await page.click('[data-platform-option="product-hunt"]');
  await page.click('[data-template-trigger]');
  await page.waitForSelector('[data-template-gallery]');
  await page.click('button[aria-label="Apply Feature Spotlight template"]');
  await page.waitForFunction(() => document.querySelector('[data-composition-decoration="motive-panel"]'));
  await page.click('[data-platform-size-trigger]');
  await page.click('[data-platform-option="app-store-iphone"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1320 × 2868'));
  const panelFirst = await page.$eval('[data-composition-decoration="motive-panel"]', el => el.style.top);
  await page.click('[data-platform-size-trigger]');
  await page.click('[data-platform-option="1-1"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1080 × 1080'));
  await page.click('[data-platform-size-trigger]');
  await page.click('[data-platform-option="app-store-iphone"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1320 × 2868'));
  const panelSecond = await page.$eval('[data-composition-decoration="motive-panel"]', el => el.style.top);
  assert.equal(panelSecond, panelFirst, 'Feature Spotlight panel position must remain identical regardless of switching path');
  assert.equal(panelSecond, '21%');

  // 9. Verify P3 dark mode Platform Size Picker dropdown has an opaque dark panel background
  await page.evaluate(() => {
    const toggle = [...document.querySelectorAll('header button')].find(b => /Switch to dark|Switch to light|theme/i.test(b.getAttribute('title') || b.getAttribute('aria-label') || ''));
    toggle?.click();
  });
  await new Promise(r => setTimeout(r, 150));
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-size-menu]');
  const darkBg = await page.$eval('[data-platform-size-menu]', el => getComputedStyle(el).backgroundColor);
  assert.notEqual(darkBg, 'rgba(0, 0, 0, 0)', 'Dark mode size menu must have an opaque background');
  assert.equal(darkBg, 'rgb(18, 21, 31)');
  await page.keyboard.press('Escape');

  // 10. Verify P1 Metric Focus Social Pack 1x produces identical PNG bytes whether exported from Product Hunt or X
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-option="product-hunt"]');
  await page.click('[data-platform-option="product-hunt"]');
  await page.click('[data-template-trigger]');
  await page.waitForSelector('[data-template-gallery]');
  await page.click('button[aria-label="Apply Metric Focus template"]');
  await page.waitForFunction(() => document.querySelector('[data-composition-decoration="north-panel"]'));
  await page.evaluate(() => {
    const tab = [...document.querySelectorAll('aside button')].find(b => b.textContent?.trim() === 'Export');
    tab?.click();
  });
  await page.waitForSelector('[data-launch-pack-preset="social-pack"]');
  await page.click('[data-export-scale="1"]');
  await page.click('[data-launch-pack-preset="social-pack"]');

  const zipIdx1 = await page.evaluate(() => window.__capturedDownloads.length);
  await page.click('[data-launch-pack-zip]');
  await page.waitForFunction(idx => window.__capturedDownloads.length > idx && window.__capturedDownloads[idx].size > 1000, { timeout: 60000 }, zipIdx1);

  // Switch canvas to X (1600x900) and export the exact same Social Pack 1x
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-option="x-post"]');
  await page.click('[data-platform-option="x-post"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1600 × 900'));

  const zipIdx2 = await page.evaluate(() => window.__capturedDownloads.length);
  await page.click('[data-launch-pack-zip]');
  await page.waitForFunction(idx => window.__capturedDownloads.length > idx && window.__capturedDownloads[idx].size > 1000, { timeout: 60000 }, zipIdx2);

  // Parse stored PKZIP entries and assert byte-for-byte identical PNG SHA-256 for all 4 images
  const extractZipEntries = rawBytes => {
    const buf = Buffer.from(rawBytes);
    const out = new Map();
    let offset = 0;
    while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
      const dataStart = offset + 30 + nameLen + extraLen;
      const data = buf.subarray(dataStart, dataStart + compSize);
      out.set(name, createHash('sha256').update(data).digest('hex'));
      offset = dataStart + compSize;
    }
    return out;
  };
  const [rawZip1, rawZip2] = await page.evaluate((i1, i2) => [window.__capturedDownloads[i1].bytes, window.__capturedDownloads[i2].bytes], zipIdx1, zipIdx2);
  const hashes1 = extractZipEntries(rawZip1);
  const hashes2 = extractZipEntries(rawZip2);
  assert.equal(hashes1.size, 4);
  assert.deepEqual([...hashes2.entries()], [...hashes1.entries()], 'Metric Focus Social Pack 1x PNGs must be byte-identical regardless of active canvas path');

  assert.deepEqual(errors, []);
  await page.close();
});
