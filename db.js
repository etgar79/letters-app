// Everything stays on this device (IndexedDB). No network, no accounts.
const DB = (() => {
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
  return {
    allWords: () => tx('words', 'readonly', s => req(s.getAll())),
    putWord: w => tx('words', 'readwrite', s => { s.put(w); }),
    delWord: id => tx('words', 'readwrite', s => { s.delete(id); }),
    get: k => tx('kv', 'readonly', s => req(s.get(k))),
    set: (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); }),
    clearAll: async () => { await tx('words', 'readwrite', s => { s.clear(); }); await tx('kv', 'readwrite', s => { s.clear(); }); },
  };
})();
