'use strict';
// Pairing the child's tablet with the parent's account (design/PLAN-slp.md §4, RFC 8628 style, like a TV).
// The tablet has no password: it shows a 6-digit code, the parent approves it on their phone, and the tablet gets a
// device token that can only download what the parent made: words, routines and the AAC board (kept on the server only
// while a tablet is paired), plus recordings and photos from the parent's opt-in backups. Read only, nothing else.
const DEV = {
  get token() { return localStorage.getItem('dev-token'); },
  set token(v) { v ? localStorage.setItem('dev-token', v) : localStorage.removeItem('dev-token'); },
  get name() { return localStorage.getItem('dev-name') || ''; },
};
const PAIR_PARAM = new URLSearchParams(location.search).get('pair');
if (PAIR_PARAM) { localStorage.setItem('pair-code', PAIR_PARAM.replace(/\D/g, '').slice(0, 6)); history.replaceState(null, '', location.pathname + (location.search.includes('beta') ? '?beta' : '')); }

async function devFetch(path) {
  const r = await fetch(FEATURES.api + path, { headers: { Authorization: 'Bearer ' + DEV.token } });
  if (r.status === 401) { DEV.token = null; throw new Error('המכשיר נותק מהחשבון'); }
  return r;
}
// ---------- on the parent's phone: keep one JSON per child on the server while a tablet is paired ----------
// Text and layout only (words, routines, AAC board), no progress. Photos and voices go through their own backups;
// the JSON only carries their versions, so the tablet knows what to fetch. Ids are the phone's own ids: on the tablet a
// copied word keeps the phone's id in `cid` (the stable id across devices), so photo keys 'w:<cid>' match.
function fnv(str) { let x = 0x811c9dc5; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36) + str.length.toString(36); }
// More than one parent (Etgar 10.12.2026): both phones write the same family content and read each other's.
// Ids are shared (a phone that receives a word keeps its id), a deletion travels as a tombstone ('deleted'), and a word or
// routine is never deleted only because it is missing from the other phone's copy (it may not have arrived there yet).
const famTombs = () => JSON.parse(localStorage.getItem('fam-del') || '{}');
function addTombs(cid, ids) {
  if (!ids || !ids.length) return;
  const t = famTombs(); const set = new Set(t[cid] || []); ids.forEach(x => set.add(x)); t[cid] = [...set].slice(-500);
  localStorage.setItem('fam-del', JSON.stringify(t));
}
// what this phone deleted since its last push: the ids it sent last time that are gone now
function noteDeleted(c, ws, rts) {
  const seen = JSON.parse(localStorage.getItem('fam-ids') || '{}');
  const now = [...ws.map(w => w.id), ...rts.map(r => r.id)];
  if (seen[c.id]) addTombs(c.id, seen[c.id].filter(x => !now.includes(x)));
  seen[c.id] = now; localStorage.setItem('fam-ids', JSON.stringify(seen));
}
async function contentDoc(c, all, fam) {
  const ws = all.filter(w => w.childId === c.id).sort((a, b) => a.order - b.order);
  const rts = (await DB.get('routines:' + c.id)) || [];
  const aac = (await DB.get('aac:' + c.id)) || null;
  const v = (o, f) => (o[f] ? String(o[f + 'V'] || '') : '');
  if (fam) noteDeleted(c, ws, rts);
  return {
    v: 1, child: { id: c.id, name: c.name, photoV: v(c, 'photo') }, deleted: fam ? (famTombs()[c.id] || []) : undefined,
    words: ws.map(w => ({ id: w.id, text: w.text, emoji: w.emoji || '', img: w.img || null, audioFile: w.audioFile || null,
      status: w.status === 'active' ? 'active' : 'queue', order: w.order, photoV: v(w, 'photo'), audioV: v(w, 'audio') })),
    routines: rts.map(r => ({ id: r.id, name: r.name, steps: r.steps.map(st => ({ id: st.id, key: st.key || null, text: st.text, emoji: st.emoji || '', photoV: v(st, 'photo'), audioV: v(st, 'audio') })) })),
    aac: aac && { size: aac.size, gender: aac.gender, lock: !!aac.lock, hidden: aac.hidden || [], autoBack: aac.autoBack !== false,
      pages: { on: (aac.pages && aac.pages.on) || [], custom: ((aac.pages && aac.pages.custom) || []).map(p => ({ id: p.id, name: p.name, emoji: p.emoji || '' })) },
      items: (aac.items || []).map(it => ({ id: it.id, text: it.text || '', emoji: it.emoji || '', wordId: it.wordId || null, phrase: !!it.phrase, r: it.r, c: it.c, page: it.page || null })) },
  };
}
async function pushContent() {
  if (!FEATURES.accounts || DEV.token || typeof ACC === 'undefined' || !ACC.me || ACC.me.role !== 'parent') return;
  try {
    let { content, paired, family } = await api('/api/sync/content');
    if (!paired) return;
    if (family) { await familyPull(true); content = (await api('/api/sync/content')).content; }
    const remote = new Map(content.map(r => [r.key, r.ver]));
    const all = await DB.allWords();
    for (const c of children) {
      if (family && c.demo && ACC.me.family && ACC.me.family.owner === false) continue;  // a joined parent's quick-try child stays on their phone (the owner's goes, it may be the real one)
      const body = JSON.stringify(await contentDoc(c, all, family)), ver = fnv(body);
      if (remote.get('k:' + c.id) === ver) continue;
      const pr = await fetch(syncUrl('content', 'k:' + c.id), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Ver': ver, ...authHdr() }, body });
      if (pr.ok && family) { const sn = JSON.parse(localStorage.getItem('fam-content') || '{}'); sn['k:' + c.id] = ver; localStorage.setItem('fam-content', JSON.stringify(sn)); }
    }
    // a child removed on the phone stops updating (what the tablet already has stays there).
    // With another parent the child stays: it may be one this phone has not received yet.
    if (!family) for (const k of remote.keys()) if (!children.some(c => 'k:' + c.id === k)) await fetch(syncUrl('content', k), { method: 'DELETE', headers: authHdr() });
  } catch (e) { /* offline: next change */ }
}
// Any change on the phone (a word, a routine, the board) goes to the tablet's copy a few seconds later.
let _pcT = null;
{ const prev = DB.onChange; DB.onChange = () => { prev && prev(); if (!DEV.token && typeof ACC !== 'undefined' && ACC.me) { clearTimeout(_pcT); _pcT = setTimeout(pushContent, 4000); } }; }

// ---------- on the tablet: download the parent's content, recordings and photos ----------
// Merge rules: the parent's content wins (text, picture, voice, order, routines, board), but nothing made on the tablet is
// deleted: words, routines and board buttons made here stay, and progress (status, streaks, stars) never leaves the device.
const normText = t => stripNiqqud(String(t || '')).trim();
const PULL = { get: p => devFetch(p), fam: false };
async function devBlob(kind, key) { const r = await PULL.get('/api/sync/' + kind + '/' + encodeURIComponent(key)); return r.ok ? r.blob() : null; }
// Take the parent's photo / voice for one field. `pv` remembers which parent version is here, so a photo the parent removed
// is removed here too, but a photo added on the tablet is never touched.
async function takeMedia(o, field, kind, key, ver, have) {
  const pv = 'p_' + field;
  if (ver && PULL.fam && o[field] && String(o[field + 'V'] || '') === ver) { o[pv] = ver; return 0; }  // this phone's own photo / voice
  if (ver) {
    // between parents the version stays the same on both phones, so the backup does not upload it again (no ping-pong)
    if (o[pv] !== ver && have.get(key) === ver) { const b = await devBlob(kind, key); if (b) { o[field] = b; o[field + 'V'] = PULL.fam ? ver : uid(); o[pv] = ver; return 1; } }
  } else if (o[pv]) { o[field] = null; o[pv] = null; return 1; }
  return 0;
}
async function applyParentContent(doc, media) {
  const P = doc && doc.child;
  if (!P || !P.id) return 0;
  // Which child here is the parent's child: already linked, the same name, or the quick try (it gets the real name, like at home).
  let c = children.find(x => x.cid === P.id || x.id === P.id)
    || (PULL.fam ? null : children.find(x => !x.cid && !x.demo && normText(x.name) === normText(P.name)) || children.find(x => !x.cid && x.demo));
  if (!c) { c = { id: P.id, name: P.name, photo: null, photoV: null, audio: null, audioV: null }; children.push(c); }
  c.cid = P.id; c.name = P.name || c.name; c.demo = false;
  await takeMedia(c, 'photo', 'photos', 'c:' + P.id, P.photoV, media.photos);
  await DB.set('children', children);

  // words
  const mine = (await DB.allWords()).filter(w => w.childId === c.id);
  const used = new Set(), idMap = {};
  const gone = new Set(PULL.fam ? [...(famTombs()[c.id] || []), ...(doc.deleted || [])] : []);
  if (PULL.fam) addTombs(c.id, doc.deleted);
  for (const pw of doc.words || []) {
    if (gone.has(pw.id)) continue;
    let w = mine.find(x => x.cid === pw.id) || mine.find(x => x.id === pw.id) || (PULL.fam ? null : mine.find(x => !x.cid && !used.has(x.id) && normText(x.text) === normText(pw.text)));
    if (!w) w = { id: pw.id, childId: c.id, photo: null, audio: null, status: pw.status === 'active' ? 'active' : 'queue', streak: 0, fromParent: true };
    used.add(w.id); idMap[pw.id] = w.id; w.cid = pw.id;
    Object.assign(w, { text: pw.text, emoji: pw.emoji || '', img: pw.img || null, audioFile: pw.audioFile || null, order: pw.order });
    await takeMedia(w, 'photo', 'photos', 'w:' + pw.id, pw.photoV, media.photos);
    await takeMedia(w, 'audio', 'recordings', 'wa:' + pw.id, pw.audioV, media.voices);
    await DB.putWord(w);
  }
  // a word the parent deleted goes only if it came from the parent; words made on the tablet stay
  const keep = new Set((doc.words || []).map(x => x.id));
  if (PULL.fam) { for (const w of mine) if (gone.has(w.id) || gone.has(w.cid)) await DB.delWord(w.id); }
  else for (const w of mine) if (w.fromParent && w.cid && !keep.has(w.cid)) await DB.delWord(w.id);

  // routines: the parent's routines replace their earlier copy; routines made on the tablet stay
  const local = (await DB.get('routines:' + c.id)) || [];
  const oldStep = new Map(local.flatMap(r => r.steps).map(st => [st.id, st]));
  const rts = [];
  for (const pr of doc.routines || []) {
    if (gone.has(pr.id)) continue;
    const r = { id: pr.id, name: pr.name, fromParent: true, steps: [] };
    for (const ps of pr.steps || []) {
      const st = Object.assign({ photo: null, audio: null }, oldStep.get(ps.id) || {}, { id: ps.id, key: ps.key || undefined, text: ps.text, emoji: ps.emoji || '' });
      await takeMedia(st, 'photo', 'photos', 'r:' + ps.id, ps.photoV, media.photos);
      await takeMedia(st, 'audio', 'recordings', 'ra:' + ps.id, ps.audioV, media.voices);
      r.steps.push(st);
    }
    rts.push(r);
  }
  // between parents a routine goes only by a tombstone; on the tablet the parent's earlier copies are replaced
  for (const r of local) if ((PULL.fam ? !gone.has(r.id) : !r.fromParent) && !rts.some(x => x.id === r.id)) rts.push(r);
  await DB.set('routines:' + c.id, rts);

  // AAC board: the parent's layout and buttons win; a button made on the tablet stays, moved to a free cell if it is in the way
  if (doc.aac) {
    const loc = (await DB.get('aac:' + c.id)) || {};
    const pItems = (doc.aac.items || []).map(it => ({ ...it, page: it.page || undefined, wordId: it.wordId ? (idMap[it.wordId] || it.wordId) : undefined, fromParent: true }));
    // a cell is taken per page: the core words on the main board, a topic page's own words on that page
    const spot = (x, pg) => (pg || '') + '|' + x.r + ',' + x.c;
    const taken = new Set([...(typeof AAC_CORE !== 'undefined' ? AAC_CORE.map(x => spot(x)) : []),
      ...(typeof AAC_PAGES !== 'undefined' ? AAC_PAGES.flatMap(p => p.w.map((x, i) => spot(AAC_SPOTS[i], p.id))) : []), ...pItems.map(x => spot(x, x.page))]);
    const own = (loc.items || []).filter(it => !it.fromParent && !pItems.some(p => p.id === it.id));
    for (const it of own) {
      if (taken.has(spot(it, it.page))) {
        let free = null;
        for (let r = 0; r < 5 && !free; r++) for (let col = 0; col < 8 && !free; col++) if (!taken.has(spot({ r, c: col }, it.page))) free = { r, c: col };
        if (free) Object.assign(it, free);
      }
      taken.add(spot(it, it.page));
    }
    await DB.set('aac:' + c.id, { ...loc, size: doc.aac.size || loc.size || 24, gender: doc.aac.gender || loc.gender || 'f', lock: !!doc.aac.lock, hidden: doc.aac.hidden || [], autoBack: doc.aac.autoBack !== false,
      pages: { on: (doc.aac.pages && doc.aac.pages.on) || (loc.pages && loc.pages.on) || [], custom: [...((doc.aac.pages && doc.aac.pages.custom) || []), ...((loc.pages && loc.pages.custom) || []).filter(p => !((doc.aac.pages && doc.aac.pages.custom) || []).some(x => x.id === p.id) && own.some(it => it.page === p.id))] },
      items: [...pItems, ...own] });
  }
  return c;
}
// Download the parent's new or changed recordings and content into this device.
async function devicePull() {
  if (!FEATURES.accounts || !DEV.token) return 0;
  try {
    const r = await devFetch('/api/sync/recordings'); if (!r.ok) return 0;
    const { recordings } = await r.json();
    const seen = JSON.parse(localStorage.getItem('dev-recs') || '{}');
    let got = 0;
    for (const x of recordings) {
      if (/^(wa|ra):/.test(x.key)) continue; // a word's / routine step's voice: it comes with the content below
      const v = String(x.ver || x.updated_at);
      if (REC[x.key] && seen[x.key] === v) continue;
      const res = await devFetch('/api/sync/recordings/' + encodeURIComponent(x.key));
      if (!res.ok) continue;
      REC[x.key] = await res.blob(); RECV[x.key] = uid(); seen[x.key] = v; got++;
    }
    if (got) { await DB.set('recs', REC); localStorage.setItem('dev-recs', JSON.stringify(seen)); }
    got += await devicePullContent(recordings);
    localStorage.setItem('dev-pulled', String(Date.now()));
    return got;
  } catch (e) { return 0; }
}
async function devicePullContent(recordings, store = 'dev-content') {
  const r = await PULL.get('/api/sync/content'); if (!r.ok) return 0;
  const { content } = await r.json();
  if (!content.length) return 0;
  const pr = await PULL.get('/api/sync/photos');
  const photos = pr.ok ? (await pr.json()).photos : [];
  const media = { photos: new Map(photos.map(x => [x.key, x.ver])), voices: new Map(recordings.filter(x => /^(wa|ra):/.test(x.key)).map(x => [x.key, x.ver])) };
  // apply again when the JSON changed, or when a photo / voice it points to arrived later
  const mediaSig = fnv(JSON.stringify([...media.photos].sort()) + JSON.stringify([...media.voices].sort()));
  const seen = JSON.parse(localStorage.getItem(store) || '{}');
  let n = 0, cur = null;
  for (const x of content) {
    const sig = (x.ver || x.updated_at) + '|' + mediaSig;
    if (seen[x.key] === sig) continue;
    if (PULL.fam && seen[x.key] === String(x.ver)) { seen[x.key] = sig; continue; }  // the copy this phone just sent
    const res = await PULL.get('/api/sync/content/' + encodeURIComponent(x.key));
    if (!res.ok) continue;
    const c = await applyParentContent(await res.json(), media);
    if (!c) continue;
    seen[x.key] = sig; n++;
    if (!child || child.id === c.id || child.demo) cur = cur || c;
  }
  localStorage.setItem(store, JSON.stringify(seen));
  if (!n) return 0;
  blobUrls.clear();
  // the child on screen gets the new words / routines / board now
  const c = cur || child;
  if (c) { await loadChild(children.find(x => x.id === c.id) || c); await rebalance(); if (typeof aacLoad === 'function' && AAC) await aacLoad(); }
  return n;
}

// ---------- on a parent's phone, when the family has another parent: take what they changed ----------
let _famBusy = false;
async function familyPull(force) {
  if (!FEATURES.accounts || DEV.token || typeof ACC === 'undefined' || !ACC.me || (!force && (!ACC.me.family || ACC.me.family.parents < 2)) || _famBusy) return 0;
  _famBusy = true; PULL.get = p => fetch(FEATURES.api + p, { headers: authHdr() }); PULL.fam = true;
  try {
    const rr = await PULL.get('/api/sync/recordings');
    const recordings = rr.ok ? (await rr.json()).recordings : [];
    return await devicePullContent(recordings, 'fam-content');
  } catch (e) { return 0; }
  finally { PULL.get = p => devFetch(p); PULL.fam = false; _famBusy = false; }
}

// ---------- on the tablet: get a code, show it, wait for the parent ----------
async function pairThisDevice() {
  let d;
  try { const r = await fetch(FEATURES.api + '/api/device/start', { method: 'POST' }); d = await r.json(); if (!r.ok) throw new Error(d.error || 'שגיאה'); }
  catch (e) { return alert(e.message || 'אין חיבור לשרת'); }
  const link = 'https://abc.1979.co.il/?' + (ACCOUNTS_PUBLIC ? '' : 'beta&') + 'pair=' + d.user_code;
  const msg = h('p', { class: 'muted' }, 'מחכה לאישור מהטלפון…');
  let stop = false;
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal acc-modal qr-modal' },
    h('h2', {}, 'חיבור הטבלט לחשבון ההורה'),
    h('p', {}, 'בטלפון של ההורה (מחובר לחשבון): סורקים את הקוד, או במסך הורה → "מכשירים מצומדים" מקלידים את המספר.'),
    typeof qrBox === 'function' ? qrBox(link, 'staff-qr') : null,
    h('div', { class: 'staff-code', dir: 'ltr' }, d.user_code.slice(0, 3) + ' ' + d.user_code.slice(3)),
    h('ul', { class: 'acc-points' },
      h('li', {}, 'הטבלט יקבל מהטלפון את המילים, הרצפים ולוח התקשורת, ואת ההקלטות והתמונות כשהגיבוי שלהן מופעל בחשבון.'),
      h('li', {}, 'מה שהילד/ה עשו בטבלט נשאר בו: התקדמות, מילים וכפתורים שנוספו כאן לא נמחקים.'),
      h('li', {}, 'אין בטבלט סיסמה, והוא לא יכול לראות או לשנות את החשבון.'),
      h('li', {}, 'אפשר לנתק בכל רגע מהטלפון, במסך הורה.')),
    msg, h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { stop = true; ov.remove(); } }, 'ביטול'))));
  document.body.append(ov);
  const until = Date.now() + d.expires_in * 1000;
  while (!stop && Date.now() < until) {
    await new Promise(r => setTimeout(r, (d.interval || 5) * 1000));
    if (stop) return;
    try {
      const r = await fetch(FEATURES.api + '/api/device/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device_code: d.device_code }) });
      if (r.status === 202) continue;
      const x = await r.json();
      if (r.ok && x.token) {
        DEV.token = x.token; localStorage.setItem('dev-name', x.name || 'טאבלט'); localStorage.removeItem('dev-recs'); localStorage.removeItem('dev-content');
        msg.textContent = 'מחובר! מקבל את התוכן מהטלפון…';
        // the phone sends its content a few seconds after the approval, so look again shortly
        let n = await devicePull();
        for (const wait of [6000, 6000]) { if (n) break; await new Promise(r => setTimeout(r, wait)); n = await devicePull(); }
        setTimeout(devicePull, 30000);
        ov.remove(); alert(n ? 'הטבלט מחובר. המילים, הרצפים והלוח מהטלפון הגיעו.' : 'הטבלט מחובר. התוכן מהטלפון יגיע לבד בעוד רגע.'); parentScreen(); return;
      }
      msg.textContent = x.error || 'הקוד פג. לנסות שוב.'; return;
    } catch (e) { /* offline for a moment: keep waiting */ }
  }
  if (!stop) msg.textContent = 'הקוד פג. סוגרים ומתחילים שוב.';
}

