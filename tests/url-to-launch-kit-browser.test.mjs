import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchBrowser, clickButton, revealInspectorControl } from './helpers/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function continueOrStubExternalFont(req) {
  const url = new URL(req.url());
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    await req.respond({ status: 200, contentType: 'text/css', body: '' });
    return;
  }
  await req.continue();
}

const SAMPLE_PNG_1X1 = `data:image/png;base64,${(
  await sharp({
    create: { width: 120, height: 80, channels: 4, background: { r: 79, g: 70, b: 229, alpha: 1 } },
  })
    .png()
    .toBuffer()
).toString('base64')}`;

async function serveBuild(t) {
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      let file = path.resolve(root, 'dist', pathname === '/' ? 'index.html' : '.' + pathname);
      if (pathname !== '/' && pathname.endsWith('/')) {
        file = path.join(file, 'index.html');
      }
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
        '.mp4': 'video/mp4',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
      };
      const contentType = types[path.extname(file)] || 'application/octet-stream';
      const range = req.headers.range;
      if (range && range.startsWith('bytes=')) {
        const [startRaw, endRaw] = range.slice(6).split('-');
        const start = Number(startRaw) || 0;
        const end = endRaw ? Math.min(Number(endRaw), bytes.length - 1) : bytes.length - 1;
        res.writeHead(206, {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
          'Content-Length': String(end - start + 1),
        });
        res.end(bytes.subarray(start, end + 1));
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(bytes.length),
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}/?editor=1`;
}

function extractZipEntryNames(rawBytes) {
  const buf = Buffer.from(rawBytes);
  const names = [];
  let offset = 0;
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    names.push(buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8'));
    offset = offset + 30 + nameLen + extraLen + compSize;
  }
  return names;
}

test('From URL flow: Draft-before-Commit, Website hero badge, 1-step Undo, CJK/DE/long-copy Indie Launch ZIP export, Cancel, Conflict, Degraded & Error isolation', async t => {
  const base = await serveBuild(t);
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1 });
  const errors = [];
  const telemetryEvents = [];
  page.on('pageerror', err => errors.push(err.message));

  let captureHandler = async req => {
    const body = JSON.parse(req.postData() || '{}');
    await req.respond({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        status: 'ready',
        hostname: new URL(body.url).hostname,
        screenshotDataUrl: SAMPLE_PNG_1X1,
        screenshotLabel: 'Website hero',
        headline: 'Turn daily habits into playable quests',
        headlineSource: 'From <h1>',
        description: 'Build lasting routines with bite-sized daily quests and streak shields.',
        descriptionSource: 'From hero subtitle',
        brandName: 'HabitQuests',
        extractor: 'rules',
        quota: { userUsed: 1, userLimit: 3, userRemaining: 2, dailyUsed: 1, dailyLimit: 50 },
      }),
    });
  };

  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    localStorage.setItem('devsnapkit_license_key', 'DSK-AAAA-BBBB-CCCC');
    localStorage.setItem('devsnapkit_pro_unlocked', 'true');
    // Stub explicit Turnstile widget so offline browser tests do not hit challenges.cloudflare.com
    window.__turnstileRenderOpts = [];
    window.turnstile = {
      render(_el, opts) {
        window.__turnstileRenderOpts.push({ appearance: opts.appearance, theme: opts.theme });
        setTimeout(() => opts.callback?.('XXXX.DUMMY.TOKEN.XXXX'), 20);
        return 'mock-widget';
      },
      reset() {},
      remove() {},
    };
    window.__sentBeacons = [];
    const origSendBeacon = navigator.sendBeacon?.bind(navigator);
    navigator.sendBeacon = function (beaconUrl, data) {
      if (typeof beaconUrl === 'string' && beaconUrl.includes('/api/telemetry/event') && data instanceof Blob) {
        data.text().then(txt => {
          try { window.__sentBeacons.push(JSON.parse(txt)); } catch {}
        });
        return true;
      }
      return origSendBeacon ? origSendBeacon(beaconUrl, data) : true;
    };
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
        const dl = { name: this.download, size: 0, bytes: [] };
        window.__capturedDownloads.push(dl);
        if (blob) {
          blob.arrayBuffer().then(buf => {
            dl.size = buf.byteLength;
            dl.bytes = Array.from(new Uint8Array(buf));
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
    if (url.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowedDomains: ['devsnapkit.com', 'habitquests.org', 'launchtraceqa.com', 'routaroo.org'],
          defaultPerUserLimit: 3,
          inviteRequired: true,
        }),
      });
      return;
    }
    if (url.pathname === '/api/url-to-kit') {
      await captureHandler(req);
      return;
    }
    if (url.pathname === '/api/verify-license') {
      await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ valid: true, tier: 'pro_lifetime' }) });
      return;
    }
    if (url.pathname === '/api/telemetry/event') {
      try {
        telemetryEvents.push(JSON.parse(req.postData() || '{}'));
      } catch {}
      await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-from-url-trigger]');

  // Capture initial headline count / canvas baseline
  const beforeLayers = await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent));
  assert.equal(beforeLayers.length, 0);

  // 1. Happy path: open AI Launch from URL as Pro (no Turnstile rendered), switch briefly to invite code to verify silent interaction-only Turnstile, switch back to Pro, submit
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');
  assert.equal(await page.$('[data-url-kit-turnstile]'), null, 'Pro users must not render Turnstile widget');
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[data-url-kit-modal] button')].find(b => b.textContent?.includes('Use invite code'));
    btn?.click();
  });
  await page.waitForSelector('[data-url-kit-turnstile]');
  await new Promise(r => setTimeout(r, 40));
  const renderOpts = await page.evaluate(() => window.__turnstileRenderOpts || []);
  assert.equal(renderOpts.at(-1)?.appearance, 'interaction-only', 'Non-Pro users must use interaction-only silent Turnstile');
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[data-url-kit-modal] button')].find(b => b.textContent?.includes('Use Pro license instead'));
    btn?.click();
  });
  await page.waitForFunction(() => !document.querySelector('[data-url-kit-turnstile]'));
  await page.type('[data-url-kit-input]', 'https://habitquests.org/');
  await page.click('[data-url-kit-submit]');
  await page.waitForSelector('[data-url-kit-preview]');

  assert.equal(await page.$eval('[data-url-kit-hero-badge]', el => el.textContent?.includes('Website hero')), true);
  assert.equal(await page.$eval('[data-url-kit-headline-source]', el => el.textContent?.trim()), 'From <h1>');
  assert.equal(await page.$eval('[data-url-kit-description-source]', el => el.textContent?.trim()), 'From hero subtitle');

  // Verify canvas was NOT modified before clicking Apply
  assert.equal((await page.$$('[data-canvas-text]')).length, 0);

  await page.click('[data-url-kit-apply]');
  await page.waitForSelector('[data-url-kit-hero-notice]');
  assert.equal(await page.$('[data-text-layout-errors]'), null);
  const appliedTexts = await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()));
  assert.ok(appliedTexts.includes('Turn daily habits into playable quests'));
  assert.ok(!appliedTexts.includes('Meet your product.'));
  assert.ok(!appliedTexts.includes('One place to make it happen.'));

  // 1-step Ctrl+Z restores original canvas cleanly
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  await page.waitForFunction(() => document.querySelectorAll('[data-canvas-text]').length === 0);

  // 2. Test CJK (zh-CN), German long words, and long copy multi-canvas Indie Launch ZIP export (PH, X, LinkedIn, OG)
  const multilingualSamples = [
    {
      name: 'zh-CN',
      headline: '把日常习惯变成可完成的轻量每日任务',
      description: '为独立开发者打造的任务化习惯追踪工具：用轻量每日任务与专注计时器推进每日节奏。',
    },
    {
      name: 'de-long-words',
      headline: 'Benutzerfreundlichkeitsanalyse für tägliche Routinen',
      description: 'Strukturierte Geschäftsprozessautomatisierung für ruhige Tagesabläufe im Team.',
    },
    {
      name: 'long-copy',
      headline: 'Transform every sprawling morning intention and engineering sprint into playable daily quests',
      description: 'Coordinate morning routines, deep work timers, and weekly milestone reviews in one calm browser workspace for solo founders.',
    },
  ];

  for (const sample of multilingualSamples) {
    captureHandler = async req => {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          hostname: 'habitquests.org',
          screenshotDataUrl: SAMPLE_PNG_1X1,
          screenshotLabel: 'Website hero',
          headline: sample.headline,
          headlineSource: 'From <h1>',
          description: sample.description,
          descriptionSource: 'From hero subtitle',
          brandName: 'HabitQuests',
          extractor: 'rules',
        }),
      });
    };
    await page.click('[data-from-url-trigger]');
    await page.waitForSelector('[data-url-kit-input]');
    await page.type('[data-url-kit-input]', 'https://habitquests.org/eval/cjk-zh/');
    await new Promise(r => setTimeout(r, 50));
    await page.click('[data-url-kit-submit]');
    await page.waitForSelector('[data-url-kit-preview]');
    await page.click('[data-url-kit-apply]');
    await page.waitForSelector('[data-url-kit-hero-notice]');
    assert.equal(await page.$('[data-text-layout-errors]'), null, `${sample.name} must have zero text layout errors`);

    await page.evaluate(() => {
      const tab = [...document.querySelectorAll('aside button')].find(b => b.textContent?.trim() === 'Export');
      tab?.click();
    });
    await page.waitForSelector('[data-launch-pack-preset="indie-launch"]');
    await page.click('[data-launch-pack-preset="indie-launch"]');
    await page.click('[data-export-scale="1"]');

    const prevCount = await page.evaluate(() => window.__capturedDownloads.length);
    await page.click('[data-launch-pack-zip]');
    await page.waitForFunction(
      prev => (window.__capturedDownloads.length > prev && window.__capturedDownloads[prev].size > 500) || Boolean(document.querySelector('[data-text-export-error]')),
      { timeout: 45000 },
      prevCount
    );
    const exportErr = await page.$eval('[data-text-export-error]', el => el.textContent).catch(() => null);
    assert.equal(exportErr, null, `${sample.name} Indie Launch ZIP export failed: ${exportErr}`);
    const rawBytes = await page.evaluate(idx => window.__capturedDownloads[idx].bytes, prevCount);
    const names = extractZipEntryNames(rawBytes);
    assert.deepEqual(names, [
      '01-product-hunt-1270x760.png',
      '02-x-post-1600x900.png',
      '03-linkedin-1200x627.png',
      '04-og-1200x630.png',
    ]);
  }

  // 3. Cancel button aborts capture and discards late response without altering canvas
  const headlineBeforeCancel = await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()));
  let resolveSlowCapture;
  captureHandler = async req => {
    await new Promise(r => { resolveSlowCapture = () => req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'ready', hostname: 'habitquests.org', screenshotDataUrl: SAMPLE_PNG_1X1, screenshotLabel: 'Website hero', headline: 'LATE RESPONSE SHOULD NOT APPLY', headlineSource: 'From <h1>', description: '', descriptionSource: 'None', brandName: 'HabitQuests', extractor: 'rules' }) }); });
  };
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');
  await page.type('[data-url-kit-input]', 'https://habitquests.org/eval/slow');
  await new Promise(r => setTimeout(r, 50));
  await page.click('[data-url-kit-submit]');
  await page.waitForSelector('[data-url-kit-cancel]');
  await page.click('[data-url-kit-cancel]');
  await page.waitForSelector('[data-url-kit-input]');
  resolveSlowCapture?.();
  await new Promise(r => setTimeout(r, 80));
  await page.click('[data-url-kit-modal] [data-modal-close]');
  const headlineAfterCancel = await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()));
  assert.deepEqual(headlineAfterCancel, headlineBeforeCancel);

  // 4. Degraded text-only draft renders dropzone placeholder instead of blank/error image
  captureHandler = async req => {
    await req.respond({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        status: 'degraded',
        degradedReason: 'Timed out rendering viewport.',
        hostname: 'habitquests.org',
        screenshotDataUrl: null,
        screenshotLabel: 'Website hero',
        headline: 'Verified degraded text draft',
        headlineSource: 'From <h1>',
        description: 'Copy remained valid after render timeout.',
        descriptionSource: 'From <meta description>',
        brandName: 'HabitQuests',
        extractor: 'rules',
      }),
    });
  };
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');
  await page.type('[data-url-kit-input]', 'https://habitquests.org/eval/slow-render');
  await new Promise(r => setTimeout(r, 50));
  await page.click('[data-url-kit-submit]');
  await page.waitForSelector('[data-url-kit-degraded-banner]');
  await page.click('[data-url-kit-apply]');
  await page.waitForSelector('[data-empty-main-slot]');

  // 5. Blocked/quota error keeps canvas untouched and offers local upload recovery
  captureHandler = async req => {
    await req.respond({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, code: 'login_or_challenge_wall', error: 'Login wall detected.' }),
    });
  };
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');
  await page.type('[data-url-kit-input]', 'https://habitquests.org/eval/login-wall');
  await new Promise(r => setTimeout(r, 50));
  await page.click('[data-url-kit-submit]');
  await page.waitForSelector('[data-url-kit-upload-fallback]');
  await page.click('[data-url-kit-modal] [data-modal-close]');
  assert.ok((await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()))).includes('Verified degraded text draft'));

  // 6. Conflict protection when canvas mutates mid-capture (real ClipboardEvent image paste while loading)
  captureHandler = async req => {
    await new Promise(r => setTimeout(r, 350));
    await req.respond({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        status: 'ready',
        hostname: 'habitquests.org',
        screenshotDataUrl: SAMPLE_PNG_1X1,
        screenshotLabel: 'Website hero',
        headline: 'Conflict-checked draft',
        headlineSource: 'From <h1>',
        description: 'Prompt user before overwriting edited canvas.',
        descriptionSource: 'From hero subtitle',
        brandName: 'HabitQuests',
        extractor: 'rules',
      }),
    });
  };
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');
  await page.type('[data-url-kit-input]', 'https://habitquests.org/');
  await new Promise(r => setTimeout(r, 50));
  await page.click('[data-url-kit-submit]');
  await page.waitForSelector('[data-url-kit-loading]');
  await page.evaluate(dataUrl => {
    const b64 = dataUrl.split(',')[1];
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'mid-capture.png', { type: 'image/png' }));
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true });
    window.dispatchEvent(ev);
  }, SAMPLE_PNG_1X1);
  await page.waitForSelector('[data-url-kit-conflict-warning]');
  await page.click('[data-url-kit-keep]');
  assert.ok(!(await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()))).includes('Conflict-checked draft'));

  // 7. Verify zero URL/copy/key leaks in browser location or telemetry events
  assert.equal(page.url(), base);
  await new Promise(r => setTimeout(r, 80));
  const beaconEvents = await page.evaluate(() => window.__sentBeacons || []);
  const allTelemetry = [...telemetryEvents, ...beaconEvents];
  const urlKitTelemetry = allTelemetry.filter(ev => String(ev.event || '').startsWith('url_kit_'));
  assert.ok(urlKitTelemetry.length >= 3, `Expected >= 3 url_kit_* telemetry events, got ${urlKitTelemetry.length}`);
  const rawTel = JSON.stringify(urlKitTelemetry);
  assert.equal(rawTel.includes('habitquests.org'), false);
  assert.equal(rawTel.includes('DSK-AAAA'), false);
  assert.equal(rawTel.includes('Turn daily habits'), false);

  assert.deepEqual(errors, []);
  await page.close();

  // Verify open Free 3-capture trial flow (no Pro key, inviteRequired: false) + Upgrade to Pro CTA on quota_exceeded
  const freeCtx = await browser.createBrowserContext();
  const freePage = await freeCtx.newPage();
  await freePage.setViewport({ width: 1440, height: 900 });
  await freePage.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    window.turnstile = {
      render(_el, opts) {
        setTimeout(() => opts.callback?.('XXXX.DUMMY.TOKEN.XXXX'), 15);
        return 'mock-free-widget';
      },
      reset() {},
      remove() {},
    };
  });
  const freePageErrors = [];
  freePage.on('pageerror', err => freePageErrors.push(err.message));
  await freePage.setRequestInterception(true);
  freePage.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowAnyPublicDomain: true,
          allowedDomains: [],
          defaultPerUserLimit: 3,
          freeTrialLimit: 3,
          proDailyLimit: 20,
          inviteRequired: false,
        }),
      });
      return;
    }
    if (u.pathname === '/api/url-to-kit' && req.method() === 'POST') {
      await req.respond({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          code: 'quota_exceeded',
          error: 'All 3 free AI captures have been used. Upgrade to Pro for 20 daily AI captures with no verification.',
          quota: { userUsed: 3, userLimit: 3, userRemaining: 0, dailyUsed: 3, dailyLimit: 50, tier: 'free', period: 'total' },
        }),
      });
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await freePage.goto(base, { waitUntil: 'networkidle0' });
  await freePage.waitForSelector('[data-from-url-trigger]');
  await freePage.click('[data-from-url-trigger]');
  await freePage.waitForSelector('[data-url-kit-input]');
  assert.equal(await freePage.$('[data-url-kit-invite]'), null, 'Free trial must not force invite code input');
  assert.ok(await freePage.$('[data-url-kit-turnstile]'), 'Free trial keeps silent Turnstile');
  await freePage.type('[data-url-kit-input]', 'https://spotfight.live/');
  await freePage.click('[data-url-kit-submit]');
  await freePage.waitForSelector('[data-url-kit-upgrade-pro]');
  assert.deepEqual(freePageErrors, []);
  await freeCtx.close();
});

test('Landing Page direct URL entry reveals when enabled, strips from_url after redirect, opens modal pre-filled, and applies Bold Split & Paper OG templates cleanly', async t => {
  const baseWithRoot = (await serveBuild(t)).replace('/?editor=1', '/');
  const browser = await launchBrowser();
  t.after(() => browser.close());

  // 1. When URL-to-Kit config returns disabled (or 404), landing form remains hidden
  const disabledPage = await browser.newPage();
  await disabledPage.setRequestInterception(true);
  disabledPage.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({ status: 404, contentType: 'application/json', body: '{"error":"Not found"}' });
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });
  await disabledPage.goto(baseWithRoot, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 150));
  const hiddenWhenDisabled = await disabledPage.$eval('#landing-url-kit-form', el => el.hidden);
  assert.equal(hiddenWhenDisabled, true);
  await disabledPage.close();

  // 2. When enabled, landing form reveals, submits to /?editor=1&from_url=..., strips query param, pre-fills modal, and renders Bold Split + Paper OG cleanly
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    localStorage.setItem('devsnapkit_license_key', 'DSK-AAAA-BBBB-CCCC');
    localStorage.setItem('devsnapkit_pro_unlocked', 'true');
    window.turnstile = {
      render(_el, opts) {
        setTimeout(() => opts.callback?.('XXXX.DUMMY.TOKEN.XXXX'), 20);
        return 'mock-widget';
      },
      reset() {},
      remove() {},
    };
  });

  await page.setRequestInterception(true);
  const landingPostedPayloads = [];
  page.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowAnyPublicDomain: true,
          allowedDomains: [],
          defaultPerUserLimit: 3,
          inviteRequired: true,
        }),
      });
      return;
    }
    if (u.pathname === '/api/url-to-kit') {
      if (req.method() === 'POST') {
        landingPostedPayloads.push(JSON.parse(req.postData() || '{}'));
      }
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          hostname: 'spotfight.live',
          screenshotDataUrl: SAMPLE_PNG_1X1,
          secondaryScreenshotDataUrl: SAMPLE_PNG_1X1,
          screenshotLabel: 'Website hero',
          headline: 'Pay more. Stand higher.',
          highlightPhrase: 'Stand higher.',
          headlineSource: 'From <h1>',
          description: 'Your rank is exactly what you paid.',
          descriptionSource: 'From hero subtitle',
          eyebrow: 'THE PAY-TO-RANK BOARD',
          ctaText: 'Launch Campaign',
          topBadge: 'LEADERBOARD',
          brandTheme: { accentColor: '#0e6b4a', backgroundColor: '#ffffff', surfaceMode: 'light' },
          brandName: 'spotfight',
          extractor: 'gemini-4-hydrogen',
        }),
      });
      return;
    }
    if (u.pathname === '/api/verify-license') {
      await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ valid: true, tier: 'pro_lifetime' }) });
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await page.goto(baseWithRoot, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => {
    const f = document.getElementById('landing-url-kit-form');
    return Boolean(f && !f.hidden);
  });
  assert.ok(await page.$('#landing-hero-video'), 'Homepage hero renders demo video');
  assert.equal(await page.$('.studio-cta'), null, 'Homepage must not render bottom-right studio popup');

  await page.type('#landing-url-kit-input', 'spotfight.live');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.click('#landing-url-kit-form button[type="submit"]'),
  ]);

  await page.waitForSelector('[data-url-kit-modal]');
  assert.equal(page.url().includes('from_url'), false);

  // Auto-starts capture without requiring a second click on Capture draft
  await page.waitForSelector('[data-url-kit-preview]');
  assert.equal(landingPostedPayloads.length, 1);
  assert.equal(landingPostedPayloads[0].url, 'https://spotfight.live/');
  assert.equal(landingPostedPayloads[0].licenseKey, 'DSK-AAAA-BBBB-CCCC');

  // Verify two-column desktop split keeps preview left of headline and Apply button visible with zero scrolling at 1440x900
  const modalLayout = await page.evaluate(() => {
    const preview = document.querySelector('[data-url-kit-visual-preview]')?.getBoundingClientRect();
    const headline = document.querySelector('[data-url-kit-headline-input]')?.getBoundingClientRect();
    const applyBtn = document.querySelector('[data-url-kit-apply]')?.getBoundingClientRect();
    return {
      previewRight: preview ? preview.right : 0,
      headlineLeft: headline ? headline.left : 0,
      applyBottom: applyBtn ? applyBtn.bottom : Infinity,
      applyTop: applyBtn ? applyBtn.top : -1,
    };
  });
  assert.ok(modalLayout.previewRight < modalLayout.headlineLeft, `Expected left/right two-column modal layout: ${JSON.stringify(modalLayout)}`);
  assert.ok(modalLayout.applyTop >= 0 && modalLayout.applyBottom <= 900, `Expected Apply button visible without scrolling at 1440x900: ${JSON.stringify(modalLayout)}`);

  for (const styleId of ['spotlight', 'paper']) {
    await page.waitForSelector(`[data-url-kit-style="${styleId}"]`);
  }

  // Test Bold Split (feature-spotlight)
  await page.click('[data-url-kit-style="spotlight"]');
  await page.click('[data-url-kit-apply]');
  await page.waitForSelector('[data-url-kit-hero-notice]');
  assert.equal(await page.$('[data-text-layout-errors]'), null);
  const spotlightTexts = await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()));
  assert.ok(spotlightTexts.includes('Pay more. Stand higher.'));

  // Test lossless in-canvas layout switcher (switches without re-fetching /api/url-to-kit)
  let postSwitchCaptureCalled = false;
  page.on('request', req => {
    if (new URL(req.url()).pathname === '/api/url-to-kit') postSwitchCaptureCalled = true;
  });
  await page.waitForSelector('[data-url-kit-canvas-style="minimal"]');
  await page.click('[data-url-kit-canvas-style="minimal"]');
  await page.waitForFunction(() => {
    const els = [...document.querySelectorAll('[data-canvas-text]')];
    return els.some(e => e.textContent?.includes('Pay more.')) && getComputedStyle(els[1]).textAlign === 'center';
  }).catch(() => {});
  assert.equal(await page.$('[data-text-layout-errors]'), null);

  await page.click('[data-url-kit-canvas-style="dark"]');
  await page.waitForSelector('[data-url-kit-hero-notice]');
  assert.equal(await page.$('[data-text-layout-errors]'), null);
  assert.equal(postSwitchCaptureCalled, false);
  // Secondary detail image must survive hopping through single-slot Center Stage into Dark Stage
  const hasSecondaryInInspector = await page.evaluate(() => (document.body.innerText || '').includes('spotfight.live-detail.jpg'));
  assert.equal(hasSecondaryInInspector, true);

  // Test 1-step Undo restores previous switched template cleanly
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  await page.waitForSelector('[data-url-kit-hero-notice]');

  // Test Duo Grid (calm-split via paper slot)
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');
  await page.type('[data-url-kit-input]', 'https://spotfight.live/');
  await new Promise(r => setTimeout(r, 60));
  await page.click('[data-url-kit-submit]');
  await page.waitForSelector('[data-url-kit-style="paper"]');
  await page.click('[data-url-kit-style="paper"]');
  await page.click('[data-url-kit-apply]');
  await page.waitForSelector('[data-url-kit-hero-notice]');
  assert.equal(await page.$('[data-text-layout-errors]'), null);
  const paperTexts = await page.$$eval('[data-canvas-text]', els => els.map(e => e.textContent?.trim()));
  assert.ok(paperTexts.includes('Pay more. Stand higher.'));

  assert.deepEqual(errors, []);
  await page.close();
});

test('QA P1 & P2 regressions: Editorial OG 1200x630 exports cleanly without overlap, deliberate overlap blocks export, bare domain submits, and slow Turnstile recovers', async t => {
  const base = await serveBuild(t);
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  const postedPayloads = [];
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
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
        const dl = { name: this.download, size: 0, base64: '' };
        window.__capturedDownloads.push(dl);
        if (blob) {
          blob.arrayBuffer().then(buf => {
            const bytes = new Uint8Array(buf);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            dl.size = buf.byteLength;
            dl.base64 = btoa(bin);
          });
        }
        return;
      }
      return origClick.apply(this, arguments);
    };

    let renderCount = 0;
    window.turnstile = {
      render(_el, opts) {
        renderCount += 1;
        if (renderCount === 1) {
          // Simulate failed / blocked first Turnstile attempt so user gets explicit Retry UI
          setTimeout(() => opts['error-callback']?.(), 40);
        } else {
          setTimeout(() => opts.callback?.('XXXX.RECOVERED.TOKEN.XXXX'), 40);
        }
        return `mock-widget-${renderCount}`;
      },
      reset() {},
      remove() {},
    };
  });

  await page.setRequestInterception(true);
  page.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowAnyPublicDomain: true,
          allowedDomains: [],
          defaultPerUserLimit: 3,
          freeTrialLimit: 3,
          proDailyLimit: 20,
          inviteRequired: false,
        }),
      });
      return;
    }
    if (u.pathname === '/api/url-to-kit' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      postedPayloads.push(body);
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          hostname: new URL(body.url).hostname,
          screenshotDataUrl: SAMPLE_PNG_1X1,
          secondaryScreenshotDataUrl: null,
          screenshotLabel: 'Product UI preview',
          headline: 'Turn Screenshots into\nBeautiful Product Mockups',
          highlightPhrase: 'Product Mockups',
          headlineSource: 'From <h1>',
          description: 'Add device frames, duo layouts, and 3D angles directly in your browser. Fast, polished, with zero uploads.',
          descriptionSource: 'From hero subtitle',
          eyebrow: 'SCREENSHOT MOCKUP STUDIO',
          ctaText: 'Create Your First Mock',
          topBadge: 'IN-BROWSER STUDIO',
          highlights: ['Realistic device frames', '3D angles in one click', '100% in-browser'],
          brandTheme: { accentColor: '#0ea5e9', backgroundColor: '#ffffff', surfaceMode: 'light' },
          brandName: 'DevSnapKit',
          extractor: 'gemini-3.8-flash',
        }),
      });
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-from-url-trigger]');
  await page.click('[data-from-url-trigger]');
  await page.waitForSelector('[data-url-kit-input]');

  // Wait for first Turnstile error -> explicit Retry button appears (no misleading "check below" dead-end)
  await page.waitForSelector('[data-url-kit-turnstile-retry]');
  const retryText = await page.$eval('[data-url-kit-turnstile-retry]', el => el.textContent || '');
  assert.match(retryText, /Retry verification/);

  // Enter bare domain WITHOUT https:// and click Retry verification, then submit
  await page.type('[data-url-kit-input]', 'devsnapkit.com');
  await page.click('[data-url-kit-turnstile-retry]');
  await new Promise(r => setTimeout(r, 80));
  await page.click('[data-url-kit-submit]');

  await page.waitForSelector('[data-url-kit-preview]');
  assert.equal(postedPayloads.length, 1);
  assert.equal(postedPayloads[0].url, 'https://devsnapkit.com/');
  assert.equal(postedPayloads[0].turnstileToken, 'XXXX.RECOVERED.TOKEN.XXXX');

  // Apply Editorial (brand)
  await page.click('[data-url-kit-style="brand"]');
  await page.click('[data-url-kit-apply]');
  await page.waitForSelector('[data-url-kit-hero-notice]');

  // Reproduce QA sequence: Product Hunt -> X -> Facebook / OG (1200x630)
  for (const preset of ['product-hunt', 'x-post', 'og']) {
    await page.click('[data-platform-size-trigger]');
    await page.waitForSelector(`[data-platform-option="${preset}"]`);
    await page.click(`[data-platform-option="${preset}"]`);
    await new Promise(r => setTimeout(r, 120));
  }
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1200 × 630'));

  // Switch Export sidebar and trigger 1x PNG download -> must pass inter-layer collision check & produce valid PNG
  await page.evaluate(() => {
    const tab = [...document.querySelectorAll('aside button')].find(b => b.textContent?.trim() === 'Export');
    tab?.click();
  });
  await page.click('[data-export-scale="1"]');
  const beforeDl = await page.evaluate(() => window.__capturedDownloads.length);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('aside button')].find(b => /Download 1x \(1200×630\)/.test(b.textContent || ''));
    btn?.click();
  });
  await page.waitForFunction(
    prev => window.__capturedDownloads.length > prev || Boolean(document.querySelector('[data-text-export-error]')),
    { timeout: 30000 },
    beforeDl
  );
  const ogExportErr = await page.$eval('[data-text-export-error]', el => el.textContent).catch(() => null);
  assert.equal(ogExportErr, null, `Editorial OG 1200x630 export should succeed cleanly: ${ogExportErr}`);
  const ogDl = await page.evaluate(idx => window.__capturedDownloads[idx], beforeDl);
  assert.ok(ogDl.size > 10000, `Expected real OG PNG export > 10KB, got ${ogDl.size}`);

  if (process.env.QA_OG_EVIDENCE_PATH && ogDl.base64) {
    await fs.mkdir(path.dirname(process.env.QA_OG_EVIDENCE_PATH), { recursive: true });
    await fs.writeFile(process.env.QA_OG_EVIDENCE_PATH, Buffer.from(ogDl.base64, 'base64'));
  }

  // Verify the other 4 UrlKit layouts on OG (1200x630) also export 1x PNG cleanly with zero overlap errors
  for (const styleId of ['minimal', 'dark', 'spotlight', 'paper']) {
    await page.click(`[data-url-kit-canvas-style="${styleId}"]`);
    await new Promise(r => setTimeout(r, 120));
    await page.click('[data-platform-size-trigger]');
    await page.waitForSelector('[data-platform-option="og"]');
    await page.click('[data-platform-option="og"]');
    await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1200 × 630'));
    await page.click('[data-export-scale="1"]');
    const idx = await page.evaluate(() => window.__capturedDownloads.length);
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('aside button')].find(b => /Download 1x \(1200×630\)/.test(b.textContent || ''));
      btn?.click();
    });
    await page.waitForFunction(
      prev => window.__capturedDownloads.length > prev || Boolean(document.querySelector('[data-text-export-error]')),
      { timeout: 30000 },
      idx
    );
    const err = await page.$eval('[data-text-export-error]', el => el.textContent).catch(() => null);
    assert.equal(err, null, `Expected ${styleId} at OG 1200x630 to export without overlap error: ${err}`);
  }

  // Verify deliberate overlap (moving a text layer onto CTA button) triggers Export blocked
  await page.click('[data-url-kit-canvas-style="brand"]');
  await new Promise(r => setTimeout(r, 120));
  await page.click('[data-platform-size-trigger]');
  await page.waitForSelector('[data-platform-option="og"]');
  await page.click('[data-platform-option="og"]');
  await page.waitForFunction(() => document.querySelector('[data-platform-size-trigger]')?.textContent?.includes('1200 × 630'));
  const targetCoords = await page.evaluate(() => {
    const cta = document.querySelector('[data-composition-object="cta"]');
    const canvas = document.querySelector('#studio-canvas');
    if (!cta || !canvas) return null;
    const cRect = canvas.getBoundingClientRect();
    const bRect = cta.getBoundingClientRect();
    const scale = cRect.width / 1200;
    return {
      x: String(Math.round((bRect.left + bRect.width / 2 - cRect.left) / scale)),
      y: String(Math.round((bRect.top + bRect.height / 2 - cRect.top) / scale)),
    };
  });
  assert.ok(targetCoords, 'Expected CTA coordinates on canvas');
  await clickButton(page, 'Text');
  await page.waitForSelector('[aria-label="Current text"]');
  const creditId = await page.$$eval('[aria-label="Current text"] option', opts =>
    opts.find(o => /credit/i.test(o.value) || /Visual crafted/i.test(o.textContent || ''))?.value || ''
  );
  assert.ok(creditId, 'Expected credit text layer in Text selector');
  await page.select('[aria-label="Current text"]', creditId);
  for (const [label, val] of [['Text x', targetCoords.x], ['Text y', targetCoords.y]]) {
    const sel = `[data-canvas-text-controls] [aria-label="${label}"]`;
    await revealInspectorControl(page, sel);
    const inp = await page.$(sel);
    await inp.focus();
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type(val);
    await page.keyboard.press('Enter');
  }
  await clickButton(page, 'Export');
  await page.click('[data-export-scale="1"]');
  await new Promise(r => setTimeout(r, 100));
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('aside button')].find(b => /Download 1x \(1200×630\)/.test(b.textContent || ''));
    btn?.click();
  });
  await page.waitForFunction(
    () => [...document.querySelectorAll('[role="alert"]')].some(n => /Export blocked/.test(n.textContent || '') && /overlaps/i.test(n.textContent || '')),
    { timeout: 15000 }
  );

  assert.deepEqual(errors, []);
  await context.close();
});

test('Landing Page cold-traffic anonymous URL submission auto-captures after silent Turnstile and cancel does not loop', async t => {
  const baseWithRoot = (await serveBuild(t)).replace('/?editor=1', '/');
  const browser = await launchBrowser();
  t.after(() => browser.close());

  // 1. Anonymous visitor (no Pro license) submits URL on homepage -> Turnstile completes silently -> auto-captures to preview with zero extra click
  const anonCtx = await browser.createBrowserContext();
  const anonPage = await anonCtx.newPage();
  const anonErrors = [];
  anonPage.on('pageerror', err => anonErrors.push(err.message));
  await anonPage.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    window.turnstile = {
      render(_el, opts) {
        setTimeout(() => opts.callback?.('XXXX.ANON.TOKEN.XXXX'), 25);
        return 'mock-anon-widget';
      },
      reset() {},
      remove() {},
    };
  });
  const anonPayloads = [];
  await anonPage.setRequestInterception(true);
  anonPage.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowAnyPublicDomain: true,
          allowedDomains: [],
          defaultPerUserLimit: 3,
          freeTrialLimit: 3,
          proDailyLimit: 20,
          inviteRequired: false,
        }),
      });
      return;
    }
    if (u.pathname === '/api/url-to-kit' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      anonPayloads.push(body);
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          hostname: 'spotfight.live',
          screenshotDataUrl: SAMPLE_PNG_1X1,
          secondaryScreenshotDataUrl: null,
          screenshotLabel: 'Website hero',
          headline: 'Pay more. Stand higher.',
          highlightPhrase: 'Stand higher.',
          headlineSource: 'From <h1>',
          description: 'Your rank is exactly what you paid.',
          descriptionSource: 'From hero subtitle',
          brandTheme: { accentColor: '#0e6b4a', backgroundColor: '#ffffff', surfaceMode: 'light' },
          brandName: 'spotfight',
          extractor: 'gemini-4-hydrogen',
        }),
      });
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await anonPage.goto(baseWithRoot, { waitUntil: 'networkidle0' });
  await anonPage.waitForFunction(() => {
    const f = document.getElementById('landing-url-kit-form');
    return Boolean(f && !f.hidden);
  });
  await anonPage.type('#landing-url-kit-input', 'spotfight.live');
  await Promise.all([
    anonPage.waitForNavigation({ waitUntil: 'networkidle0' }),
    anonPage.click('#landing-url-kit-form button[type="submit"]'),
  ]);

  await anonPage.waitForSelector('[data-url-kit-modal]');
  assert.equal(anonPage.url().includes('from_url'), false);
  await anonPage.waitForSelector('[data-url-kit-preview]');
  assert.equal(anonPayloads.length, 1);
  assert.equal(anonPayloads[0].url, 'https://spotfight.live/');
  assert.equal(anonPayloads[0].turnstileToken, 'XXXX.ANON.TOKEN.XXXX');
  assert.deepEqual(anonErrors, []);
  await anonCtx.close();

  // 2. Canceling an auto-started capture returns to input phase without re-triggering auto-capture
  const cancelCtx = await browser.createBrowserContext();
  const cancelPage = await cancelCtx.newPage();
  const cancelErrors = [];
  cancelPage.on('pageerror', err => cancelErrors.push(err.message));
  await cancelPage.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    window.turnstile = {
      render(_el, opts) {
        setTimeout(() => opts.callback?.('XXXX.CANCEL.TOKEN.XXXX'), 10);
        return 'mock-cancel-widget';
      },
      reset() {},
      remove() {},
    };
  });
  let cancelCaptureRequests = 0;
  let releasePendingCapture = null;
  await cancelPage.setRequestInterception(true);
  cancelPage.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowAnyPublicDomain: true,
          allowedDomains: [],
          defaultPerUserLimit: 3,
          inviteRequired: false,
        }),
      });
      return;
    }
    if (u.pathname === '/api/url-to-kit' && req.method() === 'POST') {
      cancelCaptureRequests += 1;
      await new Promise(resolve => {
        releasePendingCapture = resolve;
      });
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":false,"code":"aborted","error":"aborted"}' }).catch(() => {});
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await cancelPage.goto(baseWithRoot, { waitUntil: 'networkidle0' });
  await cancelPage.waitForFunction(() => {
    const f = document.getElementById('landing-url-kit-form');
    return Boolean(f && !f.hidden);
  });
  await cancelPage.type('#landing-url-kit-input', 'spotfight.live');
  await Promise.all([
    cancelPage.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    cancelPage.click('#landing-url-kit-form button[type="submit"]'),
  ]);

  await cancelPage.waitForSelector('[data-url-kit-cancel]');
  await cancelPage.click('[data-url-kit-cancel]');
  await cancelPage.waitForSelector('[data-url-kit-input]');
  assert.equal(await cancelPage.$eval('[data-url-kit-input]', el => el.value), 'https://spotfight.live/');
  releasePendingCapture?.();
  await new Promise(r => setTimeout(r, 150));
  assert.equal(cancelCaptureRequests, 1);
  assert.deepEqual(cancelErrors, []);
  await cancelCtx.close();
});

test('Blue-ocean SEO landing page /url-to-launch-image/ reveals URL form and auto-captures directly to preview', async t => {
  const origin = (await serveBuild(t)).replace('/?editor=1', '');
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('devsnapkit_welcome_dismissed', 'true');
    localStorage.setItem('devsnapkit_welcome_seen', '1');
    window.turnstile = {
      render(_el, opts) {
        setTimeout(() => opts.callback?.('XXXX.SEO.TOKEN.XXXX'), 20);
        return 'mock-seo-widget';
      },
      reset() {},
      remove() {},
    };
  });

  const postedPayloads = [];
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const u = new URL(req.url());
    if (u.pathname === '/api/url-to-kit/config') {
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: true,
          turnstileSiteKey: '1x00000000000000000000AA',
          allowAnyPublicDomain: true,
          allowedDomains: [],
          defaultPerUserLimit: 3,
          freeTrialLimit: 3,
          proDailyLimit: 20,
          inviteRequired: false,
        }),
      });
      return;
    }
    if (u.pathname === '/api/url-to-kit' && req.method() === 'POST') {
      postedPayloads.push(JSON.parse(req.postData() || '{}'));
      await req.respond({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          hostname: 'spotfight.live',
          screenshotDataUrl: SAMPLE_PNG_1X1,
          secondaryScreenshotDataUrl: null,
          screenshotLabel: 'Website hero',
          headline: 'Pay more. Stand higher.',
          highlightPhrase: 'Stand higher.',
          headlineSource: 'From <h1>',
          description: 'Your rank is exactly what you paid.',
          descriptionSource: 'From hero subtitle',
          brandTheme: { accentColor: '#0e6b4a', backgroundColor: '#ffffff', surfaceMode: 'light' },
          brandName: 'spotfight',
          extractor: 'gemini-4-hydrogen',
        }),
      });
      return;
    }
    if (u.pathname.startsWith('/api/')) {
      await req.respond({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      return;
    }
    await continueOrStubExternalFont(req);
  });

  await page.goto(`${origin}/url-to-launch-image/`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => {
    const f = document.getElementById('landing-url-kit-form');
    return Boolean(f && !f.hidden);
  });

  await page.type('#landing-url-kit-input', 'spotfight.live');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.click('#landing-url-kit-form button[type="submit"]'),
  ]);

  await page.waitForSelector('[data-url-kit-modal]');
  assert.equal(page.url().includes('from_url'), false);
  await page.waitForSelector('[data-url-kit-preview]');
  assert.equal(postedPayloads.length, 1);
  assert.equal(postedPayloads[0].url, 'https://spotfight.live/');
  assert.equal(postedPayloads[0].turnstileToken, 'XXXX.SEO.TOKEN.XXXX');
  assert.deepEqual(errors, []);
  await context.close();
});
