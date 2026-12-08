'use strict';
// 🗣 Communication board (AAC). It is a tool, not a game: always one tap away (🗣 on every child screen), no score, no shuffling.
// Plan: design/PLAN-slp.md §8 and fix #10. Built from common AAC practice (fixed motor positions, core words, modeling);
// it is not a clinical assessment, and a speech therapist should approve the vocabulary and board size.

// Fixed position for every core word on an 8×5 master grid (r = row, c = column from the right). Smaller boards show
// the same corner, so a word never moves when the board grows. Colors follow a soft Fitzgerald key.
const AAC_CORE = [
  { k: 'rotze', t: 'רוֹצֶה', tf: 'רוֹצָה', kf: 'rotza', e: '🤲', cat: 'verb', r: 0, c: 0 },
  { k: 'od', t: 'עוֹד', e: '➕', cat: 'desc', r: 0, c: 1 },
  { k: 'ani', t: 'אֲנִי', e: '🙂', cat: 'person', r: 0, c: 2 },
  { k: 'lesachek', t: 'לְשַׂחֵק', e: '🧩', cat: 'verb', r: 0, c: 3 },
  { k: 'sherutim', t: 'שֵׁרוּתִים', e: '🚽', cat: 'noun', r: 0, c: 4 },
  { k: 'dai', t: 'דַּי', e: '✋', cat: 'stop', r: 1, c: 0 },
  { k: 'gamarti', t: 'גָּמַרְתִּי', e: '✔️', cat: 'verb', r: 1, c: 1 },
  { k: 'ken', t: 'כֵּן', e: '👍', cat: 'desc', r: 1, c: 2 },
  { k: 'lalechet', t: 'לָלֶכֶת', e: '👟', cat: 'verb', r: 1, c: 3 },
  { k: 'leechol', t: 'לֶאֱכֹל', e: '🍽️', cat: 'verb', r: 2, c: 0 },
  { k: 'lishtot', t: 'לִשְׁתּוֹת', e: '🥤', cat: 'verb', r: 2, c: 1 },
  { k: 'lo', t: 'לֹא', e: '👎', cat: 'stop', r: 2, c: 2 },
  { k: 'liftoach', t: 'לִפְתֹּחַ', e: '🚪', cat: 'verb', r: 2, c: 3 },
  { k: 'ima', t: 'אִמָּא', e: '👩', cat: 'person', r: 3, c: 0 },
  { k: 'aba', t: 'אַבָּא', e: '👨', cat: 'person', r: 3, c: 1 },
  { k: 'koev', t: 'כּוֹאֵב', e: '🤕', cat: 'desc', r: 3, c: 2 },
  { k: 'latet', t: 'לָתֵת', e: '🤝', cat: 'verb', r: 3, c: 3 },
];
// Quick bar, always in the same place. "עזרה" lives only here, "די" only on the board (fix #10: no duplicates).
const AAC_QUICK = [{ k: 'taiti', t: 'טָעִיתִי', e: '↩️' }, { k: 'bell', t: 'פַּעֲמוֹן', e: '🔔' }, { k: 'ezra', t: 'עֶזְרָה', e: '🆘' }];
const AAC_SIZES = { 4: [2, 2], 9: [3, 3], 16: [4, 4], 24: [6, 4], 40: [8, 5] };
let AAC = null;          // per child: { size, gender, lock, hidden: [keys], items: [{ id, text, emoji, wordId, phrase, r, c }] }
let aacSentence = [], aacModel = false, aacLast = 0;

