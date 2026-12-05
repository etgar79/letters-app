// Everything is kept on this device (IndexedDB). Optional sync (sync.js) copies it to the family's own Google Drive.
// Every write is time-stamped so two devices can be merged item by item (newest wins):
//   words: w.u   ·   kv keys: '_at' map   ·   deleted words: '_tomb' map.  Keys starting with '_' and LOCAL_KEYS stay on the device.
const DB = (() => {
  const LOCAL_KEYS = ['currentChild'];
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('letters-app', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('words', { keyPath: 'id' });
        d.createObjectStore('kv');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then(v => { out = v; });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const synced = k => !k.startsWith('_') && !LOCAL_KEYS.includes(k);
  const changed = () => { if (api.onChange) try { api.onChange(); } catch (e) { /* ignore */ } };
  // Mark a kv key as changed now (in its own small map).
  const stampKv = (s, k) => req(s.get('_at')).then(at => { at = at || {}; at[k] = Date.now(); s.put(at, '_at'); });
  const api = {
    LOCAL_KEYS,
    onChange: null,
    allWords: () => tx('words', 'readonly', s => req(s.getAll())),
    putWord: async w => { w.u = Date.now(); await tx('words', 'readwrite', s => { s.put(w); }); changed(); },
    delWord: async id => {
      await tx('words', 'readwrite', s => { s.delete(id); });
      await tx('kv', 'readwrite', s => req(s.get('_tomb')).then(t => { t = t || {}; t[id] = Date.now(); s.put(t, '_tomb'); }));
      changed();
    },
    get: k => tx('kv', 'readonly', s => req(s.get(k))),
    set: async (k, v) => { await tx('kv', 'readwrite', s => { s.put(v, k); if (synced(k)) return stampKv(s, k); }); if (synced(k)) changed(); },
    allKv: () => tx('kv', 'readonly', s => Promise.all([req(s.getAllKeys()), req(s.getAll())]).then(([ks, vs]) => { const o = {}; ks.forEach((k, i) => { o[k] = vs[i]; }); return o; })),
    // Raw writes for the sync itself: keep the time stamps that came with the data and do not trigger another sync.
    putWordRaw: w => tx('words', 'readwrite', s => { s.put(w); }),
    delWordRaw: id => tx('words', 'readwrite', s => { s.delete(id); }),
    setRaw: (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); }),
    clearAll: async () => { await tx('words', 'readwrite', s => { s.clear(); }); await tx('kv', 'readwrite', s => { s.clear(); }); },
  };
  return api;
})();
