'use strict';
// Staff (kindergarten teacher / speech therapist), Etgar 05.12.2026. Only with accounts on.
// One-way: staff build a word kit (words, photos, their own voice) and send it to the families that connected with their code.
// Staff never see children, names, progress, recordings or photos of a family: only how many families and the alias each parent chose.
// Every permission is checked on the server (both sides); this file only shows what the server allows.
const STAFF_LINK_VERSION = 'staff-link-2026-12-05-v1'; // must match server.py
const STAFF = { links: [], inbox: [], at: 0, busy: false };
const inviteParam = new URLSearchParams(location.search).get('staff');
if (inviteParam) localStorage.setItem('staff-invite', inviteParam.toUpperCase().slice(0, 12));
// A gan's own join link adds &gan=<name>: the family lands straight in that gan.
const ganParam = new URLSearchParams(location.search).get('gan');
if (inviteParam) ganParam ? localStorage.setItem('staff-gan', ganParam.slice(0, 40)) : localStorage.removeItem('staff-gan');
const joinLink = (code, gan) => 'https://abc.1979.co.il/?' + (ACCOUNTS_PUBLIC ? '' : 'beta&') + 'staff=' + code + (gan ? '&gan=' + encodeURIComponent(gan) : '');
async function shareLink(text) {
  if (navigator.share) { try { await navigator.share({ title: 'אותיות', text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); alert('הקישור הועתק'); } catch (e) { prompt('להעתיק:', text); }
}

async function refreshStaff(redraw) {
  if (!FEATURES.accounts || !ACC.me || STAFF.busy) return;
  STAFF.busy = true;
  try {
    const before = JSON.stringify([STAFF.links, STAFF.inbox]);
    const [l, i] = await Promise.all([api('/api/links'), api('/api/inbox')]);
    STAFF.links = l.links; STAFF.inbox = i.inbox; STAFF.at = Date.now();
    if (child) for (const it of STAFF.inbox.filter(x => x.auto_approve)) await acceptKit(it, null, null);
    if (redraw && before !== JSON.stringify([STAFF.links, STAFF.inbox]) && document.getElementById('staff-links')) parentScreen();
  } catch (e) { /* offline: next time */ } finally { STAFF.busy = false; }
}
const staffStale = () => Date.now() - STAFF.at > 30000;

// ---------- parent: receiving kits ----------
// Words from a kit go to the chosen child's queue. The staff voice is kept apart (staffAudio), so the parent's own voice is never overwritten.
async function importStaffKit(pack, from, kid, keep) {
  const all = (await DB.allWords()).filter(w => w.childId === kid.id);
  const byText = new Map(all.map(w => [stripNiqqud(w.text), w]));
  let order = Date.now(), added = 0;
  for (const [i, raw] of pack.words.entries()) {
    if (keep && !keep.has(i)) continue;
    const d = await dec({ ...raw, photo: raw.photo || null, audio: raw.audio || null });
    const have = byText.get(stripNiqqud(d.text));
    if (have) {
      let ch = false;
      if (d.audio && !have.staffAudio) { have.staffAudio = d.audio; have.staffAudioV = uid(); have.staffFrom = from; ch = true; }
      if (d.photo && !have.photo) { have.photo = d.photo; have.photoV = uid(); ch = true; }
      if (ch) await DB.putWord(have);
      continue;
    }
    const rec = { id: uid(), childId: kid.id, text: d.text, emoji: d.emoji || '', photo: d.photo, photoV: uid(), audio: null, audioV: uid(),
      staffAudio: d.audio, staffAudioV: uid(), staffFrom: from,
      audioFile: typeof d.audioFile === 'string' && /^words\/[a-z]+\.mp3$/.test(d.audioFile) ? d.audioFile : null,
      status: 'queue', streak: 0, order: order++ };
    await DB.putWord(rec); byText.set(stripNiqqud(d.text), rec); added++;
  }
  if (child && kid.id === child.id) { words = (await DB.allWords()).filter(w => w.childId === child.id); words.sort((a, b) => a.order - b.order); await promoteIfRoom(); }
  return added;
}
async function acceptKit(it, kid, keep) {
  const pack = await api('/api/inbox/' + it.id);
  await importStaffKit(pack, it.staff_name, kid || child, keep);
  await api('/api/inbox/' + it.id, 'POST', { accept: true });
  STAFF.inbox = STAFF.inbox.filter(x => x.id !== it.id);
}
async function declineKit(it) {
  try { await api('/api/inbox/' + it.id, 'POST', { accept: false }); } catch (e) { /* gone already */ }
  STAFF.inbox = STAFF.inbox.filter(x => x.id !== it.id);
  parentScreen();
}
async function previewKit(it) {
  let pack;
  try { pack = await api('/api/inbox/' + it.id); } catch (e) { alert(e.message); return; }
  const keep = new Set(pack.words.map((_, i) => i));
  const rows = pack.words.map((w, i) => h('label', { class: 'wrow' },
    h('input', { type: 'checkbox', checked: true, onchange: e => (e.target.checked ? keep.add(i) : keep.delete(i)) }),
    w.photo ? h('img', { class: 'thumb', src: w.photo, alt: '' }) : h('span', { class: 'thumb emoji' }, w.emoji || '❔'),
    h('span', { class: 'wtext' }, w.text),
    w.audio ? h('button', { class: 'btn small', onclick: e => { e.preventDefault(); player.src = w.audio; player.play().catch(() => {}); } }, '▶ קול') : null));
  const pick = children.length > 1 ? h('select', { class: 'acc-in' }, children.map(c => h('option', { value: c.id, selected: c.id === child.id }, c.name))) : null;
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal acc-modal' },
    h('h2', {}, `📦 ${it.title}`),
    h('p', { class: 'muted' }, `מאת ${it.staff_name}. המילים שמסומנות ייכנסו לתור המילים${pick ? ' של:' : ` של ${child.name}`}. אפשר להוריד סימון ממילה כדי לא להוסיף אותה, ולמחוק מילים גם אחר כך.`),
    pick, h('div', { class: 'kit-rows' }, rows),
    h('div', { class: 'btns' },
      h('button', { class: 'btn primary', onclick: async () => {
        if (!keep.size) { alert('צריך לסמן לפחות מילה אחת, או לדחות את הערכה'); return; }
        const kid = pick ? children.find(c => c.id === pick.value) : child;
        try { await acceptKit(it, kid, keep); } catch (e) { alert(e.message); return; }
        ov.remove(); parentScreen();
      } }, 'לאשר ולהוסיף'),
      h('button', { class: 'btn', onclick: () => { ov.remove(); declineKit(it); } }, 'לדחות'),
      h('button', { class: 'btn', onclick: () => ov.remove() }, 'אחר כך'))));
  document.body.append(ov);
}
function inboxCard() {
  if (!FEATURES.accounts || !ACC.me) return null;
  if (staffStale()) setTimeout(() => refreshStaff(true), 0);
  if (!STAFF.inbox.length) return null;
  return h('div', { class: 'card kit-inbox' }, STAFF.inbox.map(it => h('div', { class: 'kit-in' },
    h('span', { class: 'kit-icon' }, '📦'),
    h('div', { class: 'kit-txt' }, h('b', {}, `התקבלה ערכה חדשה מ${it.staff_name}`), h('br'), h('small', {}, `«${it.title}» · ${it.n_words} מילים`)),
    h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => previewKit(it) }, 'לראות ולאשר'), h('button', { class: 'btn', onclick: () => declineKit(it) }, 'לדחות')))));
}

