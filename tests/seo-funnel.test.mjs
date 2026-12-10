import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const registry = require('../shared/i18n/locales.json');
function load(relative) {
  const file = new URL(relative, import.meta.url);
  const exports = {};
  const localRequire = name => name.startsWith('.') ? { default: require(fileURLToPath(new URL(name, file))) } : require(name);
  new Function('exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText)(exports, localRequire);
  return exports;
}
const { readSeoFunnel: read } = load('../functions/lib/seo-funnel.ts');
const entry = '/screenshot-beautifier/';
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE events (id INTEGER PRIMARY KEY, event_type TEXT, session_id TEXT, path TEXT, referrer TEXT, country TEXT, device_type TEXT, browser TEXT, metadata TEXT, created_at TEXT DEFAULT (datetime('now')))");
  const insert = db.prepare("INSERT INTO events(event_type, session_id, metadata, created_at) VALUES (?, ?, ?, datetime('now', ?))");
  const sequences = new Map();
  function event(session, name, age = '-10 minutes', options = {}) {
    const sequence = options.sequence ?? (sequences.get(session) || 0) + 1;
    sequences.set(session, Math.max(sequence, sequences.get(session) || 0));
    const meta = options.raw ?? JSON.stringify({ seo_entry: options.entry ?? entry, attribution_storage: options.storage ?? 'session', event_sequence: sequence, size: 1234, slot: 2 });
    insert.run(name, session, meta, age);
  }
  const binding = { prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, async run() { return db.prepare(sql).run(...args); }, async all() { return { results: db.prepare(sql).all(...args) }; } }; } };
  return { db, event, binding };
}

test('funnel deduplicates sessions and requires landing, editor, own-image upload, then export', async () => {
  const f = fixture();
  try {
    for (const type of ['seo_landing_view', 'seo_editor_open', 'upload_image', 'export_image', 'pro_modal_open', 'checkout_click']) {
      f.event('s_complete_1234', type); f.event('s_complete_1234', type);
    }
    for (const type of ['seo_landing_view', 'seo_editor_open', 'export_image']) f.event('s_incomplete_1234', type);
    f.event('s_wrong_order_1234', 'seo_editor_open', '-11 minutes');
    for (const type of ['seo_landing_view', 'upload_image', 'export_image']) f.event('s_wrong_order_1234', type);
    f.event('s_retry_upload_1234', 'seo_landing_view', '-12 minutes');
    f.event('s_retry_upload_1234', 'upload_image', '-11 minutes');
    f.event('s_retry_upload_1234', 'seo_editor_open', '-10 minutes');
    f.event('s_retry_upload_1234', 'upload_image', '-9 minutes');
    f.event('s_retry_upload_1234', 'copy_image', '-8 minutes');
    const result = await read(f.binding);
    assert.equal(result.available, true);
    assert.equal(result.windowDays, 30);
    const expected = [
      ...Object.keys(registry.seoEntryLabels).map(id => `/${id}/`),
      ...Object.keys(registry.locales).filter(locale => locale !== registry.defaultLocale)
        .flatMap(locale => registry.pairedPages.map(page => page.paths[locale]).filter(Boolean)),
    ];
    assert.equal(expected.length, 23);
    assert.deepEqual(result.rows.map(row => row.entry), expected);
    const row = result.rows.find(x => x.entry === entry);
    assert.deepEqual({ ...row, label: undefined }, { entry, label: undefined, landings: 4, editorOpens: 3, uploads: 2, exports: 2, proOpens: 1, checkoutClicks: 1 });
    assert.ok(row.exports <= row.uploads && row.uploads <= row.editorOpens && row.editorOpens <= row.landings);
  } finally { f.db.close(); }
});

test('invalid JSON, unrecognized entries, memory sessions, old events and events without a landing are excluded', async () => {
  const f = fixture();
  try {
    for (const [sid, options, age] of [
      ['s_memory_1234', { storage: 'memory' }, '-1 minute'],
      ['s_unknown_1234', { entry: '/admin/' }, '-1 minute'],
      ['s_json_1234', { raw: '{broken' }, '-1 minute'],
      ['s_old_1234', {}, '-31 days'],
    ]) for (const type of ['seo_landing_view', 'seo_editor_open', 'upload_image', 'export_image']) f.event(sid, type, age, options);
    f.event('s_no_landing_1234', 'export_image');
    f.event('s_og_valid_1234', 'seo_landing_view', '-1 minute', { entry: '/og-image-generator/' });
    const result = await read(f.binding);
    assert.equal(result.rows.find(x => x.entry === entry).landings, 0);
    assert.equal(result.rows.find(x => x.entry === '/og-image-generator/').landings, 1);
    assert.equal(result.rows.find(x => x.entry === '/og-image-generator/').editorOpens, 0);
  } finally { f.db.close(); }
});

