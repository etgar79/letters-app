'use strict';
// Routine sequences (design/PLAN-slp.md §3): the parent makes a routine ("בוקר") of 3–5 steps with photo, word and voice.
// The child has two ways in: "מַה קוֹדֶם?" (put the mixed steps in order, errorless) and "הַלּוּחַ שֶׁלִּי" (the day as a visual schedule with ✔).

const ROUTINE_TEMPLATES = {
  'בּוֹקֶר': [['kamim', 'קָמִים', '🛏️'], ['mitlabshim', 'מִתְלַבְּשִׁים', '👕'], ['ochlim', 'אוֹכְלִים', '🍽️'], ['metzachtzechim', 'מְצַחְצְחִים שִׁנַּיִם', '🪥'], ['holchim_lagan', 'הוֹלְכִים לַגַּן', '🎒']],
  'עֶרֶב': [['ambatya', 'אַמְבַּטְיָה', '🛁'], ['pijama', 'פִּיגָ׳מָה', '👚'], ['metzachtzechim', 'מְצַחְצְחִים שִׁנַּיִם', '🪥'], ['sipur', 'סִפּוּר', '📖'], ['lishon', 'הוֹלְכִים לִישׁוֹן', '🌙']],
};
let ROUTINES = [];
async function routinesLoad() { ROUTINES = child ? ((await DB.get('routines:' + child.id)) || []) : []; return ROUTINES; }
const routinesSave = () => DB.set('routines:' + child.id, ROUTINES);
const routinesReady = () => ROUTINES.filter(r => r.steps.length >= 3);

function stepImg(s, cls) {
  if (s.photo) return h('img', { class: cls, src: urlForBlob(s.id + ':rp:' + s.photoV, s.photo), alt: '' });
  return h('span', { class: cls + ' emoji' }, s.emoji || '❔');
}
function sayStep(s, then) {
  if (s.audio) return play(urlForBlob(s.id + ':ra:' + s.audioV, s.audio), s.text, then);
  play(s.key ? vpath(`routine/${s.key}.mp3`) : null, s.text, then);
}

// ---------- child: choose a routine (only when there is more than one) ----------
function pickRoutine(onPick) {
  const list = routinesReady();
  if (list.length === 1) return onPick(list[0]);
  screen(h('section', { class: 'home routine-pick' },
    h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠')),
    h('div', { class: 'home-buttons n' + list.length }, list.map((r, i) =>
      h('button', { class: 'big-choice', style: `--i:${i};--tint:${[45, 200, 140, 330][i % 4]}`, onclick: () => onPick(r) },
        h('span', { class: 'icon-badge' }, stepImg(r.steps[0], 'big-icon')), h('span', { class: 'big-label' }, show(r.name)))))));
}

// ---------- child: "מה קודם?" ----------
function routineOrder(r) {
  G = { type: 'routine', n: 0 };
  const steps = r.steps;
  let next = 0, first = true, locked = false;
  const slots = steps.map((s, i) => h('div', { class: 'r-slot' }, h('span', { class: 'r-num' }, String(i + 1))));
  const pool = shuffle(steps.map((s, i) => i));
  if (pool.every((v, i) => v === i) && pool.length > 1) pool.push(pool.shift()); // never already in order
  const cards = pool.map(i => {
    const s = steps[i];
    const b = h('button', { class: 'r-card' }, stepImg(s, 'r-img'), h('span', { class: 'r-text' }, show(s.text)));
    b.onclick = () => {
      if (locked || b.disabled) return;
      if (i === next) {
        typeof track === 'function' && track({ k: 'ans', g: 'routine', it: s.text, ok: first, h: !first });
        b.disabled = true; b.classList.add('placed');
        slots[i].replaceChildren(stepImg(s, 'r-img'), h('span', { class: 'r-text' }, show(s.text)));
        slots[i].classList.add('filled');
        cards.forEach(c => c.classList.remove('hint-3'));
        chime(first); next++; first = true; locked = true;
        sayStep(s, () => { locked = false; if (next === steps.length) setTimeout(endScreen, 500); });
        setTimeout(() => { locked = false; }, 4000);
      } else {
        // Errorless: no ✖. She hears what she chose, then the right one glows.
        first = false; locked = true;
        sayStep(s, () => { locked = false; cards[pool.indexOf(next)].classList.add('hint-3'); });
        setTimeout(() => { locked = false; }, 4000);
      }
    };
    return b;
  });
  screen(h('section', { class: 'game routine' },
    h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'), h('span', { class: 'r-title' }, show(r.name))),
    h('div', { class: 'r-slots n' + steps.length }, slots),
    h('div', { class: 'r-cards n' + steps.length }, cards)));
}

