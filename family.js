'use strict';
// More than one parent per family (spec: _מפה\אפיונים\בית-אותיות-כמה-הורים.md, Etgar 10.12.2026).
// The parent who opened the family invites with a one-time code (24 hours). The other parent signs in with their own
// email and joins; from then on both see the same children, recordings, photos, tablets and kindergarten link.
// Only the one who opened the family removes parents or deletes the cloud backup; a parent who joined can leave.
const FAMILY_PARAM = new URLSearchParams(location.search).get('family');
if (FAMILY_PARAM) {
  localStorage.setItem('family-code', FAMILY_PARAM.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8));
  history.replaceState(null, '', location.pathname); // the code is not left in the address bar
}
const famLink = code => 'https://abc.1979.co.il/?family=' + code;

function familyCard() {
  if (!FEATURES.accounts || typeof ACC === 'undefined' || !ACC.me || ACC.me.role !== 'parent') return null;
  const box = h('div', { class: 'card fam-card', id: 'family-card' }, h('h2', {}, '👨‍👩‍👧 ההורים במשפחה'), h('p', { class: 'muted' }, 'טוען…'));
  const draw = async () => {
    let f;
    try { f = await api('/api/family'); } catch (e) { box.replaceChildren(h('h2', {}, '👨‍👩‍👧 ההורים במשפחה'), h('p', { class: 'muted' }, e.message)); return; }
    const many = f.members.length > 1;
    const rows = f.members.map(m => h('div', { class: 'wrow fam-row' },
      h('span', { class: 'wtext', dir: 'ltr' }, m.email),
      h('small', { class: 'muted' }, m.id === f.me ? (m.owner && many ? 'את/ה · פתחת את המשפחה' : 'את/ה') : m.owner ? 'פתח/ה את המשפחה' : 'הצטרף/ה ' + new Date(m.joined * 1000).toLocaleDateString('he-IL')),
      f.owner && !m.owner ? h('button', { class: 'btn small', onclick: async () => {
        if (!(await confirmBox('להסיר את ההורה מהמשפחה?', `${m.email} לא יראה יותר את הילדים, ההקלטות והתמונות של המשפחה. מה שכבר בטלפון שלו נשאר שם. אפשר להזמין שוב בכל רגע.`, 'להסיר'))) return;
        try { await api('/api/family/members/' + m.id, 'DELETE'); } catch (e) { alert(e.message); }
        await accountRefresh(); draw();
      } }, 'הסרה') : null));
    const btns = [];
    if (f.owner) {
      if (f.members.length < f.max) btns.push(h('button', { class: 'btn primary', onclick: inviteParent }, '+ הוספת הורה נוסף'));
      if (!many) btns.push(h('button', { class: 'btn', onclick: () => joinFamily('') }, 'יש לי קוד הצטרפות'));
    } else {
      btns.push(h('button', { class: 'btn', onclick: async () => {
        if (!(await confirmBox('לעזוב את המשפחה?', 'לא תראה/י יותר את הילדים, ההקלטות והתמונות של המשפחה בענן. מה שכבר בטלפון הזה נשאר בו. אפשר להצטרף שוב עם קוד חדש.', 'לעזוב'))) return;
        try { await api('/api/family/leave', 'POST'); } catch (e) { alert(e.message); }
        await accountRefresh(); parentScreen();
      } }, 'עזיבת המשפחה'));
    }
    box.replaceChildren(...[h('h2', {}, '👨‍👩‍👧 ההורים במשפחה'),
      h('p', { class: 'muted' }, many
        ? 'כל ההורים כאן רואים ועורכים את אותם ילדים, מילים, רצפים, לוח תקשורת, הקלטות ותמונות. שינוי בטלפון אחד מגיע לשני תוך כמה דקות.'
        : 'אפשר להוסיף הורה נוסף (או סבתא, מטפלת). כל אחד נכנס עם המייל והסיסמה שלו, ושניכם רואים את אותם ילדים, הקלטות ותמונות.'),
      ...rows,
      many && f.owner ? h('p', { class: 'muted' }, 'רק מי שפתח את המשפחה יכול להסיר הורים או למחוק את הגיבוי בענן.') : null,
      many && !f.owner ? h('p', { class: 'muted' }, 'הגיבוי בענן שייך למשפחה. רק מי שפתח אותה יכול להסיר הורים או למחוק את הגיבוי.') : null,
      h('div', { class: 'btns' }, ...btns)].filter(Boolean));
    if (many && typeof pushContent === 'function') pushContent();  // a parent just joined: send them this phone's children
    const pending = localStorage.getItem('family-code');
    if (pending && f.owner && !many && !document.getElementById('fam-join')) joinFamily(pending);
  };
  draw();
  return box;
}

