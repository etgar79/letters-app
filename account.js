'use strict';
// Parent account (only when FEATURES.accounts is on). Only the parent's email reaches the server; child data stays on the device.
// Cloud backup of the parent's recordings / photos is opt-in, each behind its own switch with a consent screen (Etgar, 05.12.2026).
const TERMS_VERSION = 'terms-2026-12-10-v4';      // must match server.py
const BACKUP_TEXT_VERSION = 'backup-2026-12-05-v1';   // must match server.py; bump when the consent text below changes
const ACC = {
  get token() { return localStorage.getItem('acc-token'); },
  set token(v) { v ? localStorage.setItem('acc-token', v) : localStorage.removeItem('acc-token'); },
  me: null,
};
async function api(path, method = 'GET', body) {
  const r = await fetch(FEATURES.api + path, { method, headers: { 'Content-Type': 'application/json', ...(ACC.token ? { Authorization: 'Bearer ' + ACC.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (r.status === 428 && d.terms) termsModal(d.terms);  // the terms changed since this user agreed
  if (!r.ok) throw new Error(d.error || 'שגיאה');
  return d;
}
async function accountRefresh() {
  if (!FEATURES.accounts || !ACC.token) return;
  try { ACC.me = await api('/api/me'); if (ACC.me.terms_ok === false) return termsModal(ACC.me.versions.terms); api('/api/ping', 'POST').catch(() => {}); syncBackups(); typeof refreshStaff === 'function' && refreshStaff(true); } catch (e) { ACC.me = null; ACC.token = null; }
}
const backupOn = kind => !!(FEATURES.accounts && ACC.me && ACC.me.backups && ACC.me.backups[kind]);

// ---------- consent texts (version BACKUP_TEXT_VERSION) ----------
const BACKUP_TEXT = {
  recordings: {
    title: 'גיבוי הקלטות לחשבון שלי',
    points: [
      'מה נשמר: הקלטות הקול שהקלטת באפליקציה (צלילים, שמות אותיות, מילים ומשפטי עידוד).',
      'איפה: בשרת של האפליקציה, משויך לחשבון שלך בלבד. ההעברה בחיבור מאובטח.',
      'מי יכול לגשת: רק את/ה, והמכשירים שצימדת לחשבון שלך.',
      'בשביל מה: שההקלטות לא ילכו לאיבוד, ויגיעו גם לטבלט ולמכשיר חדש.',
      'לא משתמשים בהקלטות לשום מטרה אחרת, לא משתפים ולא מוכרים.',
      'אפשר לכבות בכל רגע. כשמכבים, הגיבוי נמחק מהשרת, וההקלטות שבמכשיר נשארות.',
    ],
  },
  photos: {
    title: 'גיבוי תמונות לחשבון שלי',
    points: [
      'מה נשמר: התמונות שצילמת או בחרת באפליקציה (תמונות למילים ותמונת הילד/ה).',
      'איפה: בשרת של האפליקציה, משויך לחשבון שלך בלבד. ההעברה בחיבור מאובטח.',
      'מי יכול לגשת: רק את/ה, והמכשירים שצימדת לחשבון שלך.',
      'בשביל מה: שהתמונות לא ילכו לאיבוד, ויגיעו גם לטבלט ולמכשיר חדש.',
      'את/ה אחראי/ת לתמונות שמעלים, ושיש לך רשות לשמור אותן. מומלץ לא להעלות תמונות של ילדים אחרים.',
      'לא משתמשים בתמונות לשום מטרה אחרת, לא משתפים ולא מוכרים.',
      'אפשר לכבות בכל רגע. כשמכבים, הגיבוי נמחק מהשרת, והתמונות שבמכשיר נשארות.',
    ],
  },
};

function modal(...kids) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } }, h('div', { class: 'modal acc-modal', role: 'dialog' }, ...kids));
  document.body.append(ov);
  return ov;
}
// Turning a switch on: short consent screen with an unticked box. Resolves true only after "מסכים/ה ומפעיל/ה".
function askBackupConsent(kind) {
  const t = BACKUP_TEXT[kind];
  return new Promise(res => {
    const box = h('input', { type: 'checkbox' });
    const ok = h('button', { class: 'btn primary', disabled: true }, 'להפעיל את הגיבוי');
    box.onchange = () => { ok.disabled = !box.checked; };
    const ov = modal(h('h2', {}, t.title), h('ul', { class: 'acc-points' }, t.points.map(p => h('li', {}, p))),
      h('label', { class: 'wrow acc-agree' }, box, h('span', {}, 'קראתי ואני מסכים/ה')),
      h('div', { class: 'btns' }, ok, h('button', { class: 'btn', onclick: () => { ov.remove(); res(false); } }, 'ביטול')));
    ok.onclick = () => { ov.remove(); res(box.checked); };
  });
}
function confirmBox(title, text, yes) {
  return new Promise(res => {
    const ov = modal(h('h2', {}, title), h('p', {}, text),
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => { ov.remove(); res(true); } }, yes), h('button', { class: 'btn', onclick: () => { ov.remove(); res(false); } }, 'ביטול')));
  });
}
async function setBackup(kind, on) {
  if (on && !(await askBackupConsent(kind))) return parentScreen();
  if (!on && !(await confirmBox('לכבות את ' + BACKUP_TEXT[kind].title.replace('גיבוי ', 'הגיבוי ').replace(' לחשבון שלי', '') + '?', 'הגיבוי יימחק מהשרת. מה שבמכשיר הזה נשאר.', 'לכבות ולמחוק מהענן'))) return parentScreen();
  try {
    const d = await api('/api/backup', 'POST', on ? { kind, on: true, agreed: true, version: BACKUP_TEXT_VERSION } : { kind, on: false });
    ACC.me.backups = d.backups;
    if (on) syncBackups();
  } catch (e) { alert(e.message); }
  parentScreen();
}

