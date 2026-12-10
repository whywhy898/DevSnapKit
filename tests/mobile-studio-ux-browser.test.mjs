import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser, downloadPng } from './helpers/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const paint = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

async function openStudioPage(browser, url, viewport = { width: 1440, height: 1100, deviceScaleFactor: 1 }) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.setRequestInterception(true);
  page.on('request', req => {
    try {
      const parsed = new URL(req.url());
      if (parsed.hostname === 'fonts.googleapis.com' || parsed.hostname === 'fonts.gstatic.com') {
        void req.respond({ status: 200, contentType: 'text/css', body: '' });
        return;
      }
    } catch {}
    void req.continue();
  });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    sessionStorage.setItem('dsk_session_id', 'qa_mobile_ux_' + crypto.randomUUID());
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#studio-canvas');
  return page;
}

async function serveBuild(t) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/url-to-kit/config') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ enabled: true, allowAnyPublicDomain: true, freeTrialLimit: 3, inviteRequired: false }));
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ valid: false }));
        return;
      }
      const pathname = decodeURIComponent(url.pathname);
      let file = path.resolve(root, 'dist', pathname === '/' ? 'index.html' : '.' + pathname);
      if (pathname !== '/' && pathname.endsWith('/')) file = path.join(file, 'index.html');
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

async function assertHitTestable(page, selector, label) {
  const info = await page.evaluate(selector => {
    const el = document.querySelector(selector);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const stack = document.elementsFromPoint(cx, cy);
    const hit = stack.some(node => node === el || el.contains(node));
    return {
      found: true,
      width: r.width,
      height: r.height,
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      hit,
      topTag: stack[0]?.tagName + '.' + (stack[0]?.className || ''),
    };
  }, selector);
  assert.equal(info.found, true, `${label}: element ${selector} exists`);
  assert.ok(info.width > 0 && info.height > 0, `${label}: visible size ${JSON.stringify(info)}`);
  assert.ok(
    info.left >= -0.5 && info.right <= info.viewportW + 0.5 && info.top >= -0.5 && info.bottom <= info.viewportH + 0.5,
    `${label}: within viewport ${JSON.stringify(info)}`
  );
  assert.equal(info.hit, true, `${label}: not occluded at center (${info.topTag})`);
  return info;
}

async function findVisibleButton(page, text) {
  const handle = await page.evaluateHandle(text => {
    return [...document.querySelectorAll('button')].find(
      b => b.getClientRects().length > 0 && b.innerText.replace(/\s+/g, ' ').trim() === text
    );
  }, text);
  const el = handle.asElement();
  assert.ok(el, `Expected visible button "${text}"`);
  return el;
}

