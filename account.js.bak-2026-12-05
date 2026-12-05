'use strict';
// Parent account (only when FEATURES.accounts is on). Only the parent's email reaches the server; child data stays on the device.
const ACC = {
  get token() { return localStorage.getItem('acc-token'); },
  set token(v) { v ? localStorage.setItem('acc-token', v) : localStorage.removeItem('acc-token'); },
  me: null,
};
async function api(path, method = 'GET', body) {
  const r = await fetch(FEATURES.api + path, { method, headers: { 'Content-Type': 'application/json', ...(ACC.token ? { Authorization: 'Bearer ' + ACC.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'שגיאה');
  return d;
}
async function accountRefresh() {
  if (!FEATURES.accounts || !ACC.token) return;
  try { ACC.me = await api('/api/me'); api('/api/ping', 'POST').catch(() => {}); syncRecordings(); } catch (e) { ACC.me = null; ACC.token = null; }
}
function accountCard() {
  if (!FEATURES.accounts) return null;
  if (ACC.me) {
    return h('div', { class: 'card' }, h('h2', {}, 'חשבון'),
      h('p', {}, 'מחובר/ת בתור ', h('b', { dir: 'ltr' }, ACC.me.email)),
      h('div', { class: 'btns' },
        ACC.me.admin ? h('a', { class: 'btn primary', href: 'admin.html' }, 'ניהול משתמשים') : null,
        h('button', { class: 'btn', onclick: async () => { try { await api('/api/logout', 'POST'); } catch (e) { /* signed out anyway */ } ACC.token = null; ACC.me = null; parentScreen(); } }, 'התנתקות')));
  }
  const email = h('input', { type: 'email', dir: 'ltr', autocomplete: 'email', placeholder: 'name@example.com', class: 'acc-in' });
  const pw = h('input', { type: 'password', dir: 'ltr', autocomplete: 'current-password', placeholder: 'סיסמה (8 תווים לפחות)', class: 'acc-in' });
  const msg = h('p', { class: 'muted' }, 'מה נשמר בחשבון: המייל שלך, מספרי התקדמות (אילו אותיות ומילים, וכמה הצליחו), והקלטות הקול שלך, כדי שיהיו מגובות ויגיעו גם לטבלט המצומד. תמונות לא נשמרות אצלנו: הן עוברות ישירות מהטלפון לטבלט ונמחקות מהשרת מיד כשהגיעו. כל השאר נשאר במכשיר.');
  const go = async kind => {
    try { ACC.token = (await api('/api/' + kind, 'POST', { email: email.value, password: pw.value })).token; pw.value = ''; await accountRefresh(); parentScreen(); }
    catch (e) { msg.textContent = e.message; }
  };
  return h('div', { class: 'card' }, h('h2', {}, 'חשבון הורה'), msg, email, pw,
    h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => go('login') }, 'כניסה'), h('button', { class: 'btn', onclick: () => go('signup') }, 'הרשמה')));
}
if (typeof FEATURES !== 'undefined' && FEATURES.accounts) accountRefresh();


// The parent's voice recordings are backed up in their account and come back on a new device / the paired tablet.
// Only when accounts are on and the parent is signed in. Photos are not uploaded.
const recUrl = k => FEATURES.api + '/api/sync/recordings/' + encodeURIComponent(k);
const authHdr = () => ({ Authorization: 'Bearer ' + ACC.token });
async function uploadRecording(key, blob) {
  if (!FEATURES.accounts || !ACC.me || !/^(syl|letter|w|ui):/.test(key)) return;
  try { await fetch(recUrl(key), { method: 'PUT', headers: { 'Content-Type': (blob.type || 'audio/webm').split(';')[0], ...authHdr() }, body: blob }); } catch (e) { /* tries again on the next sync */ }
}
async function syncRecordings() {
  if (!FEATURES.accounts || !ACC.me) return;
  try {
    const { recordings } = await api('/api/sync/recordings');
    const remote = new Set(recordings.map(r => r.key));
    for (const [k, b] of Object.entries(REC)) if (!remote.has(k)) await uploadRecording(k, b);
    let got = 0;
    for (const r of recordings) if (!REC[r.key]) {
      const res = await fetch(recUrl(r.key), { headers: authHdr() });
      if (res.ok) { REC[r.key] = await res.blob(); RECV[r.key] = uid(); got++; }
    }
    if (got) await DB.set('recs', REC);
  } catch (e) { /* offline: next time */ }
}