// ---------- on the phone: approve a tablet ----------
function approveDevice(code = '') {
  const c = h('input', { class: 'acc-in', dir: 'ltr', inputmode: 'numeric', maxlength: 7, placeholder: '6 ספרות מהטבלט', value: code });
  const name = h('input', { class: 'acc-in', maxlength: 30, placeholder: 'שם המכשיר, למשל: הטאבלט של יעל', value: 'טאבלט' });
  const msg = h('p', { class: 'muted' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal acc-modal' },
    h('h2', {}, 'לחבר טאבלט לחשבון?'),
    h('p', { class: 'muted' }, 'הטבלט יקבל את המילים, הרצפים ולוח התקשורת שהכנת, ואת ההקלטות והתמונות מהגיבוי (אם הוא מופעל). בשביל זה המילים, הרצפים והלוח נשמרים בשרת, בלי התקדמות, רק כל עוד יש טאבלט מחובר. הטבלט לא יראה את החשבון או את המייל, ולא יכול לשנות כלום בטלפון. אפשר לנתק בכל רגע כאן.'),
    c, name, msg,
    h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: async () => {
      try { await api('/api/device/approve', 'POST', { user_code: c.value, name: name.value }); localStorage.removeItem('pair-code'); ov.remove(); alert('אושר. הטבלט יתחבר בעוד כמה שניות.'); parentScreen(); setTimeout(pushContent, 6000); setTimeout(() => { if (document.getElementById('pair-card')) parentScreen(); }, 8000); }
      catch (e) { msg.textContent = e.message; }
    } }, 'לאשר'), h('button', { class: 'btn', onclick: () => { localStorage.removeItem('pair-code'); ov.remove(); } }, 'ביטול'))));
  document.body.append(ov);
}