test('Mobile Studio UX: first screen entries, half/tall sheets, small-screen & landscape height rules, Duo clarity, unified Export, keyboard freeze, and desktop isolation', { timeout: 180000 }, async t => {
  const base = await serveBuild(t);
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsk-mobile-ux-'));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  for (const [width, height] of [[360, 800], [390, 844], [430, 932]]) {
    for (const theme of ['light', 'dark']) {
      const page = await openStudioPage(browser, base, { width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));

      if (theme === 'dark') {
        const toggle = await page.$('[aria-label="Switch to Dark theme"]');
        if (toggle) await toggle.click();
        await page.waitForSelector('html.theme-dark');
      } else {
        const toggle = await page.$('[aria-label="Switch to Light theme"]');
        if (toggle) await toggle.click();
        await page.waitForSelector('html.theme-light');
      }
      await paint(page);

      // 1. Default collapsed sheet, no horizontal/vertical page overflow, >= 55% canvas ratio, thumb-zone dock
      const initial = await page.evaluate(() => {
        const ws = document.querySelector('.studio-workspace').getBoundingClientRect();
        const cv = document.querySelector('.studio-canvas-viewport').getBoundingClientRect();
        const dock = document.querySelector('[data-canvas-dock]');
        const dockRect = dock.getBoundingClientRect();
        const inspectorRect = document.querySelector('aside.studio-inspector').getBoundingClientRect();
        const tabs = [...document.querySelectorAll('[data-inspector-tabs] > button')].map(b => ({
          label: b.innerText.trim(),
          height: b.getBoundingClientRect().height,
        }));
        return {
          sheet: document.querySelector('aside.studio-inspector')?.dataset.mobileSheet,
          scrollW: document.documentElement.scrollWidth,
          bodyScrollW: document.body.scrollWidth,
          scrollH: document.documentElement.scrollHeight,
          innerW: window.innerWidth,
          innerH: window.innerHeight,
          canvasShare: cv.height / ws.height,
          dockWidthOk: dock.scrollWidth <= dock.clientWidth + 1,
          dockHeight: dockRect.height,
          dockGapBelow: inspectorRect.top - dockRect.bottom,
          tabs,
        };
      });
      assert.equal(initial.sheet, 'collapsed', `${width}x${height} ${theme}: starts collapsed`);
      assert.ok(initial.scrollW <= width && initial.bodyScrollW <= width, `${width}x${height} ${theme}: zero horizontal overflow`);
      assert.ok(initial.scrollH <= height + 1, `${width}x${height} ${theme}: zero full-page vertical scroll (${initial.scrollH} > ${height})`);
      assert.ok(initial.canvasShare >= 0.55, `${width}x${height} ${theme}: canvas viewport >= 55% (${initial.canvasShare.toFixed(2)})`);
      assert.ok(initial.dockWidthOk, `${width}x${height} ${theme}: dock fits without internal horizontal scroll`);
      assert.ok(initial.dockHeight <= 48, `${width}x${height} ${theme}: Single dock fits on 1 row (${initial.dockHeight}px)`);
      assert.ok(initial.dockGapBelow >= 0 && initial.dockGapBelow <= 24, `${width}x${height} ${theme}: dock sits in thumb zone above inspector (${initial.dockGapBelow}px gap)`);
      assert.equal(initial.tabs.length, 5);
      for (const tab of initial.tabs) {
        assert.ok(tab.height >= 44, `${width}x${height} ${theme}: tab "${tab.label}" touch height >= 44px (got ${tab.height})`);
      }

      // 2. Core entries visible, >= 44px touch target & pre-scroll hit-testable on first screen via elementsFromPoint
      const uploadInfo = await assertHitTestable(page, '[data-mobile-replace-slot="main"]', `${width}x${height} ${theme} Upload`);
      const singleInfo = await assertHitTestable(page, 'button[title="Single shot (1 image)"]', `${width}x${height} ${theme} Single switch`);
      const duoInfo = await assertHitTestable(page, 'button[title="Dual shots (2 images)"]', `${width}x${height} ${theme} Duo switch`);
      const tplInfo = await assertHitTestable(page, '[data-template-trigger]', `${width}x${height} ${theme} Templates`);
      const addTextInfo = await assertHitTestable(page, '[data-canvas-dock] button[aria-label="Add text"]', `${width}x${height} ${theme} Add text`);
      await assertHitTestable(page, '[data-from-url-trigger]', `${width}x${height} ${theme} AI URL`);
      const exportBtnInfo = await assertHitTestable(page, '.export-trigger-btn', `${width}x${height} ${theme} Export`);
      assert.ok(uploadInfo.height >= 44, `${width}x${height} ${theme}: Upload height >= 44px (${uploadInfo.height})`);
      assert.ok(tplInfo.height >= 44, `${width}x${height} ${theme}: Templates height >= 44px (${tplInfo.height})`);
      assert.ok(addTextInfo.height >= 44, `${width}x${height} ${theme}: Add text height >= 44px (${addTextInfo.height})`);
      assert.ok(exportBtnInfo.height >= 44, `${width}x${height} ${theme}: Export height >= 44px (${exportBtnInfo.height})`);
      assert.ok(singleInfo.height >= 44 && duoInfo.height >= 44, `${width}x${height} ${theme}: Single/Duo switches >= 44px (${singleInfo.height}/${duoInfo.height})`);

      // 3. Real click on Frame tab opens half sheet, keeps canvas above sheet, prioritizes Device Frame + Rounding + Padding
      const frameTab = await findVisibleButton(page, 'Frame');
      await frameTab.click();
      await frameTab.dispose();
      await paint(page);

      const halfMetrics = await page.evaluate(() => {
        const sheet = document.querySelector('aside.studio-inspector');
        const sheetRect = sheet.getBoundingClientRect();
        const canvasRect = document.querySelector('#studio-canvas').getBoundingClientRect();
        const tabsRect = document.querySelector('[data-inspector-tabs]').getBoundingClientRect();
        const quickFrames = document.querySelector('[data-mobile-quick-frames]')?.getBoundingClientRect();
        const rounding = document.querySelector('.mobile-frame-rounding')?.getBoundingClientRect();
        const paddingSlider = document.querySelector('[aria-label="Canvas padding slider"]')?.getBoundingClientRect();
        const camera = document.querySelector('[data-mockup-camera]')?.getBoundingClientRect();
        const detailsEl = document.querySelector('[data-device-styles]');
        const pill = document.querySelector('[data-mobile-quick-frames] .mobile-frame-pill');
        const pillRect = pill?.getBoundingClientRect();
        const pillHit = pill && pillRect
          ? document.elementsFromPoint(pillRect.left + pillRect.width / 2, pillRect.top + pillRect.height / 2).some(n => n === pill || pill.contains(n))
          : false;
        const padHit = paddingSlider
          ? document.elementsFromPoint(paddingSlider.left + paddingSlider.width / 2, paddingSlider.top + paddingSlider.height / 2).some(n => n.matches?.('[aria-label="Canvas padding slider"]'))
          : false;
        return {
          state: sheet.dataset.mobileSheet,
          sheetTop: sheetRect.top,
          sheetBottom: sheetRect.bottom,
          tabsTop: tabsRect.top,
          canvasTop: canvasRect.top,
          canvasBottom: canvasRect.bottom,
          quickFramesTop: quickFrames?.top ?? 99999,
          quickFramesBottom: quickFrames?.bottom ?? 99999,
          roundingBottom: rounding?.bottom ?? 99999,
          paddingSliderBottom: paddingSlider?.bottom ?? 99999,
          cameraTop: camera?.top ?? -1,
          detailsOpen: detailsEl?.open ?? true,
          pillHeight: pillRect?.height ?? 0,
          pillHit,
          padHit,
          scrollH: document.documentElement.scrollHeight,
          innerH: window.innerHeight,
        };
      });
      assert.equal(halfMetrics.state, 'half');
      assert.ok(halfMetrics.canvasTop >= 47 && halfMetrics.canvasBottom <= halfMetrics.sheetTop + 2, `Canvas stays visible above half sheet: ${JSON.stringify(halfMetrics)}`);
      assert.ok(halfMetrics.quickFramesBottom <= halfMetrics.tabsTop + 1 && halfMetrics.roundingBottom <= halfMetrics.tabsTop + 1 && halfMetrics.paddingSliderBottom <= halfMetrics.tabsTop + 1, `${width}x${height} ${theme}: Device Frame, Corner Rounding & Canvas Padding fit above tabs without scrolling (${JSON.stringify(halfMetrics)})`);
      assert.ok(halfMetrics.quickFramesTop < halfMetrics.cameraTop && halfMetrics.roundingBottom < halfMetrics.cameraTop, 'Frame & Rounding precede Camera on mobile');
      assert.equal(halfMetrics.detailsOpen, false, 'More styles starts collapsed on mobile Frame half-sheet');
      assert.ok(halfMetrics.pillHeight >= 44 && halfMetrics.pillHit && halfMetrics.padHit, `Quick frame pill (>=44px) and padding slider are hit-testable: ${JSON.stringify(halfMetrics)}`);
      assert.ok(halfMetrics.scrollH <= height + 1, 'No full-page vertical scroll in half state');

      if (width === 390 && theme === 'light') {
        await page.click('[data-device-styles] > summary');
        await paint(page);
        const expandedStyles = await page.evaluate(() => ({
          open: document.querySelector('[data-device-styles]')?.open,
          hasCurated: (document.querySelector('.mobile-device-curated')?.getClientRects().length ?? 0) > 0,
          hasCorners: (document.querySelector('.mobile-device-corners')?.getClientRects().length ?? 0) > 0,
          duplicateGridRects: document.querySelector('.mobile-device-frames')?.getClientRects().length ?? 0,
        }));
        assert.equal(expandedStyles.open, true);
        assert.ok(expandedStyles.hasCurated && expandedStyles.hasCorners, 'More styles reveals Curated Compositions & Corner Styles');
        assert.equal(expandedStyles.duplicateGridRects, 0, 'Duplicate 2-col device grid hidden on mobile');
        await page.click('[data-device-styles] > summary');
        await paint(page);
      }

      // 4. Expand to tall overlay sheet -> backdrop click shrinks tall->half, close button & bottom tabs remain unoccluded even at 360x800
      await assertHitTestable(page, '[data-mobile-sheet-expand]', `${width}x${height} ${theme} expand`);
      await page.click('[data-mobile-sheet-expand]');
      await paint(page);
      assert.equal(await page.$eval('aside.studio-inspector', el => el.dataset.mobileSheet), 'tall');

      const backdropStrip = await page.evaluate(() => {
        const bd = document.querySelector('[data-mobile-sheet-backdrop]');
        const sheet = document.querySelector('aside.studio-inspector');
        if (!bd || !sheet) return null;
        const br = bd.getBoundingClientRect();
        const sr = sheet.getBoundingClientRect();
        const x = br.left + br.width / 2;
        const y = br.top + Math.max(8, (sr.top - br.top) / 2);
        const topEl = document.elementFromPoint(x, y);
        return {
          stripHeight: sr.top - br.top,
          x,
          y,
          hitsBackdrop: topEl === bd || bd.contains(topEl),
        };
      });
      assert.ok(backdropStrip && backdropStrip.stripHeight >= 40 && backdropStrip.hitsBackdrop, `Backdrop strip exposed & hit-testable above tall sheet: ${JSON.stringify(backdropStrip)}`);
      await page.mouse.click(backdropStrip.x, backdropStrip.y);
      await paint(page);
      assert.equal(await page.$eval('aside.studio-inspector', el => el.dataset.mobileSheet), 'half', 'Clicking tall backdrop shrinks sheet back to half');

      await page.click('[data-mobile-sheet-expand]');
      await paint(page);
      assert.equal(await page.$eval('aside.studio-inspector', el => el.dataset.mobileSheet), 'tall');
      await assertHitTestable(page, '[data-mobile-sheet-close]', `${width}x${height} ${theme} close in tall`);
      await assertHitTestable(page, '[data-elements-tab]', `${width}x${height} ${theme} bottom tab in tall`);

      // Landscape short-height check on first iteration
      if (width === 360 && theme === 'light') {
        await page.setViewport({ width: 850, height: 360, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await paint(page);
        await assertHitTestable(page, '[data-mobile-sheet-close]', '850x360 landscape close in tall');
        await assertHitTestable(page, '[data-elements-tab]', '850x360 landscape bottom tab in tall');
        await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await paint(page);
      }

      // Close sheet via real pointer click
      await page.click('[data-mobile-sheet-close]');
      await paint(page);
      assert.equal(await page.$eval('aside.studio-inspector', el => el.dataset.mobileSheet), 'collapsed');

      // 850x360 landscape Export: opens directly in tall with sticky hit-testable Download action
      if (width === 360 && theme === 'light') {
        await page.setViewport({ width: 850, height: 360, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await paint(page);
        await page.click('.export-trigger-btn');
        await paint(page);
        const measureLandscapeExport = async () => page.evaluate(() => {
          const sheet = document.querySelector('aside.studio-inspector');
          const body = document.querySelector('.studio-inspector-body');
          const tabs = document.querySelector('[data-inspector-tabs]');
          const dl = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && /^Download /.test(b.innerText.trim()));
          const dlRect = dl ? dl.getBoundingClientRect().toJSON() : null;
          let dlHit = false;
          if (dl && dlRect) {
            const stack = document.elementsFromPoint(dlRect.left + dlRect.width / 2, dlRect.top + dlRect.height / 2);
            dlHit = stack.some(n => n === dl || dl.contains(n));
          }
          return {
            state: sheet?.dataset.mobileSheet,
            bodyHeight: body ? body.getBoundingClientRect().height : 0,
            tabsTop: tabs ? tabs.getBoundingClientRect().top : 0,
            dlHeight: dlRect?.height ?? 0,
            dlBottom: dlRect?.bottom ?? 99999,
            dlHit,
          };
        });
        const initialExp = await measureLandscapeExport();
        assert.equal(initialExp.state, 'tall', `850x360 Export opens directly in tall: ${JSON.stringify(initialExp)}`);
        assert.ok(initialExp.bodyHeight >= 150, `850x360 Export body >= 150px (${initialExp.bodyHeight})`);
        assert.ok(initialExp.dlHeight >= 44 && initialExp.dlBottom <= initialExp.tabsTop + 1 && initialExp.dlHit, `850x360 Export Download >= 44px & unoccluded before scroll: ${JSON.stringify(initialExp)}`);

        await page.$eval('.studio-inspector-body', el => { el.scrollTop = 200; });
        await paint(page);
        const scrolledExp = await measureLandscapeExport();
        assert.ok(scrolledExp.dlBottom <= scrolledExp.tabsTop + 1 && scrolledExp.dlHit, `850x360 Export Download stays sticky & unoccluded after scroll: ${JSON.stringify(scrolledExp)}`);

        await page.click('[data-mobile-sheet-close]');
        await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await paint(page);
      }

      // 5. Duo mode clarity + secondary file chooser trigger, then back to Single before export
      const duoBtn = await page.$('button[title="Dual shots (2 images)"]');
      await duoBtn.click();
      await paint(page);
      await assertHitTestable(page, '[data-mobile-replace-slot="main"]', `${width}x${height} ${theme} Duo Img 1`);
      await assertHitTestable(page, '[data-mobile-replace-slot="secondary"]', `${width}x${height} ${theme} Duo Img 2`);
      await assertHitTestable(page, '[data-template-trigger]', `${width}x${height} ${theme} Duo Templates`);
      await assertHitTestable(page, '[data-canvas-dock] button[aria-label="Add text"]', `${width}x${height} ${theme} Duo Add text`);
      const secText = await page.$eval('[data-mobile-replace-slot="secondary"]', el => el.innerText.trim());
      assert.match(secText, /Img 2/i);
      if (width === 390 && theme === 'light') {
        const chooserPromise = page.waitForFileChooser();
        await page.click('[data-mobile-replace-slot="secondary"]');
        const chooser = await chooserPromise;
        await chooser.cancel();
      }
      await page.click('button[title="Single shot (1 image)"]');
      await paint(page);

      // 6. Unified mobile Export sheet via real pointer click + real PNG download
      await assertHitTestable(page, '.export-trigger-btn', `${width}x${height} ${theme} Export trigger`);
      await page.click('.export-trigger-btn');
      await paint(page);
      const exportState = await page.evaluate(() => {
        const pop = document.querySelector('.export-popover');
        const dl = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && /^Download /.test(b.innerText.trim()));
        const tabs = document.querySelector('[data-inspector-tabs]');
        const dlRect = dl ? dl.getBoundingClientRect().toJSON() : null;
        let dlHit = false;
        let dlTopTag = '';
        if (dl && dlRect) {
          const stack = document.elementsFromPoint(dlRect.left + dlRect.width / 2, dlRect.top + dlRect.height / 2);
          dlHit = stack.some(node => node === dl || dl.contains(node));
          dlTopTag = stack[0]?.tagName + '.' + (stack[0]?.className || '');
        }
        return {
          hasPopover: Boolean(pop),
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
          dlRect,
          dlHit,
          dlTopTag,
          tabsTop: tabs ? tabs.getBoundingClientRect().top : 99999,
          hasFormat: [...document.querySelectorAll('button')].some(b => b.offsetParent !== null && b.innerText.trim() === 'PNG'),
          hasRes: Boolean(document.querySelector('[data-export-scale="1"]')),
          hasAspect: Boolean(document.querySelector('[aria-label="Canvas width"]')),
        };
      });
      assert.equal(exportState.hasPopover, true);
      assert.ok(exportState.scrollW <= width, `Export popover fits ${width}px`);
      assert.ok(exportState.hasFormat && exportState.hasRes && exportState.hasAspect && exportState.dlRect, `Unified export controls present: ${JSON.stringify(exportState)}`);
      assert.ok(exportState.dlRect.bottom <= exportState.tabsTop + 1, `${width}x${height} ${theme}: Download button stays above bottom tabs (${JSON.stringify(exportState)})`);
      assert.equal(exportState.dlHit, true, `${width}x${height} ${theme}: Download button unoccluded at center (${exportState.dlTopTag})`);

      if (width === 390 && theme === 'dark') {
        const free1x = await findVisibleButton(page, 'Free 1x');
        await free1x.click();
        await free1x.dispose();
        await paint(page);
        const dlBtn = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && /^Download 1x/.test(b.innerText.trim())));
        const dl1xHit = await dlBtn.evaluate(b => {
          const r = b.getBoundingClientRect();
          const stack = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return stack.some(n => n === b || b.contains(n));
        });
        assert.equal(dl1xHit, true, '390x844 dark: Download 1x is hit-testable');
        const result = await downloadPng(page, tmpDir, 'mobile-390-dark.png', () => dlBtn.asElement().click());
        await dlBtn.dispose();
        const meta = await sharp(result.path).metadata();
        assert.ok(meta.width > 0 && meta.height > 0, 'Real mobile PNG downloaded with valid dimensions');
      }

      // Close Export sheet
      await page.click('[data-mobile-sheet-close]');
      await paint(page);

      // 7. Add text -> preserve selection across collapse/reopen -> keyboard freeze + header Done
      await assertHitTestable(page, '[data-canvas-dock] button[aria-label="Add text"]', `${width}x${height} ${theme} Add text pre-scroll`);
      await page.click('[data-canvas-dock] button[aria-label="Add text"]');
      await page.waitForSelector('[aria-label="Text content"]');
      await page.type('[aria-label="Text content"]', 'Hello Mobile');
      await paint(page);

      const beforeScale = await page.$eval('#studio-canvas', el => ({
        preview: getComputedStyle(el).getPropertyValue('--canvas-preview-scale'),
        screen: el.getBoundingClientRect().width / el.offsetWidth,
      }));
      await page.setViewport({ width, height: 520, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await paint(page);
      const duringScale = await page.$eval('#studio-canvas', el => ({
        preview: getComputedStyle(el).getPropertyValue('--canvas-preview-scale'),
        screen: el.getBoundingClientRect().width / el.offsetWidth,
      }));
      assert.equal(duringScale.preview, beforeScale.preview, 'Keyboard viewport shrink freezes --canvas-preview-scale');
      assert.ok(Math.abs(duringScale.screen - beforeScale.screen) < 0.0001);
      assert.equal(await page.$('[data-text-edit-dock]'), null, 'No floating text edit dock');
      assert.equal(await page.$eval('aside.studio-inspector', el => el.dataset.mobileSheet), 'keyboard');

      const doneInfo = await assertHitTestable(page, '[data-mobile-text-done]', `${width}x${height} ${theme} header Done button`);
      assert.ok(doneInfo.height >= 44, `${width}x${height} ${theme}: header Done button height >= 44px (${doneInfo.height})`);
      await page.click('[data-mobile-text-done]');
      await paint(page);
      assert.equal(await page.$('[aria-label="Text content"]'), null, 'Header Done commits text');
      assert.equal(await page.$eval('[data-canvas-text]', el => el.textContent), 'Hello Mobile');
      await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await paint(page);

      // State persistence across collapse/reopen
      const selectedBeforeClose = await page.$eval('[aria-label="Current text"]', el => el.value);
      assert.ok(selectedBeforeClose, 'Text layer is selected');
      await page.click('[data-mobile-sheet-close]');
      await paint(page);
      await page.click('[data-elements-tab]');
      await paint(page);
      assert.equal(await page.$eval('[aria-label="Current text"]', el => el.value), selectedBeforeClose, 'Reopening preserves selected object');
      await page.click('[data-mobile-sheet-close]');
      await paint(page);

      // More menu (⋯): Shuffle Style, Pro/Key/Reset/Legal & Escape dismissal
      if (width === 360 && theme === 'light') {
        await assertHitTestable(page, '[data-mobile-more-trigger]', '360x800 More trigger');
        await page.click('[data-mobile-more-trigger]');
        await page.waitForSelector('[data-mobile-more-menu]', { visible: true });
        const menuCheck = await page.evaluate(() => {
          const menu = document.querySelector('[data-mobile-more-menu]');
          const r = menu.getBoundingClientRect();
          const text = menu.innerText;
          return {
            left: r.left,
            right: r.right,
            innerW: window.innerWidth,
            hasPro: /Pro/i.test(text),
            hasKey: /License Key/i.test(text),
            hasShuffle: /Shuffle Style/i.test(text),
            hasReset: /Reset Styling/i.test(text),
            hasPrivacy: /Privacy/i.test(text),
            hasTerms: /Terms/i.test(text),
            hasContact: /Contact/i.test(text),
          };
        });
        assert.ok(menuCheck.left >= 0 && menuCheck.right <= width, `More menu fits viewport: ${JSON.stringify(menuCheck)}`);
        assert.ok(menuCheck.hasPro && menuCheck.hasKey && menuCheck.hasShuffle && menuCheck.hasReset && menuCheck.hasPrivacy && menuCheck.hasTerms && menuCheck.hasContact, `More menu contains all expected actions: ${JSON.stringify(menuCheck)}`);
        await page.click('[data-mobile-shuffle]');
        await page.waitForFunction(() => !document.querySelector('[data-mobile-more-menu]'));
        await page.click('[data-mobile-more-trigger]');
        await page.waitForSelector('[data-mobile-more-menu]', { visible: true });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('[data-mobile-more-menu]'));
      }

      // FromUrlModal bottom sheet on mobile < 640px
      if (width === 390 && theme === 'light') {
        await page.click('[data-from-url-trigger]');
        await page.waitForSelector('[data-url-kit-modal]', { visible: true });
        await paint(page);
        const urlModalMetrics = await page.evaluate(() => {
          const dialog = document.querySelector('[data-url-kit-modal]');
          const card = dialog.firstElementChild;
          const r = card.getBoundingClientRect();
          return {
            scrollW: document.documentElement.scrollWidth,
            left: r.left,
            right: r.right,
            bottom: r.bottom,
            innerW: window.innerWidth,
            innerH: window.innerHeight,
          };
        });
        assert.ok(urlModalMetrics.scrollW <= width, `FromUrlModal fits ${width}px without overflow`);
        assert.ok(urlModalMetrics.left >= -0.5 && urlModalMetrics.right <= width + 0.5 && urlModalMetrics.bottom >= height - 2, `FromUrlModal renders as bottom sheet on mobile: ${JSON.stringify(urlModalMetrics)}`);
        await page.click('[data-modal-close]');
        await page.waitForFunction(() => !document.querySelector('[data-url-kit-modal]'));
      }

      assert.deepEqual(errors, [], `${width}x${height} ${theme}: zero page errors`);
      await page.close();
    }
  }

  // 8. 320px narrow portrait Single & Duo pre-scroll dock visibility
  const narrow = await openStudioPage(browser, base, { width: 320, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  assert.ok(await narrow.evaluate(() => document.documentElement.scrollWidth) <= 320, '320x800 zero horizontal overflow in Single');
  await assertHitTestable(narrow, '[data-mobile-replace-slot="main"]', '320x800 Single Upload pre-scroll');
  await assertHitTestable(narrow, 'button[title="Single shot (1 image)"]', '320x800 Single switch pre-scroll');
  await assertHitTestable(narrow, 'button[title="Dual shots (2 images)"]', '320x800 Duo switch pre-scroll');
  await assertHitTestable(narrow, '[data-template-trigger]', '320x800 Single Templates pre-scroll');
  await assertHitTestable(narrow, '[data-canvas-dock] button[aria-label="Add text"]', '320x800 Single Add text pre-scroll');
  await narrow.click('button[title="Dual shots (2 images)"]');
  await paint(narrow);
  assert.ok(await narrow.evaluate(() => document.documentElement.scrollWidth) <= 320, '320x800 zero horizontal overflow in Duo');
  await assertHitTestable(narrow, '[data-mobile-replace-slot="main"]', '320x800 Duo Img 1 pre-scroll');
  await assertHitTestable(narrow, '[data-mobile-replace-slot="secondary"]', '320x800 Duo Add Img 2 pre-scroll');
  await assertHitTestable(narrow, '[data-template-trigger]', '320x800 Duo Templates pre-scroll');
  await assertHitTestable(narrow, '[data-canvas-dock] button[aria-label="Add text"]', '320x800 Duo Add text pre-scroll');
  await narrow.close();

  // 9. Mobile template gallery, reduced motion, 320-1280 responsive sweep & Edit-on-canvas scroll check
  const mobileGallery = await openStudioPage(browser, base, { width: 360, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await mobileGallery.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const galOverflow = await mobileGallery.evaluate(() => ({ width: document.body.scrollWidth, nodes: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map(el => `${el.tagName}.${el.className}`) }));
  assert.equal(galOverflow.width, 360, `360x844 body does not overflow: ${galOverflow.nodes.join(', ')}`);
  if (await mobileGallery.$('[aria-label="Switch to Dark theme"]')) await mobileGallery.click('[aria-label="Switch to Dark theme"]');
  await mobileGallery.waitForSelector('html.theme-dark');
  assert.equal(await mobileGallery.$eval('[data-template-trigger]', el => getComputedStyle(el).animationName), 'none', 'reduced motion disables rainbow animation');
  assert.ok(await mobileGallery.$eval('.template-trigger-previews', el => el.getBoundingClientRect().width > 0), 'mobile still shows template previews');
  await mobileGallery.click('[data-template-trigger]');
  await mobileGallery.waitForSelector('dialog[data-template-gallery][open]');
  assert.equal(await mobileGallery.$eval('[data-template-gallery]', el => getComputedStyle(el).animationName), 'none', 'reduced motion disables dialog opening animation');
  const mobileGalleryHeight = await mobileGallery.$eval('[data-template-gallery]', el => el.getBoundingClientRect().height);
  assert.equal(await mobileGallery.evaluate(() => document.documentElement.scrollWidth), 360, 'mobile template gallery does not overflow');
  assert.ok(await mobileGallery.$eval('dialog[data-template-gallery]', el => el.getBoundingClientRect().right <= innerWidth));
  await mobileGallery.click('[data-template-filter="9:16"]');
  assert.ok(Math.abs((await mobileGallery.$eval('[data-template-gallery]', el => el.getBoundingClientRect().height)) - mobileGalleryHeight) < 1, 'mobile gallery height remains fixed');
  await mobileGallery.$eval('[data-template-gallery] article img', img => img.decode());
  const mobilePortrait = await mobileGallery.$eval('[data-template-gallery] article img', img => {
    const r = img.getBoundingClientRect();
    return Math.min(r.width, r.height * img.naturalWidth / img.naturalHeight);
  });
  assert.ok(mobilePortrait >= 100, `portrait thumbnail remains legible on mobile: ${mobilePortrait}px`);
  await mobileGallery.close();

  const responsive = await openStudioPage(browser, base, { width: 320, height: 844, deviceScaleFactor: 1 });
  for (const width of [320, 390, 768, 1024, 1280]) {
    await responsive.setViewport({ width, height: 844, deviceScaleFactor: 1 });
    await paint(responsive);
    assert.ok(await responsive.evaluate(() => document.documentElement.scrollWidth) <= width, `no horizontal overflow at ${width}px`);
    assert.ok(await responsive.$eval('[data-template-trigger]', el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 0; }), `template entry fits at ${width}px`);
  }
  await responsive.close();

  const mobileEdit = await openStudioPage(browser, base, { width: 360, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await mobileEdit.click('[data-elements-tab]');
  await mobileEdit.click('[aria-label="Add another text"]');
  await mobileEdit.waitForSelector('[aria-label="Text content"]');
  await mobileEdit.$eval('[data-element-section="text"]', el => el.click());
  await mobileEdit.click('[aria-label="Edit text"]');
  await mobileEdit.waitForSelector('[aria-label="Text content"]');
  await paint(mobileEdit);
  assert.ok(await mobileEdit.$eval('[aria-label="Text content"]', el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && document.activeElement === el; }), 'mobile Edit on canvas brings focused editor into view');
  await mobileEdit.close();

  // 9. Desktop 1440x900 isolation check
  const desktop = await openStudioPage(browser, base, { width: 1440, height: 900, deviceScaleFactor: 1 });
  const desktopInfo = await desktop.evaluate(() => ({
    mobileSheetAttr: document.querySelector('aside.studio-inspector')?.getAttribute('data-mobile-sheet'),
    sheetHeaderCount: document.querySelectorAll('.mobile-sheet-header').length,
    closeTitleCount: document.querySelectorAll('button[title="Close"]').length,
    toolbarVisible: (document.querySelector('[data-canvas-toolbar]')?.getClientRects().length ?? 0) > 0,
    proVisible: (document.querySelector('.pro-upgrade-button')?.getClientRects().length ?? 0) > 0,
    deviceStylesOpen: document.querySelector('[data-device-styles]')?.open,
    anglesOpen: document.querySelector('[data-3d-angles]')?.open,
  }));
  assert.equal(desktopInfo.mobileSheetAttr, null);
  assert.equal(desktopInfo.sheetHeaderCount, 0);
  assert.equal(desktopInfo.closeTitleCount, 0);
  assert.equal(desktopInfo.toolbarVisible, true);
  assert.equal(desktopInfo.proVisible, true);
  assert.equal(desktopInfo.deviceStylesOpen, false);
  assert.equal(desktopInfo.anglesOpen, true);
  await desktop.close();
});