// ---------- child: "הלוח שלי" (visual schedule) ----------
async function routineBoard(r) {
  G = null;
  const key = `rcheck:${child.id}:${r.id}:${dayKey()}`;
  const done = new Set((await DB.get(key)) || []);
  const items = r.steps.map((s, i) => {
    const b = h('button', { class: 'r-step' + (done.has(s.id) ? ' done' : '') },
      h('span', { class: 'r-num' }, String(i + 1)), stepImg(s, 'r-img'), h('span', { class: 'r-text' }, show(s.text)), h('span', { class: 'r-check', 'aria-hidden': 'true' }, '✔'));
    b.onclick = async () => {
      sayStep(s);
      done.has(s.id) ? done.delete(s.id) : done.add(s.id);
      b.classList.toggle('done', done.has(s.id));
      await DB.set(key, [...done]);
      typeof track === 'function' && track({ k: 'sched', it: s.text, on: done.has(s.id) });
      if (done.size === r.steps.length) { chime(true); typeof cheer === 'function' && cheer(); }
    };
    return b;
  });
  screen(h('section', { class: 'game routine-board' },
    h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'), h('span', { class: 'r-title' }, show(r.name))),
    h('div', { class: 'r-steps' }, items)));
}

Object.assign(GAMES, {
  routine: { icon: '🔢', label: 'מַה קוֹדֶם?', name: 'מה קודם? (רצף)', ok: () => routinesReady().length > 0, start: () => pickRoutine(routineOrder) },
  schedule: { icon: '📋', label: 'הַלּוּחַ שֶׁלִּי', name: 'הלוח שלי (סדר יום)', ok: () => routinesReady().length > 0, start: () => pickRoutine(routineBoard) },
});
Object.assign(TINT, { routine: 60, schedule: 185 });