async function inviteParent() {
  let d;
  try { d = await api('/api/family/invite', 'POST'); } catch (e) { return alert(e.message); }
  const link = famLink(d.code);
  const share = navigator.share ? h('button', { class: 'btn', onclick: () => navigator.share({ title: 'אותיות', text: 'הזמנה למשפחה שלנו באפליקציית אותיות. קוד: ' + d.code, url: link }).catch(() => {}) }, 'שליחה בוואטסאפ / הודעה') : null;
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal acc-modal qr-modal' },
    h('h2', {}, 'הזמנת הורה נוסף'),
    h('p', {}, 'בטלפון של ההורה השני: סורקים את הברקוד, או נכנסים לאפליקציה → מסך הורה → נרשמים או נכנסים עם המייל שלהם → "יש לי קוד הצטרפות" ומקלידים:'),
    typeof qrBox === 'function' ? qrBox(link, 'staff-qr') : null,
    h('div', { class: 'staff-code', dir: 'ltr' }, d.code.slice(0, 4) + ' ' + d.code.slice(4)),
    h('ul', { class: 'acc-points' },
      h('li', {}, `הקוד עובד פעם אחת, ${d.hours} שעות. קוד חדש מבטל את הקודם.`),
      h('li', {}, 'ההורה השני יראה ויערוך את כל הילדים, ההקלטות והתמונות של המשפחה.'),
      h('li', {}, 'אפשר להסיר אותו מכאן בכל רגע.')),
    h('div', { class: 'btns' }, share, h('button', { class: 'btn primary', onclick: () => { ov.remove(); parentScreen(); } }, 'סגירה'))));
  document.body.append(ov);
}

function joinFamily(code = '') {
  const inp = h('input', { class: 'acc-in', dir: 'ltr', maxlength: 9, placeholder: '8 תווים, למשל AB3K 7QZP', value: code, autocapitalize: 'characters' });
  const msg = h('p', { class: 'muted' }, 'את הקוד מקבלים מההורה שכבר משתמש באפליקציה: אצלו במסך הורה → "ההורים במשפחה" → "הוספת הורה נוסף".');
  const close = () => { localStorage.removeItem('family-code'); ov.remove(); };
  const step2 = owner => {
    body.replaceChildren(
      h('p', {}, 'להצטרף למשפחה של ', h('b', { dir: 'ltr' }, owner), '?'),
      h('ul', { class: 'acc-points' },
        h('li', {}, 'תראו את אותם ילדים, מילים, רצפים, לוח תקשורת, הקלטות ותמונות, ותוכלו לערוך אותם.'),
        h('li', {}, 'מה שכבר בטלפון הזה נשאר בו, ויתווסף למשפחה.'),
        h('li', {}, 'אפשר לעזוב בכל רגע.')),
      msg,
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: async () => {
        try { await api('/api/family/join', 'POST', { code: inp.value, confirm: true }); }
        catch (e) { msg.textContent = e.message; return; }
        close(); await accountRefresh();
        const n = typeof familyPull === 'function' ? await familyPull() : 0;
        alert(n ? 'הצטרפת למשפחה. הילדים והמילים הגיעו.' : 'הצטרפת למשפחה. הילדים והמילים יגיעו בעוד רגע.');
        typeof pushContent === 'function' && pushContent(); parentScreen();
      } }, 'להצטרף'), h('button', { class: 'btn', onclick: close }, 'ביטול')));
  };
  const body = h('div', {}, inp, msg, h('div', { class: 'btns' },
    h('button', { class: 'btn primary', onclick: async () => {
      try { const d = await api('/api/family/join', 'POST', { code: inp.value }); step2(d.owner); } catch (e) { msg.textContent = e.message; }
    } }, 'המשך'), h('button', { class: 'btn', onclick: close }, 'ביטול')));
  const ov = h('div', { class: 'overlay', id: 'fam-join' }, h('div', { class: 'modal acc-modal' }, h('h2', {}, 'הצטרפות למשפחה'), body));
  document.body.append(ov);
  inp.focus();
}