// ---------- parent: connecting to a teacher / therapist ----------
const LINK_POINTS = [
  'הגננת או הקלינאית תוכל רק לשלוח לך ערכות מילים (מילים, תמונות והקלטות בקול שלה).',
  'היא לא רואה את הילד/ה: לא שם, לא התקדמות, לא ההקלטות ולא התמונות שלך. היא רואה רק את הכינוי שבחרת למטה.',
  'משפחות אחרות לא רואות אותך, ואת/ה לא רואה אותן.',
  'כל ערכה מגיעה לאישור שלך לפני שהיא נכנסת. אפשר לבחור אישור אוטומטי, והוא כבוי מראש.',
  'אפשר לנתק בכל רגע במסך הזה.',
];
function connectStaff() {
  const gan = localStorage.getItem('staff-gan') || '';
  const code = h('input', { class: 'acc-in', dir: 'ltr', placeholder: 'קוד, למשל K7Q4M2XA', value: localStorage.getItem('staff-invite') || '', autocapitalize: 'characters' });
  const alias = h('input', { class: 'acc-in', placeholder: 'הכינוי שהיא תראה, למשל: משפחת י.', maxlength: 30 });
  const perm = h('input', { type: 'checkbox' }), agree = h('input', { type: 'checkbox' });
  const msg = h('p', { class: 'muted' });
  const ok = h('button', { class: 'btn primary', disabled: true }, 'לחבר');
  const upd = () => { ok.disabled = !(perm.checked && agree.checked); };
  perm.onchange = upd; agree.onchange = upd;
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal acc-modal' },
    h('h2', {}, gan ? `הצטרפות ל${gan}` : 'חיבור לגננת / קלינאית'),
    h('p', { class: 'muted' }, gan ? 'הצטרפות לגן מחברת אותך לגננת, ומאפשרת לה לשלוח לגן ערכות מילים. כל ערכה מגיעה לאישור שלך.' : 'מקבלים את הקוד ממנה (או מקישור ששלחה).'), code, alias,
    h('ul', { class: 'acc-points' }, LINK_POINTS.map(p => h('li', {}, p))),
    h('label', { class: 'wrow acc-agree' }, perm, h('span', {}, 'מותר לה לשלוח לי ערכות מילים')),
    h('label', { class: 'wrow acc-agree' }, agree, h('span', {}, 'קראתי ואני מסכים/ה')),
    msg, h('div', { class: 'btns' }, ok, h('button', { class: 'btn', onclick: () => ov.remove() }, 'ביטול'))));
  ok.onclick = async () => {
    try {
      const d = await api('/api/links', 'POST', { code: code.value, alias: alias.value, perms: ['kits'], agreed: true, version: STAFF_LINK_VERSION, gan: gan || undefined });
      localStorage.removeItem('staff-invite'); localStorage.removeItem('staff-gan'); ov.remove(); STAFF.at = 0; await refreshStaff(false);
      alert(d.gan ? `הצטרפת ל${d.gan} (${d.staff_name}). ערכות מהגן יופיעו כאן לאישור.` : `מחובר/ת ל${d.staff_name}. ערכות ממנה יופיעו כאן לאישור.`); parentScreen();
    } catch (e) { msg.textContent = e.message; }
  };
  document.body.append(ov);
}
function staffLinksCard() {
  if (!FEATURES.accounts || !ACC.me) return null;
  const hasStaffVoice = words.some(w => w.staffAudio);
  const voiceSeg = (STAFF.links.length || hasStaffVoice) ? h('div', { class: 'wrow' }, h('span', { class: 'wtext' }, 'איזה קול קודם במילים'),
    h('select', { onchange: async e => { S.voiceOrder = e.target.value; await DB.set('settings:' + child.id, S); } },
      [['mine', 'הקול שלי'], ['staff', 'קול הגננת / הקלינאית'], ['ready', 'הקול המוכן']].map(([v, t]) => h('option', { value: v, selected: (S.voiceOrder || 'mine') === v }, t)))) : null;
  return h('div', { class: 'card', id: 'staff-links' }, h('h2', {}, 'גננת / קלינאית'),
    h('p', { class: 'muted' }, 'הצוות יכול רק לשלוח לך ערכות מילים, באישור שלך. הצוות לא רואה שום דבר על הילד/ה.'),
    STAFF.links.map(l => h('div', { class: 'link-row' },
      h('div', {}, h('b', {}, l.staff_name), l.grp ? h('span', { class: 'chip on gan-chip' }, '🏫 ' + l.grp) : null, h('br'), h('small', { class: 'muted' }, `רואה אותך בתור: ${l.alias}`)),
      h('label', { class: 'acc-switch' }, h('input', { type: 'checkbox', checked: l.auto_approve, onchange: async e => {
        try { await api('/api/links/' + l.id, 'POST', { auto_approve: e.target.checked }); l.auto_approve = e.target.checked; } catch (er) { alert(er.message); }
      } }), h('span', {}, 'לאשר אוטומטית ערכות ממנה')),
      h('button', { class: 'btn', onclick: async () => {
        if (!confirm(`לנתק את ${l.staff_name}? ערכות שעוד לא אישרת יימחקו, ומה שכבר נכנס נשאר.`)) return;
        try { await api('/api/links/' + l.id, 'DELETE'); } catch (e) { alert(e.message); }
        STAFF.at = 0; await refreshStaff(false); parentScreen();
      } }, 'ניתוק'))),
    voiceSeg,
    h('div', { class: 'btns' }, h('button', { class: 'btn' + (localStorage.getItem('staff-invite') ? ' primary' : ''), onclick: connectStaff },
      localStorage.getItem('staff-gan') ? `+ הצטרפות ל${localStorage.getItem('staff-gan')}` : '+ הצטרפות לגן / חיבור לגננת או קלינאית')));
}