async function aacLoad() {
  AAC = Object.assign({ size: 24, gender: 'f', lock: false, hidden: [], items: [] }, (await DB.get('aac:' + child.id)) || {});
  return AAC;
}
const aacSave = () => DB.set('aac:' + child.id, AAC);
const aacKey = it => (it.k ? 'core:' + it.k : 'item:' + it.id);
const aacText = it => (it.k === 'rotze' && AAC.gender === 'f' ? it.tf : it.t || it.text);
function aacCells() {
  const cells = AAC_CORE.map(x => ({ ...x }));
  for (const it of AAC.items) {
    const w = it.wordId && words.find(x => x.id === it.wordId);
    cells.push({ ...it, w, cat: it.phrase ? 'phrase' : 'mine', t: it.text || (w && w.text) || '' });
  }
  return cells;
}
function aacFreeCell(size) {
  const used = new Set(aacCells().map(x => x.r + ',' + x.c));
  const [cols, rows] = AAC_SIZES[size] || AAC_SIZES[40];
  for (const [cs, rs] of [[cols, rows], AAC_SIZES[40]]) for (let r = 0; r < rs; r++) for (let c = 0; c < cs; c++) if (!used.has(r + ',' + c)) return { r, c };
  return null;
}
// Voice: the parent's own recording for this button, then the ready voice, then the device voice.
function aacSay(it, then) {
  const key = 'aac:' + aacKey(it);
  if (REC[key]) return play(recSrc(key), aacText(it), then);
  if (it.w) return playWord(it.w, then);
  if (it.k === 'bell') { chime(true); return then && setTimeout(then, 600); }
  if (it.k) return play(vpath(`aac/${it.k === 'rotze' && AAC.gender === 'f' ? it.kf : it.k}.mp3`), aacText(it), then);
  play(null, aacText(it), then);
}
function aacPic(it) {
  if (it.w && (it.w.photo || it.w.img)) return wordImg(it.w, 'aac-img');
  return h('span', { class: 'aac-emoji' }, it.emoji || it.e || (it.w && it.w.emoji) || '💬');
}

async function aacScreen() {
  player.pause(); await aacLoad(); aacSentence = []; aacModel = false;
  const [cols, rows] = AAC_SIZES[AAC.size] || AAC_SIZES[24];
  const at = {}; for (const x of aacCells()) at[x.r + ',' + x.c] = x;
  const bar = h('button', { class: 'aac-sentence', 'aria-label': 'להקריא את המשפט' });
  const drawBar = () => bar.replaceChildren(...(aacSentence.length ? aacSentence.map(x => h('span', { class: 'aac-chip' }, aacPic(x), h('span', {}, show(aacText(x)))))
    : [h('span', { class: 'aac-empty' }, '')]));
  bar.onclick = () => { const list = aacSentence.slice(); const next = i => i < list.length && aacSay(list[i], () => setTimeout(() => next(i + 1), 150)); next(0); };
  const tap = (it, btn) => {
    const now = Date.now(); if (now - aacLast < 400) return; aacLast = now;   // no double taps
    btn.classList.remove('press'); void btn.offsetWidth; btn.classList.add('press');
    aacSay(it);
    if (it.k !== 'bell' && it.k !== 'taiti') { aacSentence.push(it); drawBar(); }
    if (it.k === 'taiti') { aacSentence.pop(); drawBar(); }
    typeof track === 'function' && track({ k: 'aac', it: aacText(it), who: aacModel ? 'parent' : 'child' });
  };
  const grid = h('div', { class: 'aac-grid', style: `--cols:${cols};--rows:${rows}` });
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const it = at[r + ',' + c];
    if (!it || AAC.hidden.includes(aacKey(it))) { grid.append(h('div', { class: 'aac-cell blank', 'aria-hidden': 'true' })); continue; }
    const b = h('button', { class: `aac-cell cat-${it.cat}` }, aacPic(it), h('span', { class: 'aac-label' }, show(aacText(it))));
    b.onclick = () => tap(it, b);
    grid.append(b);
  }
  const quick = h('div', { class: 'aac-quick' }, AAC_QUICK.map(q => { const b = h('button', { class: 'aac-q' }, h('span', { class: 'aac-emoji' }, q.e), h('span', { class: 'aac-label' }, show(q.t))); b.onclick = () => tap(q, b); return b; }));
  // Leaving: a long press on 🏠. When the board is locked, also the parent code.
  const home = h('button', { class: 'aac-q aac-home', 'aria-label': 'יציאה מהלוח (לחיצה ארוכה)' }, h('span', { class: 'aac-emoji' }, '🏠'), h('span', { class: 'gate-ring' }));
  let hold = null;
  home.addEventListener('pointerdown', e => { e.preventDefault(); home.classList.add('holding'); hold = setTimeout(() => { home.classList.remove('holding'); AAC.lock && PIN ? pinPad(homeScreen) : homeScreen(); }, 1200); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => home.addEventListener(ev, () => { home.classList.remove('holding'); clearTimeout(hold); }));
  home.addEventListener('contextmenu', e => e.preventDefault());
  const model = h('button', { class: 'aac-model', onclick: () => { aacModel = !aacModel; model.classList.toggle('on', aacModel); model.textContent = aacModel ? '👋 מדגים/ה עכשיו' : '👋 אני מדגים/ה'; } }, '👋 אני מדגים/ה');
  screen(h('section', { class: 'aac' },
    h('div', { class: 'aac-top' }, bar,
      h('button', { class: 'aac-tool', 'aria-label': 'למחוק מילה אחרונה', onclick: () => { aacSentence.pop(); drawBar(); } }, '⌫'),
      h('button', { class: 'aac-tool', 'aria-label': 'לנקות', onclick: () => { aacSentence = []; drawBar(); } }, '✕')),
    h('div', { class: 'aac-main' }, grid, h('div', { class: 'aac-side' }, quick, home)),
    h('div', { class: 'aac-foot' }, model)));
  drawBar();
}