function accountCard() {
  if (!FEATURES.accounts) return null;
  if (ACC.me) {
    const sw = kind => h('label', { class: 'acc-switch' },
      h('input', { type: 'checkbox', checked: backupOn(kind), onchange: e => setBackup(kind, e.target.checked) }),
      h('span', {}, BACKUP_TEXT[kind].title));
    return h('div', { class: 'card' }, h('h2', {}, 'חשבון'),
      h('p', {}, 'מחובר/ת בתור ', h('b', { dir: 'ltr' }, ACC.me.email)),
      h('h3', {}, 'גיבוי בענן'),
      h('p', { class: 'muted' }, 'כבוי מראש. כשהמתג כבוי, הכל נשאר רק במכשיר הזה. אפשר להדליק כל אחד בנפרד.'),
      sw('recordings'), sw('photos'),
      typeof staffAccountRow === 'function' ? h('div', { class: 'btns' }, staffAccountRow()) : null,
      h('p', { class: 'muted' }, 'השרת שומר גם עותקי גיבוי משלו (מוצפנים) למקרה תקלה, 30 יום בלבד. מה שמוחקים נעלם גם מהם תוך 30 יום. "הורדת כל הנתונים שלי" נותן קובץ עם כל מה שנשמר עליך.'),
      h('div', { class: 'btns' },
        ACC.me.admin ? h('a', { class: 'btn primary', href: 'admin.html' }, 'ניהול משתמשים') : null,
        ACC.me.family && ACC.me.family.owner === false ? null : h('button', { class: 'btn', onclick: async () => {
          if (!(await confirmBox('למחוק את כל הגיבויים שלי מהענן?', 'כל ההקלטות והתמונות שגובו יימחקו מהשרת לתמיד, ושני המתגים ייכבו. גם טאבלטים מחוברים ינותקו, והתוכן ששמרנו בשבילם יימחק. מה שבמכשירים נשאר.', 'למחוק הכל מהענן'))) return;
          try { ACC.me.backups = (await api('/api/sync/all', 'DELETE')).backups; alert('נמחק. בענן לא נשאר גיבוי.'); } catch (e) { alert(e.message); }
          parentScreen();
        } }, 'מחק את כל הגיבויים שלי מהענן'),
        h('button', { class: 'btn', onclick: downloadMyData }, 'הורדת כל הנתונים שלי'),
        h('a', { class: 'btn', href: 'terms.html', target: '_blank' }, 'תנאי שימוש ופרטיות'),
        h('button', { class: 'btn', onclick: async () => { try { await api('/api/logout', 'POST'); } catch (e) { /* signed out anyway */ } ACC.token = null; ACC.me = null; parentScreen(); } }, 'התנתקות')));
  }
  const email = h('input', { type: 'email', dir: 'ltr', autocomplete: 'email', placeholder: 'name@example.com', class: 'acc-in' });
  const pw = h('input', { type: 'password', dir: 'ltr', autocomplete: 'current-password', placeholder: 'סיסמה (8 תווים לפחות)', class: 'acc-in' });
  const agree = h('input', { type: 'checkbox' });
  const msg = h('p', { class: 'muted' }, 'מה נשמר בחשבון: המייל שלך בלבד. הקלטות ותמונות לא עולות לענן, אלא אם תדליק/י בעצמך גיבוי בהגדרות החשבון (כל אחד בנפרד, ואפשר לכבות ולמחוק בכל רגע). ההתקדמות של הילד/ה נשארת במכשיר.');
  const go = async kind => {
    if (kind === 'signup' && !agree.checked) { msg.textContent = 'כדי להירשם צריך לסמן שקראת ואת/ה מסכים/ה לתנאי השימוש ולמדיניות הפרטיות.'; return; }
    try {
      const body = { email: email.value, password: pw.value, ...(kind === 'signup' ? { agree_terms: true, terms_version: TERMS_VERSION } : {}) };
      ACC.token = (await api('/api/' + kind, 'POST', body)).token; pw.value = ''; await accountRefresh(); (ACC.after || parentScreen)();
    } catch (e) { msg.textContent = e.message; }
  };
  const famInvite = localStorage.getItem('family-code') ? h('p', { class: 'fam-note' }, '👨‍👩‍👧 קיבלת הזמנה להצטרף למשפחה. נכנסים או נרשמים עם המייל שלך, וההצטרפות תיפתח מיד אחרי זה.') : null;
  return h('div', { class: 'card' }, h('h2', {}, 'כניסה להורים ולגננות'), famInvite, aboutApp(), msg, email, pw,
    h('label', { class: 'wrow acc-agree' }, agree, h('span', {}, 'קראתי ואני מסכים/ה ל', h('a', { href: 'terms.html', target: '_blank' }, 'תנאי השימוש ומדיניות הפרטיות'), ' (נדרש רק בהרשמה)')),
    h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => go('login') }, 'כניסה'), h('button', { class: 'btn', onclick: () => go('signup') }, 'הרשמה')));
}
// Sign out, from anywhere (top of the parent and staff screens). Etgar 10.12.2026.
async function logoutNow() {
  if (!(await confirmBox('לצאת מהחשבון?', 'מה שבמכשיר נשאר. הגיבוי בענן נשאר בחשבון, ואפשר להיכנס שוב בכל רגע.', 'יציאה מהחשבון'))) return;
  try { await api('/api/logout', 'POST'); } catch (e) { /* signed out anyway */ }
  ACC.token = null; ACC.me = null; parentScreen();
}
function logoutBtn() {
  return typeof ACC !== 'undefined' && ACC.me ? h('button', { class: 'btn logout-btn', onclick: logoutNow, title: ACC.me.email }, 'יציאה מהחשבון') : null;
}
// Everything the server keeps about me, as one zip (spec: בית-אותיות-גיבוי-לפי-משתמש.md). Only for the signed-in user.
async function downloadMyData(e) {
  const b = e && e.target; if (b) { b.disabled = true; b.textContent = 'מכין…'; }
  try {
    const r = await fetch(FEATURES.api + '/api/me/export', { headers: { Authorization: 'Bearer ' + ACC.token } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'שגיאה');
    const url = URL.createObjectURL(await r.blob());
    const a = h('a', { href: url, download: `אותיות-הנתונים-שלי-${new Date().toISOString().slice(0, 10)}.zip` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (er) { alert(er.message); }
  if (b) { b.disabled = false; b.textContent = 'הורדת כל הנתונים שלי'; }
}
// What the app is, before signing in (parents and kindergarten staff). Etgar, 10.12.2026.
function aboutApp() {
  const wa = typeof CONTACT_WA !== 'undefined' && CONTACT_WA
    ? h('a', { class: 'btn wa-btn', href: `https://wa.me/${CONTACT_WA}?text=${encodeURIComponent('היי, לגבי אפליקציית אותיות: ')}`, target: '_blank', rel: 'noopener' }, '💬 בקשות, רעיונות ותקלות בוואטסאפ') : null;
  return h('details', { class: 'about-app', open: true },
    h('summary', {}, 'מה זו האפליקציה?'),
    h('p', {}, 'אותיות היא אפליקציה ללימוד קריאה ולתקשורת, לילדים בגיל 3–7, גם על הרצף האוטיסטי. הכול בעברית, בקצב של הילד/ה, בלי ציונים ובלי לחץ.'),
    h('ul', { class: 'acc-points' },
      h('li', {}, 'משחקי אותיות, צלילים ומילים, בקול שלכם ועם תמונות מהבית.'),
      h('li', {}, 'לוח תקשורת עם דפים לפי נושאים (אוכל, משחקים, רגשות ועוד), כמו באפליקציות תקשורת.'),
      h('li', {}, 'רצפים וסדר יום עם תמונות: בוקר, ערב, הולכים לגן.'),
      h('li', {}, 'דוח התקדמות להורים. ההתקדמות של הילד/ה נשארת במכשיר.'),
      h('li', {}, 'טאבלט של הילד/ה מתחבר לטלפון של ההורה בלי סיסמה.'),
      h('li', {}, 'גננות וקלינאיות: פותחות גן, שולחות ערכות מילים, וכל הורה מאשר בעצמו.')),
    h('p', { class: 'about-beta' }, '🚧 האפליקציה עדיין בפיתוח (גרסת ניסיון). יכולים להיות תקלות ושינויים. היא כלי עזר, ולא מחליפה טיפול או הערכה של קלינאית תקשורת.'),
    wa);
}
if (typeof FEATURES !== 'undefined' && FEATURES.accounts) accountRefresh();


// ---------- backups: only when accounts are on, the parent is signed in, and that switch is on ----------
const syncUrl = (kind, k) => FEATURES.api + '/api/sync/' + kind + '/' + encodeURIComponent(k);
const authHdr = () => ({ Authorization: 'Bearer ' + ACC.token });
const putBlob = (kind, key, blob, ver) => fetch(syncUrl(kind, key), { method: 'PUT', headers: { 'Content-Type': (blob.type || '').split(';')[0], 'X-Ver': ver || '', ...authHdr() }, body: blob }).catch(() => { /* next sync */ });

async function uploadRecording(key, blob) {
  if (!backupOn('recordings') || !/^(syl|letter|w|ui|aac):/.test(key)) return;
  await putBlob('recordings', key, blob);
}
async function syncRecordings() {
  if (!backupOn('recordings')) return;
  try {
    const { recordings } = await api('/api/sync/recordings');
    const remote = new Set(recordings.map(r => r.key)), rv = new Map(recordings.map(r => [r.key, r.ver]));
    for (const [k, b] of Object.entries(REC)) if (!remote.has(k)) await uploadRecording(k, b);
    // The parent's voice on a word ('wa:<word id>') and on a routine step ('ra:<step id>'), so a paired tablet gets it too.
    for (const [k, o] of await voiceItems()) if (o.audio && rv.get(k) !== String(o.audioV || '')) await putBlob('recordings', k, o.audio, String(o.audioV || ''));
    let got = 0;
    for (const r of recordings) if (!REC[r.key] && !/^(wa|ra):/.test(r.key)) {
      const res = await fetch(syncUrl('recordings', r.key), { headers: authHdr() });
      if (res.ok) { REC[r.key] = await res.blob(); RECV[r.key] = uid(); got++; }
    }
    if (got) await DB.set('recs', REC);
  } catch (e) { /* offline: next time */ }
}
async function voiceItems() {
  const out = (await DB.allWords()).map(w => ['wa:' + w.id, w]);
  for (const c of children) for (const r of (await DB.get('routines:' + c.id)) || []) for (const s of r.steps) out.push(['ra:' + s.id, s]);
  return out;
}
// Photos live on the word ('w:<id>'), the child profile ('c:<id>') or a routine step ('r:<id>', upload only);
// photoV is the version, so only changed photos go up.
async function syncPhotos() {
  if (!backupOn('photos')) return;
  try {
    const { photos } = await api('/api/sync/photos');
    const remote = new Map(photos.map(r => [r.key, r.ver]));
    const all = await DB.allWords();
    const items = [...all.map(w => ['w:' + w.id, w]), ...children.map(c => ['c:' + c.id, c])];
    for (const [k, o] of items) if (o.photo && remote.get(k) !== String(o.photoV || '')) await putBlob('photos', k, o.photo, String(o.photoV || ''));
    for (const c of children) for (const r of (await DB.get('routines:' + c.id)) || []) for (const s of r.steps)
      if (s.photo && remote.get('r:' + s.id) !== String(s.photoV || '')) await putBlob('photos', 'r:' + s.id, s.photo, String(s.photoV || ''));
    let kids = false;
    for (const [k, o] of items) if (!o.photo && remote.has(k)) {
      const res = await fetch(syncUrl('photos', k), { headers: authHdr() });
      if (!res.ok) continue;
      o.photo = await res.blob(); o.photoV = remote.get(k) || uid();
      if (k.startsWith('w:')) await DB.putWordRaw(o); else kids = true;
    }
    if (kids) await saveChildren();
  } catch (e) { /* offline: next time */ }
}
function syncBackups() { syncRecordings(); syncPhotos(); typeof pushContent === 'function' && pushContent(); }
// A changed word or profile photo goes up a few seconds later (only if the photos switch is on).
let _bkT = null;
DB.onChange = () => { if (!backupOn('photos')) return; clearTimeout(_bkT); _bkT = setTimeout(syncPhotos, 4000); };


// One-time "set your password" link (the operator created the account; the user types the password himself here).
const SETPW = new URLSearchParams(location.search).get('setpw');
if (SETPW && FEATURES.accounts) {
  history.replaceState(null, '', location.pathname); // the code is not left in the address bar or history
  window.addEventListener('load', () => setTimeout(() => setPasswordModal(SETPW), 700));
}
// Re-consent: when the terms version changes, the account waits until the user agrees again (or signs out).
function termsModal(version) {
  if (document.getElementById('terms-modal')) return;
  const agree = h('input', { type: 'checkbox' }), msg = h('p', { class: 'muted' });
  const ok = h('button', { class: 'btn primary', disabled: true }, 'מאשר/ת וממשיכים');
  agree.onchange = () => { ok.disabled = !agree.checked; };
  const ov = modal(h('h2', { id: 'terms-modal' }, 'תנאי השימוש עודכנו'),
    h('p', { class: 'muted' }, 'עדכנו את תנאי השימוש ומדיניות הפרטיות. כדי להמשיך להשתמש בחשבון ובגיבוי צריך לקרוא ולאשר את הנוסח החדש. האפליקציה עצמה במכשיר ממשיכה לעבוד גם בלי חשבון.'),
    h('label', { class: 'wrow acc-agree' }, agree, h('span', {}, 'קראתי ואני מסכים/ה ל', h('a', { href: 'terms.html', target: '_blank' }, 'תנאי השימוש ומדיניות הפרטיות המעודכנים'))),
    msg, h('div', { class: 'btns' }, ok, h('button', { class: 'btn', onclick: async () => {
      try { await api('/api/logout', 'POST'); } catch (e) { /* signed out anyway */ }
      ACC.token = null; ACC.me = null; ov.remove(); location.reload();
    } }, 'לא עכשיו, להתנתק')));
  ok.onclick = async () => {
    try {
      await api('/api/terms', 'POST', { agree_terms: true, terms_version: version });
      ov.remove(); await accountRefresh();
    } catch (e) { msg.textContent = e.message; }
  };
}

function setPasswordModal(code) {
  const pw = h('input', { type: 'password', dir: 'ltr', autocomplete: 'new-password', placeholder: 'סיסמה חדשה (8 תווים לפחות)', class: 'acc-in' });
  const agree = h('input', { type: 'checkbox' }), msg = h('p', { class: 'muted' });
  const ok = h('button', { class: 'btn primary', disabled: true }, 'לקבוע סיסמה ולהיכנס');
  agree.onchange = () => { ok.disabled = !agree.checked; };
  const ov = modal(h('h2', {}, 'קביעת סיסמה'),
    h('p', { class: 'muted' }, 'החשבון שלך כבר נוצר. בוחרים סיסמה, והקישור הזה מפסיק לעבוד.'), pw,
    h('label', { class: 'wrow acc-agree' }, agree, h('span', {}, 'קראתי ואני מסכים/ה ל', h('a', { href: 'terms.html', target: '_blank' }, 'תנאי השימוש ומדיניות הפרטיות'))),
    msg, h('div', { class: 'btns' }, ok));
  ok.onclick = async () => {
    try {
      const d = await api('/api/set-password', 'POST', { code, password: pw.value, agree_terms: true, terms_version: TERMS_VERSION });
      pw.value = ''; ACC.token = d.token; await accountRefresh(); ov.remove();
      if (typeof child !== 'undefined' && child) parentScreen();
      alert('הסיסמה נקבעה ונכנסת לחשבון. החשבון מופיע במסך ההורים.');
    } catch (e) { msg.textContent = e.message; }
  };
}