// ---------- account card extras: become staff (admin approves) / open the staff screen ----------
function staffAccountRow() {
  if (!ACC.me) return null;
  if (ACC.me.role === 'staff') return h('button', { class: 'btn primary', onclick: staffScreen }, 'מסך צוות');
  if (ACC.me.role === 'staff_pending') return h('p', { class: 'muted' }, `בקשת חשבון צוות (${ACC.me.staff_name}) ממתינה לאישור המנהל.`);
  if (ACC.me.role === 'staff_blocked') return null;
  return h('button', { class: 'btn', onclick: requestStaff }, 'אני גננת / קלינאית');
}
function requestStaff() {
  const name = h('input', { class: 'acc-in', placeholder: 'השם שההורים יראו, למשל: הגננת רונית, גן חבצלת', maxlength: 40 });
  const agree = h('input', { type: 'checkbox' }), msg = h('p', { class: 'muted' });
  const ok = h('button', { class: 'btn primary', disabled: true }, 'לשלוח בקשה');
  agree.onchange = () => { ok.disabled = !agree.checked; };
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal acc-modal' },
    h('h2', {}, 'חשבון צוות'),
    h('ul', { class: 'acc-points' },
      h('li', {}, 'חשבון צוות מאפשר לשלוח ערכות מילים (מילים, תמונות והקלטות בקול שלך) למשפחות שהתחברו אלייך בקוד שלך.'),
      h('li', {}, 'כל ערכה מגיעה להורה לאישור. לא רואים שום מידע על הילדים או על המשפחות, רק כמה משפחות מחוברות והכינוי שכל הורה בחר.'),
      h('li', {}, 'את/ה אחראי/ת לתוכן שאת/ה שולח/ת ולזכויות בו: יש לך רשות להשתמש בכל תמונה וקול, ואין בתמונות ילדים או אנשים שלא הסכימו.'),
      h('li', {}, 'המנהל מאשר כל חשבון צוות לפני שאפשר להשתמש בו.')),
    name, h('label', { class: 'wrow acc-agree' }, agree, h('span', {}, 'קראתי ואני מסכים/ה, ול', h('a', { href: 'terms.html', target: '_blank' }, 'תנאי השימוש'))),
    msg, h('div', { class: 'btns' }, ok, h('button', { class: 'btn', onclick: () => ov.remove() }, 'ביטול'))));
  ok.onclick = async () => {
    try { await api('/api/staff/request', 'POST', { name: name.value }); ACC.me.role = 'staff_pending'; ACC.me.staff_name = name.value.trim(); ov.remove(); parentScreen(); }
    catch (e) { msg.textContent = e.message; }
  };
  document.body.append(ov);
}