// ---------- parent screen card ----------
function pairCard() {
  if (!FEATURES.accounts) return null;
  const box = h('div', { class: 'card', id: 'pair-card' });
  const fill = (...kids) => box.replaceChildren(...kids.flat().filter(k => k != null));
  const draw = async () => {
    if (DEV.token) {
      const at = +localStorage.getItem('dev-pulled') || 0;
      let note = '';
      try {
        const r = await devFetch('/api/device/me'); const me = await r.json();
        const off = [!me.backups.recordings && 'גיבוי הקלטות', !me.backups.photos && 'גיבוי תמונות'].filter(Boolean);
        note = [!me.content && 'עוד לא הגיע תוכן. פותחים את האפליקציה בטלפון ההורה (מחובר לחשבון), והוא נשלח לבד.',
          off.length && `בחשבון ההורה כבוי ${off.join(' ו')}, ולכן ${off.length > 1 ? 'הקלטות ותמונות לא מגיעות' : off[0] === 'גיבוי הקלטות' ? 'ההקלטות בקול שלך לא מגיעות' : 'התמונות לא מגיעות'}. מפעילים בטלפון.`].filter(Boolean).join(' ');
      }
      catch (e) { if (!DEV.token) return draw(); }
      fill(h('h2', {}, '📱 הטבלט מחובר לחשבון ההורה'),
        h('p', { class: 'muted' }, `המכשיר "${DEV.name}" מקבל מהטלפון את המילים, הרצפים, לוח התקשורת, ההקלטות והתמונות. עדכון אחרון: ${at ? new Date(at).toLocaleString('he-IL') : '—'}.`),
        note ? h('p', {}, note) : null,
        h('div', { class: 'btns' },
          h('button', { class: 'btn', onclick: async () => { const n = await devicePull(); alert(n ? 'התקבלו עדכונים מהטלפון' : 'אין עדכונים חדשים'); draw(); } }, 'לקבל עכשיו'),
          h('button', { class: 'btn', onclick: () => { if (confirm('לנתק את הטבלט הזה? מה שכבר התקבל נשאר בו. כדי לבטל גם בשרת, מנתקים מהטלפון.')) { DEV.token = null; draw(); } } }, 'ניתוק')));
      return;
    }
    if (typeof ACC !== 'undefined' && ACC.me) {
      let devices = [];
      try { devices = (await api('/api/devices')).devices; } catch (e) { /* offline */ }
      if (devices.length) pushContent();
      fill(h('h2', {}, '📱 מכשירים מצומדים'),
        h('p', { class: 'muted' }, 'טאבלט של הילד/ה בלי סיסמה, שמקבל מכאן את המילים, הרצפים ולוח התקשורת (וגם הקלטות ותמונות כשהגיבוי מופעל). שינוי כאן מגיע לטבלט לבד. בטבלט: מסך הורה → "חיבור הטבלט לחשבון", ואז מקלידים כאן את הקוד שמופיע בו.'),
        devices.map(d => h('div', { class: 'wrow' }, h('span', { class: 'wtext' }, d.name || 'טאבלט'),
          h('small', { class: 'muted' }, 'פעילות: ' + (d.last_seen ? new Date(d.last_seen * 1000).toLocaleDateString('he-IL') : '—')),
          h('button', { class: 'btn small', onclick: async () => { if (!confirm(`לנתק את "${d.name}"? הוא יפסיק לקבל עדכונים. מה שכבר בטבלט נשאר בו.`)) return; try { await api('/api/devices/' + d.id, 'DELETE'); } catch (e) { alert(e.message); } draw(); } }, 'ניתוק'))),
        h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => approveDevice(localStorage.getItem('pair-code') || '') }, '+ חיבור טאבלט (קוד)')));
      return;
    }
    fill(h('h2', {}, '📱 חיבור הטבלט לחשבון'),
      h('p', { class: 'muted' }, 'אם זה הטבלט של הילד/ה: מחברים אותו לחשבון ההורה בלי סיסמה, והוא יקבל מהטלפון את המילים, התמונות, הרצפים, לוח התקשורת וההקלטות בקול שלך.'),
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: pairThisDevice }, 'חיבור הטבלט לחשבון')));
  };
  draw();
  return box;
}

// Pull on start, every 2 minutes and when the app comes back to the screen; a pairing link opens the approve box after sign-in.
if (FEATURES.accounts) {
  window.addEventListener('load', () => {
    setTimeout(devicePull, 3000); setInterval(devicePull, 2 * 60 * 1000);
    // a parent's phone: take the other parent's changes and send its own (pushContent does nothing without a tablet or another parent)
    setInterval(() => { if (document.visibilityState === 'visible' && !DEV.token) pushContent(); }, 2 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; if (DEV.token) devicePull(); else pushContent(); });
    if (localStorage.getItem('pair-code')) setTimeout(() => { if (typeof ACC !== 'undefined' && ACC.me) approveDevice(localStorage.getItem('pair-code')); }, 2500);
  });
}
