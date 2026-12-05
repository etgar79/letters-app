'use strict';
// Pairing the child's tablet with the parent's account (design/PLAN-slp.md §4, RFC 8628 style, like a TV).
// The tablet has no password: it shows a 6-digit code, the parent approves it on their phone, and the tablet gets a
// device token that can only download the parent's recordings (letters, syllables, words, phrases). Nothing else.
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
// Download the parent's new or changed recordings into this device.
async function devicePull() {
  if (!FEATURES.accounts || !DEV.token) return 0;
  try {
    const r = await devFetch('/api/sync/recordings'); if (!r.ok) return 0;
    const { recordings } = await r.json();
    const seen = JSON.parse(localStorage.getItem('dev-recs') || '{}');
    let got = 0;
    for (const x of recordings) {
      const v = String(x.ver || x.updated_at);
      if (REC[x.key] && seen[x.key] === v) continue;
      const res = await devFetch('/api/sync/recordings/' + encodeURIComponent(x.key));
      if (!res.ok) continue;
      REC[x.key] = await res.blob(); RECV[x.key] = uid(); seen[x.key] = v; got++;
    }
    if (got) { await DB.set('recs', REC); localStorage.setItem('dev-recs', JSON.stringify(seen)); }
    localStorage.setItem('dev-pulled', String(Date.now()));
    return got;
  } catch (e) { return 0; }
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
      h('li', {}, 'הטבלט יקבל רק את ההקלטות בקול שלך (אותיות, צלילים, מילים ומשפטים), כשגיבוי ההקלטות מופעל בחשבון.'),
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
        DEV.token = x.token; localStorage.setItem('dev-name', x.name || 'טאבלט'); localStorage.removeItem('dev-recs');
        msg.textContent = 'מחובר! מקבל את ההקלטות…';
        const n = await devicePull();
        ov.remove(); alert(n ? `הטבלט מחובר. התקבלו ${n} הקלטות בקול שלך.` : 'הטבלט מחובר. הקלטות חדשות יגיעו לבד.'); parentScreen(); return;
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
    h('p', { class: 'muted' }, 'הטבלט יקבל רק את ההקלטות שלך מהגיבוי. הוא לא יראה את החשבון, את המייל או משהו אחר. אפשר לנתק בכל רגע כאן.'),
    c, name, msg,
    h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: async () => {
      try { await api('/api/device/approve', 'POST', { user_code: c.value, name: name.value }); localStorage.removeItem('pair-code'); ov.remove(); alert('אושר. הטבלט יתחבר בעוד כמה שניות.'); parentScreen(); setTimeout(() => { if (document.getElementById('pair-card')) parentScreen(); }, 8000); }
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
      try { const r = await devFetch('/api/device/me'); const me = await r.json(); if (!me.backups.recordings) note = 'בחשבון ההורה כבוי "גיבוי הקלטות", ולכן עוד לא מגיעות הקלטות. מפעילים אותו בטלפון.'; }
      catch (e) { if (!DEV.token) return draw(); }
      fill(h('h2', {}, '📱 הטבלט מחובר לחשבון ההורה'),
        h('p', { class: 'muted' }, `המכשיר "${DEV.name}" מקבל את ההקלטות בקול שלך מהטלפון. עדכון אחרון: ${at ? new Date(at).toLocaleString('he-IL') : '—'}.`),
        note ? h('p', {}, note) : null,
        h('div', { class: 'btns' },
          h('button', { class: 'btn', onclick: async () => { const n = await devicePull(); alert(n ? `התקבלו ${n} הקלטות` : 'אין הקלטות חדשות'); draw(); } }, 'לקבל עכשיו'),
          h('button', { class: 'btn', onclick: () => { if (confirm('לנתק את הטבלט הזה? ההקלטות שכבר התקבלו נשארות. כדי לבטל גם בשרת, מנתקים מהטלפון.')) { DEV.token = null; draw(); } } }, 'ניתוק')));
      return;
    }
    if (typeof ACC !== 'undefined' && ACC.me) {
      let devices = [];
      try { devices = (await api('/api/devices')).devices; } catch (e) { /* offline */ }
      fill(h('h2', {}, '📱 מכשירים מצומדים'),
        h('p', { class: 'muted' }, 'טאבלט של הילד/ה בלי סיסמה, שמקבל את ההקלטות בקול שלך. בטבלט: מסך הורה → "חיבור הטבלט לחשבון", ואז מקלידים כאן את הקוד שמופיע בו.'),
        devices.map(d => h('div', { class: 'wrow' }, h('span', { class: 'wtext' }, d.name || 'טאבלט'),
          h('small', { class: 'muted' }, 'פעילות: ' + (d.last_seen ? new Date(d.last_seen * 1000).toLocaleDateString('he-IL') : '—')),
          h('button', { class: 'btn small', onclick: async () => { if (!confirm(`לנתק את "${d.name}"? הוא יפסיק לקבל הקלטות.`)) return; try { await api('/api/devices/' + d.id, 'DELETE'); } catch (e) { alert(e.message); } draw(); } }, 'ניתוק'))),
        h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => approveDevice(localStorage.getItem('pair-code') || '') }, '+ חיבור טאבלט (קוד)')));
      return;
    }
    fill(h('h2', {}, '📱 חיבור הטבלט לחשבון'),
      h('p', { class: 'muted' }, 'אם זה הטבלט של הילד/ה: מחברים אותו לחשבון ההורה בלי סיסמה, והוא יקבל את ההקלטות בקול שלך שהוקלטו בטלפון.'),
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: pairThisDevice }, 'חיבור הטבלט לחשבון')));
  };
  draw();
  return box;
}

// Pull on start and every 10 minutes while the app is open; a pairing link opens the approve box after sign-in.
if (FEATURES.accounts) {
  window.addEventListener('load', () => {
    setTimeout(devicePull, 3000); setInterval(devicePull, 10 * 60 * 1000);
    if (localStorage.getItem('pair-code')) setTimeout(() => { if (typeof ACC !== 'undefined' && ACC.me) approveDevice(localStorage.getItem('pair-code')); }, 2500);
  });
}