test('missing or failing D1 is reported as unavailable, not a successful empty report', async () => {
  assert.equal((await read()).available, false);
  assert.equal((await read({ prepare() { throw Error('not available'); } })).available, false);
});

test('network arrival order does not erase a valid client journey', async () => {
  const f = fixture();
  try {
    for (const [name, sequence] of [['export_image', 4], ['upload_image', 3], ['seo_editor_open', 2], ['seo_landing_view', 1]]) {
      f.event('s_reordered_1234', name, '-1 minute', { sequence });
    }
    const row = (await read(f.binding)).rows.find(x => x.entry === entry);
    assert.equal(row.editorOpens, 1); assert.equal(row.uploads, 1); assert.equal(row.exports, 1);
  } finally { f.db.close(); }
});

test('a real secondary-image upload also completes the upload stage', async () => {
  const f = fixture();
  try {
    for (const name of ['seo_landing_view', 'seo_editor_open', 'media_slot_replace', 'export_image']) f.event('s_secondary_1234', name);
    const row = (await read(f.binding)).rows.find(x => x.entry === entry);
    assert.equal(row.uploads, 1); assert.equal(row.exports, 1);
  } finally { f.db.close(); }
});

test('the real ingestion handler preserves journey metadata for the SQLite cohort report', async () => {
  const handler = load('../functions/api/telemetry/event.ts');
  const f = fixture();
  try {
    let sequence = 0;
    for (const event of ['seo_landing_view', 'seo_editor_open', 'upload_image', 'export_image']) {
      const response = await handler.onRequestPost({ request: new Request('https://devsnapkit.com/api/telemetry/event', {
        method: 'POST', body: JSON.stringify({ event, sessionId: 's_ingest_12345678', path: '/', referrer: 'www.google.com',
          metadata: { seo_entry: entry, entry_referrer: 'www.google.com', attribution_storage: 'session', format: 'png', event_sequence: ++sequence } }),
      }), env: { DB: f.binding } });
      assert.equal(response.status, 200);
    }
    const row = (await read(f.binding)).rows.find(x => x.entry === entry);
    assert.equal(row.landings, 1); assert.equal(row.exports, 1);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM events').get().count, 4);
  } finally { f.db.close(); }
});

for (const locale of ['es', 'fr', 'de']) test(`${locale} upload, dual-slot and URL-kit funnels complete through real ingestion`, async () => {
  const { onRequestPost } = load('../functions/api/telemetry/event.ts');
  const f = fixture();
  try {
    const flows = [
      [`/${locale}/og-image-generator/`, 'upload_image', 'export_image'],
      [`/${locale}/product-hunt-image-maker/`, 'media_slot_replace', 'export_image'],
      [`/${locale}/url-to-launch-image/`, 'url_kit_applied', 'url_kit_exported'],
    ];
    for (const [entry, ready, exported] of flows) {
      let sequence = 0;
      for (const event of ['seo_landing_view', 'seo_editor_open', exported, ready, exported, 'export_image']) {
        const response = await onRequestPost({ request: new Request('https://devsnapkit.com/api/telemetry/event', {
          method: 'POST',
          body: JSON.stringify({
            event, sessionId: `s_ingest_${locale}_${ready}`, path: event.startsWith('seo_') ? entry : '/',
            metadata: {
              seo_entry: entry, locale, entry_referrer: 'www.google.com', attribution_storage: 'session',
              ...(ready === 'media_slot_replace' && event === ready ? { slot: 2, size: 1234 } : {}),
              event_sequence: ++sequence, url: 'https://example.test/sensitive', name: 'sensitive.png',
            },
          }),
        }), env: { DB: f.binding } });
        assert.equal(response.status, 200);
      }
    }
    const data = await read(f.binding);
    assert.ok(data.available);
    for (const [entry] of flows) {
      const { landings, editorOpens, uploads, exports } = data.rows.find(row => row.entry === entry);
      assert.deepEqual([landings, editorOpens, uploads, exports], [1, 1, 1, 1], entry);
    }
    const metadata = f.db.prepare("SELECT metadata FROM events WHERE event_type = 'url_kit_applied'").get().metadata;
    assert.deepEqual(JSON.parse(metadata), {
      seo_entry: `/${locale}/url-to-launch-image/`, locale, entry_referrer: 'www.google.com',
      attribution_storage: 'session', event_sequence: 4,
    });
    const urlEvents = f.db.prepare(
      "DELETE FROM events WHERE event_type = 'export_image' AND json_extract(metadata, '$.seo_entry') = ?",
    );
    urlEvents.run(`/${locale}/url-to-launch-image/`);
    assert.equal((await read(f.binding)).rows.find(row => row.entry === `/${locale}/url-to-launch-image/`).exports, 1);
  } finally { f.db.close(); }
});