// ---------- parent: make and edit routines ----------
function routinesCard() {
  return h('button', { class: 'snap', onclick: routinesEditor }, h('span', { class: 'snap-icon' }, '🔢'),
    h('span', {}, h('b', {}, 'רצפים וסדר יום'), h('br'), h('small', {}, 'בוקר, ערב או כל רצף: 3–5 שלבים עם צילום וקול. משחק "מה קודם?" ו"הלוח שלי"')));
}
async function routinesEditor() {
  await routinesLoad();
  document.querySelector('.routine-ov')?.remove();
  const ov = h('div', { class: 'overlay routine-ov' }, h('div', { class: 'modal' },
    h('h2', {}, `רצפים של ${child.name}`),
    h('p', { class: 'muted' }, 'רצף הוא כמה שלבים קבועים, למשל בוקר: קמים, מתלבשים, אוכלים, מצחצחים, לגן. צילום אמיתי של כל שלב בבית עוזר הכי הרבה. הילד/ה משחק/ת ב"מה קודם?" ורואה את הסדר ב"הלוח שלי".'),
    ROUTINES.length ? ROUTINES.map(r => h('div', { class: 'wrow' }, stepImg(r.steps[0] || {}, 'thumb'), h('span', { class: 'wtext' }, r.name, h('small', { class: 'muted' }, ` · ${r.steps.length} שלבים`)),
      h('button', { class: 'icon', 'aria-label': 'עריכה', onclick: () => routineEdit(r) }, '✎'))) : h('p', { class: 'muted' }, 'עוד אין רצפים.'),
    h('div', { class: 'btns' },
      Object.keys(ROUTINE_TEMPLATES).map(n => h('button', { class: 'btn', onclick: () => routineEdit(null, n) }, `+ ${stripNiqqud(n)} (מוכן)`)),
      h('button', { class: 'btn primary', onclick: () => routineEdit(null) }, '+ רצף חדש')),
    h('p', { class: 'muted' }, 'המשחקים "מה קודם?" ו"הלוח שלי" מופיעים אחרי שיש רצף עם 3 שלבים לפחות. אפשר להוסיף אותם לסדר היום בהגדרות.'),
    h('div', { class: 'btns end' }, h('button', { class: 'btn', onclick: () => { ov.remove(); parentScreen(); } }, 'סגירה'))));
  document.body.append(ov);
}
function routineEdit(r, template) {
  const isNew = !r;
  const draft = r ? { ...r, steps: r.steps.map(s => ({ ...s })) }
    : { id: uid(), name: template || '', steps: (ROUTINE_TEMPLATES[template] || []).map(([key, text, emoji]) => ({ id: uid(), key, text, emoji, photo: null, audio: null })) };
  if (!draft.steps.length) draft.steps = [0, 1, 2].map(() => ({ id: uid(), text: '', emoji: '', photo: null, audio: null }));
  const name = h('input', { class: 'text-in', dir: 'rtl', lang: 'he', value: draft.name, placeholder: 'שם הרצף, למשל: בּוֹקֶר' });
  const list = h('div');
  const draw = () => list.replaceChildren(...draft.steps.map((s, i) => {
    const pic = h('div', { class: 'home-pic' }); const drawPic = () => pic.replaceChildren(s.photo ? h('img', { src: URL.createObjectURL(s.photo), alt: '' }) : h('span', {}, s.emoji || '📷')); drawPic();
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: async e => { const f = e.target.files[0]; if (!f) return; s.photo = await shrinkImage(f); s.photoV = uid(); drawPic(); } });
    const text = h('input', { class: 'text-in', dir: 'rtl', lang: 'he', value: s.text, placeholder: `שלב ${i + 1}`, oninput: e => { s.text = e.target.value.trim(); if (s.key) s.key = null; } });
    return h('div', { class: 'home-row r-edit-row' },
      h('label', { class: 'home-pick', 'aria-label': 'צילום' }, pic, input),
      h('div', { class: 'r-edit-main' }, text, h('div', { class: 'btns' },
        i > 0 ? h('button', { class: 'icon', 'aria-label': 'למעלה', onclick: () => { [draft.steps[i - 1], draft.steps[i]] = [draft.steps[i], draft.steps[i - 1]]; draw(); } }, '▲') : null,
        i < draft.steps.length - 1 ? h('button', { class: 'icon', 'aria-label': 'למטה', onclick: () => { [draft.steps[i + 1], draft.steps[i]] = [draft.steps[i], draft.steps[i + 1]]; draw(); } }, '▼') : null,
        draft.steps.length > 3 ? h('button', { class: 'icon', 'aria-label': 'הסרת שלב', onclick: () => { draft.steps.splice(i, 1); draw(); } }, '✕') : null)),
      recorder(s, () => s.text));
  }), draft.steps.length < 5 ? h('button', { class: 'btn', onclick: () => { draft.steps.push({ id: uid(), text: '', emoji: '', photo: null, audio: null }); draw(); } }, '+ שלב') : h('p', { class: 'muted' }, 'עד 5 שלבים, כדי שיהיה קל לזכור.'));
  draw();
  const close = () => ov.remove();
  const save = async () => {
    draft.name = name.value.trim(); draft.steps = draft.steps.filter(s => s.text);
    if (!draft.name) return alert('צריך שם לרצף');
    if (draft.steps.length < 3) return alert('צריך לפחות 3 שלבים עם מילה');
    if (isNew) ROUTINES.push(draft); else ROUTINES[ROUTINES.findIndex(x => x.id === draft.id)] = draft;
    await routinesSave(); close(); routinesEditor();
  };
  const del = async () => { if (!confirm(`למחוק את הרצף "${draft.name}"?`)) return; ROUTINES = ROUTINES.filter(x => x.id !== draft.id); await routinesSave(); close(); routinesEditor(); };
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal home-words' },
    h('h2', {}, isNew ? 'רצף חדש' : 'עריכת רצף'), h('label', { class: 'field' }, 'שם', name), list,
    h('div', { class: 'btns end' }, h('button', { class: 'btn primary', onclick: save }, 'שמירה'), h('button', { class: 'btn', onclick: close }, 'ביטול'),
      isNew ? null : h('button', { class: 'btn danger', onclick: del }, 'מחיקה'))));
  document.body.append(ov);
}
// In case the first child loaded before this file was read.
if (typeof child !== 'undefined' && child) routinesLoad();
