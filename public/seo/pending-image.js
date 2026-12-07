// Hands a screenshot chosen on an SEO landing to the studio without uploading it.
// IndexedDB survives the navigation; the in-memory promise survives a second take in the same document.
(function () {
  'use strict';
  if (window.DevSnapKitPendingImage) return;
  const DB = 'dsk_pending_image';
  const STORE = 'files';
  const KEY = 'pending';
  let inflight = null;

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function toFile(blob, name, type) {
    if (!blob) return null;
    try { return new File([blob], name || 'screenshot', { type: type || blob.type || 'image/png' }); }
    catch { return blob; }
  }

  async function readAndDelete() {
    const db = await openDb();
    try {
      const record = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        const get = store.get(KEY);
        get.onsuccess = () => {
          store.delete(KEY);
          resolve(get.result || null);
        };
        get.onerror = () => reject(get.error);
      });
      if (!record?.main) return null;
      return {
        main: toFile(record.main, record.mainName, record.mainType),
        secondary: toFile(record.secondary, record.secondaryName, record.secondaryType),
      };
    } finally { db.close(); }
  }

  async function save(payload) {
    if (!payload?.main) return;
    const record = {
      main: payload.main,
      mainName: payload.main.name || 'screenshot',
      mainType: payload.main.type || 'image/png',
      secondary: payload.secondary || null,
      secondaryName: payload.secondary?.name || '',
      secondaryType: payload.secondary?.type || '',
    };
    inflight = Promise.resolve({
      main: toFile(record.main, record.mainName, record.mainType),
      secondary: toFile(record.secondary, record.secondaryName, record.secondaryType),
    });
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record, KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }

  function take() {
    if (!inflight) {
      inflight = readAndDelete().catch(error => { inflight = null; throw error; });
    }
    return inflight;
  }

  window.DevSnapKitPendingImage = { save, take };
}());