// ---------- QR for the staff code (qrcode.js, MIT, Kazuhiko Arase; works offline) ----------
function qrBox(text, cls) {
  const box = h('div', { class: cls, role: 'img', 'aria-label': 'קוד QR לחיבור' });
  try { const q = qrcode(0, 'M'); q.addData(text); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); }
  catch (e) { return null; }
  return box;
}
function showQr(text, code, title) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } }, h('div', { class: 'modal acc-modal qr-modal' },
    h('h2', {}, title || 'סורקים במצלמה של הטלפון'), title ? h('p', { class: 'muted' }, 'סורקים במצלמה של הטלפון') : null, qrBox(text, 'staff-qr big'),
    h('div', { class: 'staff-code', dir: 'ltr' }, code.slice(0, 4) + ' ' + code.slice(4)),
    h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: () => ov.remove() }, 'סגירה'))));
  document.body.append(ov);
}

// ---------- staff screen ----------
async function staffScreen() {
  player.pause();
  let me, kits;
  try { [me, { kits }] = await Promise.all([api('/api/staff/me'), api('/api/staff/kits')]); }
  catch (e) { alert(e.message); return parentScreen(); }
  const groups = me.groups || [...new Set(me.families.map(f => f.grp).filter(Boolean))];
  const link = joinLink(me.code);  // while accounts are in beta the link must turn them on
  const canGroups = (me.perms || []).includes('groups');
  const ganName = h('input', { class: 'acc-in', placeholder: 'שם הגן, למשל: גן חבצלת', maxlength: 40 });
  const ganMsg = h('p', { class: 'muted' });
  const gansCard = canGroups ? h('div', { class: 'card', id: 'gans' }, h('h2', {}, '🏫 הגנים שלי'),
    h('p', { class: 'muted' }, 'לכל גן יש קישור וקוד QR משלו. הורה שמצטרף דרכם נכנס ישר לגן, ואפשר לשלוח ערכה רק לגן הזה. ההורים בגן לא רואים זה את זה.'),
    groups.map(g => h('div', { class: 'wrow' }, h('span', { class: 'wtext' }, g), h('small', { class: 'muted' }, `${me.families.filter(f => f.grp === g).length} משפחות`),
      h('button', { class: 'btn small', onclick: () => shareLink(`להצטרף ל${g} באפליקציית אותיות: ${joinLink(me.code, g)}`) }, 'קישור להצטרפות'),
      h('button', { class: 'btn small', onclick: () => showQr(joinLink(me.code, g), me.code, `הצטרפות ל${g}`) }, 'QR'),
      h('button', { class: 'icon', 'aria-label': 'מחיקת הגן', onclick: async () => {
        if (!confirm(`למחוק את "${g}"? המשפחות שבו נשארות מחוברות אלייך, בלי גן.`)) return;
        try { await api('/api/staff/groups', 'DELETE', { name: g }); } catch (e) { alert(e.message); } staffScreen(); } }, '✕'))),
    groups.length ? null : h('p', {}, 'עוד אין גנים. יוצרים גן ושולחים להורים את הקישור שלו.'),
    h('div', { class: 'btns' }, ganName, h('button', { class: 'btn primary', onclick: async () => {
      if (!ganName.value.trim()) { ganMsg.textContent = 'צריך שם לגן'; return; }
      try { await api('/api/staff/groups', 'POST', { name: ganName.value }); staffScreen(); } catch (e) { ganMsg.textContent = e.message; } } }, '+ גן חדש')), ganMsg) : null;
  const fmt = s => new Date(s * 1000).toLocaleDateString('he-IL');
  // the kit: words from this device (the staff member's own words, photos and recordings)
  const picks = new Set();
  const voiceOf = w => w.audio || (w.audioFile && REC['w:' + w.audioFile]) || null;
  const rows = words.map(w => h('label', { class: 'wrow' },
    h('input', { type: 'checkbox', onchange: e => (e.target.checked ? picks.add(w.id) : picks.delete(w.id)) }),
    thumb(w), h('span', { class: 'wtext' }, w.text), voiceOf(w) ? h('small', { class: 'muted' }, '🎙 קול שלך') : null));
  const title = h('input', { class: 'acc-in', placeholder: 'שם הערכה, למשל: חנוכה', maxlength: 60 });
  const to = h('select', { class: 'acc-in' }, h('option', { value: 'all' }, `כל המשפחות (${me.families.length})`),
    groups.map(g => h('option', { value: g }, `רק ל${g} (${me.families.filter(f => f.grp === g).length})`)));
  const sendMsg = h('p', { class: 'muted' });
  const send = async () => {
    if (!title.value.trim()) { sendMsg.textContent = 'צריך שם לערכה'; return; }
    if (!picks.size) { sendMsg.textContent = 'צריך לבחור לפחות מילה אחת'; return; }
    sendMsg.textContent = 'שולח…';
    const out = [];
    for (const w of words.filter(x => picks.has(x.id))) {
      const v = voiceOf(w);
      out.push({ text: w.text, emoji: w.emoji || '', photo: w.photo ? await blobToDataUrl(w.photo) : null, audio: v ? await blobToDataUrl(v) : null, audioFile: w.audioFile || null });
    }
    try { const d = await api('/api/staff/kits', 'POST', { title: title.value, words: out, to: to.value }); alert(`נשלח ל-${d.families} משפחות. כל הורה יאשר בעצמו.`); staffScreen(); }
    catch (e) { sendMsg.textContent = e.message; }
  };
  screen(h('section', { class: 'parent staff' },
    h('div', { class: 'parent-top' }, h('h1', {}, `מסך צוות · ${me.name}`), h('div', { class: 'btns top-btns' }, logoutBtn(), h('button', { class: 'btn', onclick: parentScreen }, 'חזרה'))),
    h('div', { class: 'card' }, h('h2', {}, 'הקוד שלך להורים'),
      h('div', { class: 'staff-code', dir: 'ltr' }, me.code.slice(0, 4) + ' ' + me.code.slice(4)),
      qrBox(link, 'staff-qr'),
      h('p', { class: 'muted' }, 'ההורה סורק את הקוד במצלמה של הטלפון, או מזין את הקוד באפליקציה: מסך הורה → גננת / קלינאית. ההורה בוחר/ת אם לאשר. אפשר גם לשלוח קישור.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', onclick: () => shareLink(`להתחבר אליי באפליקציית אותיות: ${link}`) }, 'שליחת קישור להורים'),
        h('button', { class: 'btn', onclick: () => showQr(link, me.code) }, 'הצגת QR גדול'),
        h('button', { class: 'btn', onclick: async () => { if (!confirm('ליצור קוד חדש? הקוד הישן יפסיק לעבוד לחיבורים חדשים. משפחות שכבר מחוברות נשארות.')) return; await api('/api/staff/code', 'POST'); staffScreen(); } }, 'קוד חדש'))),
    gansCard,
    h('div', { class: 'card' }, h('h2', {}, `משפחות מחוברות: ${me.families.length}`),
      h('p', { class: 'muted' }, 'רואים רק את הכינוי שכל הורה בחר. אין גישה לילדים, להתקדמות או לתוכן של המשפחות. אפשר לשייך לקבוצה (למשל "גן חבצלת") כדי לשלוח רק לה.'),
      me.families.map(f => h('div', { class: 'wrow' }, h('span', { class: 'wtext' }, f.alias),
        canGroups ? h('select', { class: 'grp-in', 'aria-label': 'גן', onchange: async e => { await api(`/api/staff/links/${f.id}/group`, 'POST', { group: e.target.value }); staffScreen(); } },
          h('option', { value: '' }, 'בלי גן'), [...new Set([...groups, ...(f.grp ? [f.grp] : [])])].map(g => h('option', { value: g, selected: f.grp === g }, g))) : null)),
      me.families.length ? null : h('p', {}, 'עוד אין משפחות. שולחים להורים את הקוד או את הקישור.')),
    h('div', { class: 'card' }, h('h2', {}, 'ערכה חדשה'),
      h('p', { class: 'muted' }, 'בוחרים מילים מהמכשיר הזה, עם התמונות וההקלטות שלך (אפשר להקליט קודם ב"להקליט את הכל" או בעריכת מילה). כל הורה מקבל ומאשר בעצמו.'),
      title, to, h('div', { class: 'kit-rows' }, rows), sendMsg,
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: send, disabled: !me.families.length }, 'שליחה במכה אחת'))),
    h('div', { class: 'card' }, h('h2', {}, 'ערכות ששלחת'),
      kits.length ? kits.map(k => h('div', { class: 'wrow' }, h('span', { class: 'wtext' }, `${k.title} · ${k.n_words} מילים · ${fmt(k.created_at)}`),
        h('small', { class: 'muted' }, `✔ ${k.accepted || 0} אישרו · ⏳ ${k.pending || 0} ממתינות · ✖ ${k.declined || 0} דחו`))) : h('p', { class: 'muted' }, 'עוד לא נשלחו ערכות.'))));
}