// The fixed 🗣 button on every child screen (not on parent screens, not on the board itself).
function aacFab() {
  if (!child || (S && S.aacOn === false)) return null;
  return h('button', { class: 'aac-fab', 'aria-label': 'לוח תקשורת', onclick: aacScreen }, '🗣️');
}

// ---------- parent: set up the board ----------
async function aacEditor() {
  await aacLoad();
  const set = async (k, v) => { AAC[k] = v; await aacSave(); aacEditor(); };
  const cells = aacCells();
  const row = it => {
    const key = aacKey(it), hidden = AAC.hidden.includes(key);
    const vis = h('input', { type: 'checkbox', checked: !hidden, onchange: async e => { AAC.hidden = e.target.checked ? AAC.hidden.filter(x => x !== key) : [...AAC.hidden, key]; await aacSave(); } });
    const recBtn = h('button', { class: 'btn small' }, REC['aac:' + key] ? '🎙 להקליט שוב' : '🎙 להקליט');
    recBtn.onclick = () => recordInto('aac:' + key, recBtn, () => aacEditor());
    return h('div', { class: 'wrow' }, h('label', { class: 'acc-switch' }, vis, h('span', {}, '')), h('span', { class: 'aac-mini cat-' + (it.cat || 'mine') }, aacPic(it)),
      h('span', { class: 'wtext' }, aacText(it), it.phrase ? h('small', { class: 'muted' }, ' · משפט') : null),
      h('button', { class: 'icon', 'aria-label': 'להשמיע', onclick: () => aacSay(it) }, '▶'), recBtn,
      it.id ? h('button', { class: 'icon', 'aria-label': 'הסרה מהלוח', onclick: async () => { AAC.items = AAC.items.filter(x => x.id !== it.id); await aacSave(); aacEditor(); } }, '✕') : null);
  };
  const free = words.filter(w => !AAC.items.some(x => x.wordId === w.id));
  const pickWord = h('select', { class: 'acc-in' }, h('option', { value: '' }, 'מילה מהמילים של ' + child.name + '…'), free.map(w => h('option', { value: w.id }, w.text)));
  const phrase = h('input', { class: 'text-in', dir: 'rtl', placeholder: 'משפט שלם, למשל: אֲנִי רוֹצָה לָצֵאת', maxlength: 40 });
  const add = async item => {
    const pos = aacFreeCell(AAC.size); if (!pos) { alert('הלוח מלא. אפשר להגדיל את הלוח או להסיר משהו.'); return; }
    AAC.items.push({ id: uid(), ...item, ...pos }); await aacSave();
    const fits = Object.entries(AAC_SIZES).find(([, [cs, rs]]) => pos.c < cs && pos.r < rs)[0];
    if (+fits > AAC.size) alert(`נכנס למקום קבוע שמופיע מלוח של ${fits} כפתורים. בלוח הנוכחי (${AAC.size}) אין מקום פנוי.`);
    aacEditor();
  };
  const ov = document.querySelector('.aac-editor-ov'); if (ov) ov.remove();
  const box = h('div', { class: 'overlay aac-editor-ov' }, h('div', { class: 'modal aac-editor' },
    h('h2', {}, '🗣 לוח תקשורת: הגדרה'),
    h('p', { class: 'muted' }, 'כל כפתור נשאר תמיד באותו מקום, כדי שהיד תזכור. מילה חדשה נכנסת למקום ריק ולא מזיזה אחרות. כפתור מוסתר נראה לילד/ה כמקום ריק ושקט, וכשמגלים אותו הוא באותו מקום.'),
    seg('גודל הלוח', [4, 9, 16, 24, 40], AAC.size, v => set('size', v), v => `${v} כפתורים`),
    seg('לשון', ['f', 'm'], AAC.gender, v => set('gender', v), v => (v === 'f' ? 'רוֹצָה' : 'רוֹצֶה')),
    seg('נעילת לוח (יציאה בלחיצה ארוכה ואז קוד הורה)', [false, true], !!AAC.lock, v => set('lock', v), v => (v ? 'נעול' : 'רגיל')),
    seg('כפתור 🗣 בכל מסך של הילד/ה', [true, false], S.aacOn !== false, async v => { S.aacOn = v; await saveSettings(); aacEditor(); }, v => (v ? 'מוצג' : 'מוסתר')),
    h('h3', {}, 'מה מופיע בלוח (✓ = גלוי)'), cells.map(row),
    h('h3', {}, 'הוספה'),
    h('div', { class: 'btns' }, pickWord, h('button', { class: 'btn', onclick: () => pickWord.value && add({ wordId: pickWord.value }) }, '+ מילה אישית')),
    h('div', { class: 'btns' }, phrase, h('button', { class: 'btn', onclick: () => phrase.value.trim() && add({ text: phrase.value.trim(), emoji: '💬', phrase: true }) }, '+ משפט שלם')),
    h('h3', {}, 'איך משתמשים'),
    h('ul', { class: 'acc-points' },
      h('li', {}, 'דגמנו, אל תבחנו. אל תבקשו "תלחצי על…". לחצו בעצמכם בזמן שאתם מדברים, בלי לחץ. בזמן הזה לוחצים "👋 אני מדגים/ה", והלחיצות לא נספרות כשימוש של הילד/ה.'),
      h('li', {}, 'לוח תקשורת לא מעכב דיבור. מחקרים מראים שלרוב הוא תומך בו.'),
      h('li', {}, 'הלוח תמיד זמין, כמו קול. לא מסתירים אותו ולא "מרוויחים" אותו.'),
      h('li', {}, 'מגיבים לכל לחיצה כאילו נאמרה בכוונה.'),
      h('li', {}, 'מתחילים מדברים שהילד/ה רוצה: אוכל, משחק אהוב, "עוד" ו"די".')),
    h('p', { class: 'muted' }, 'המחקר על אוצר מילות ליבה מעורב. זה כלי עזר ולא תחליף להערכה של קלינאית תקשורת. כדאי שקלינאית תאשר את אוצר המילים ואת גודל הלוח.'),
    h('div', { class: 'btns end' }, h('button', { class: 'btn primary', onclick: () => box.remove() }, 'סגירה'), h('button', { class: 'btn', onclick: () => { box.remove(); aacScreen(); } }, 'לפתוח את הלוח'))));
  document.body.append(box);
}

// Report: what the board was used for (child's taps only, not the parent's modeling).
async function aacReport() {
  if (typeof loadLog !== 'function') return null;
  const ev = (await loadLog()).filter(e => e.k === 'aac' && e.who !== 'parent' && e.at > Date.now() - 7 * 864e5);
  if (!ev.length) return null;
  const n = {}; for (const e of ev) n[e.it] = (n[e.it] || 0) + 1;
  const top = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 10);
  return h('div', { class: 'card' }, h('h2', {}, '🗣 לוח תקשורת השבוע'),
    h('p', {}, `${ev.length} לחיצות של ${child.name} (בלי לחיצות הדגמה של הורה).`),
    h('div', { class: 'chips' }, top.map(([w, c]) => h('span', { class: 'chip on' }, `${w} · ${c}`))));
}
