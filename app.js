'use strict';
// Letters app: calm, predictable, errorless. All data stays on this device.

const $app = document.getElementById('app');
const DEFAULTS = { options: 'auto', letterSay: 'sound', today: ['letter', 'word', 'memory'], showAll: false, niqqud: true, sound: true, trials: 6, activeMax: 4, voice: 'hila', letters: ['מ', 'ל', 'א', 'ש', 'ר', 'ב'], vowels: ['a'], fireworks: 3, hint: 'full', stickers: true, greet: true, games: ['letter', 'word', 'gap', 'syl', 'build', 'bubbles', 'memory', 'feed', 'sort', 'trace', 'board', 'words', 'letterpages'] };
const MASTERED = 6;         // first-try correct answers in a row: 3 with a hint that fades, then 3 with no hint
let LIBHIDE = [];            // built-in bank words the parent hid for this child
let S = null;               // settings
let letterStreak = {};      // progress per letter
let words = [];             // word records of the current child
let children = [];          // child profiles: { id, name, photo, photoV, audio, audioV }
let child = null;           // the child who is playing now
let REC = {};               // parent's own recordings for letters and phrases: { 'letter:א': Blob, 'ui:done': Blob }
let RECV = {};              // version per recording (fresh URL after re-recording)
let FIX = {};               // parent's voice fix per ready file: { 'words/kadur.mp3': 'alt' | 'other' | 'other-alt' }
let PIN = null;             // parent code (keeps a child out of the parent screen; not a security lock)

// ---------- helpers ----------
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const show = text => (S.niqqud ? text : stripNiqqud(text));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hintFor = streak => (streak >= 3 ? 0 : 3 - streak); // 3 = strong hint ... 0 = none
const saveProgress = () => DB.set('letterStreak:' + child.id, letterStreak);
const saveSettings = () => DB.set('settings:' + child.id, S);
const saveChildren = () => DB.set('children', children);

// ---------- sound ----------
const player = new Audio();
const blobUrls = new Map();
function urlForBlob(id, blob) {
  if (!blobUrls.has(id)) blobUrls.set(id, URL.createObjectURL(blob));
  return blobUrls.get(id);
}
function speakFallback(text, then) {
  try {
    if (!('speechSynthesis' in window)) { if (then) setTimeout(then, 300); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'he-IL'; u.rate = 0.8;
    if (then) { u.onend = then; u.onerror = then; }
    speechSynthesis.speak(u);
  } catch (e) { if (then) setTimeout(then, 300); }
}
function play(src, text, then) {
  player.onended = null;
  if (!S.sound) { if (then) then(); return; }
  player.pause();
  let once = false;
  const next = () => { if (!once && then) { once = true; then(); } };
  if (!src) { speakFallback(text, next); return; }
  player.src = src;
  player.onended = next;
  player.onerror = () => speakFallback(text, next);
  player.play().catch(() => speakFallback(text, next));
}
// Ready voice files live in audio/<voice>/. A parent's own recording always comes first.
const VOICES = { hila: 'אישה (הילה)', avri: 'גבר (אברי)' };
const curVoice = () => (VOICES[S.voice] ? S.voice : 'hila');
const otherVoice = v => (v === 'hila' ? 'avri' : 'hila');
const vurl = (voice, alt, p) => `audio/${voice}/${alt ? 'alt/' : ''}${p}`;
// The child always hears one finished version: the one the parent chose (or the default).
function vpath(p) {
  if (!p) return null;
  const f = FIX[p] || '';
  return vurl(f.includes('other') ? otherVoice(curVoice()) : curVoice(), f.includes('alt'), p);
}
const recSrc = key => (REC[key] ? urlForBlob('rec:' + key + ':' + (RECV[key] || 0), REC[key]) : null);
// Sound before name (speech-therapist review #4): by default a letter is heard as its sound with qamats ("שָׁ"), like in first grade.
const playLetterName = (l, then) => play(recSrc('letter:' + l.ch) || vpath(l.audio), l.name, then);
const playLetter = (l, then) => {
  const mode = (S && S.letterSay) || 'sound';
  if (mode === 'name' || !SYL_BASE.includes(l.ch)) return playLetterName(l, then);
  if (mode === 'sound') return playSyl(l.ch + '|a', then);
  playSyl(l.ch + '|a', () => setTimeout(() => playLetterName(l, then), 250));
};
// Which voice plays a word: the parent's own, the staff's (kit from a teacher / therapist), or the ready voice. Parent chooses the order.
function playWord(w, then) {
  const mine = w.audio ? urlForBlob(w.id + ':a:' + w.audioV, w.audio) : (w.audioFile && recSrc('w:' + w.audioFile)) || null;
  const staff = w.staffAudio ? urlForBlob(w.id + ':s:' + w.staffAudioV, w.staffAudio) : null;
  const ready = vpath(w.audioFile);
  const order = (S && S.voiceOrder) || 'mine';
  const seq = order === 'staff' ? [staff, mine, ready] : order === 'ready' ? [ready, mine, staff] : [mine, staff, ready];
  play(seq.find(Boolean) || null, w.text, then);
}
let actx;
function chime(big) {
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = big ? [659, 784, 988] : [659, 880];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t = actx.currentTime + i * 0.13;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + 0.55);
    });
  } catch (e) { /* audio blocked */ }
}

// ---------- data ----------
async function load() {
  children = (await DB.get('children')) || [];
  PIN = (await DB.get('pin')) || null;
  REC = (await DB.get('recs')) || {}; RECV = {};
  FIX = (await DB.get('voicefix')) || {};
  const cur = await DB.get('currentChild');
  child = children.find(c => c.id === cur) || children[0] || null;
  if (child) await loadChild(child);
}
async function loadChild(c) {
  child = c;
  await DB.set('currentChild', c.id);
  S = Object.assign({}, DEFAULTS, (await DB.get('settings:' + c.id)) || {});
  // New games show up once for children made before them; after that the parent's choice stays.
  if (!S.games2) { S.games = [...new Set([...(S.games || []), 'build', 'bubbles', 'memory'])]; S.games2 = true; await DB.set('settings:' + c.id, S); }
  if (!S.games3) { S.games = [...new Set([...(S.games || []), 'feed', 'sort', 'trace', 'board'])]; S.games3 = true; await DB.set('settings:' + c.id, S); }
  if (!S.slp1) { S.options = 'auto'; S.hint = 'full'; S.letterSay = S.letterSay || 'sound'; S.today = S.today || DEFAULTS.today; S.slp1 = true; await DB.set('settings:' + c.id, S); }
  TODAY = await DB.get('today:' + c.id); if (!TODAY || TODAY.d !== dayKey()) TODAY = { d: dayKey(), done: [] };
  if (!S.games4) { S.games = [...new Set([...(S.games || []), 'words', 'letterpages'])]; S.games4 = true; await DB.set('settings:' + c.id, S); }
  if (!S.games5) { S.games = [...new Set([...(S.games || []), 'routine', 'schedule'])]; S.games5 = true; await DB.set('settings:' + c.id, S); }
  if (typeof routinesLoad === 'function') await routinesLoad();
  letterStreak = (await DB.get('letterStreak:' + c.id)) || {};
  LIBHIDE = (await DB.get('libHidden:' + c.id)) || [];
  words = (await DB.allWords()).filter(w => w.childId === c.id);
  words.sort((a, b) => a.order - b.order);
  // New ready word (יעל) for children made before it: it waits in the queue like any new word.
  if (!words.some(w => stripNiqqud(w.text) === 'יעל')) {
    const sw = STARTER_WORDS.find(x => x.key === 'yael');
    const w = { id: uid(), childId: c.id, text: sw.text, emoji: sw.emoji, img: sw.img, audioFile: sw.audioFile, photo: null, audio: null,
      status: 'queue', streak: 0, order: words.length ? Math.max(...words.map(x => x.order)) + 1 : 0 };
    await DB.putWord(w); words.push(w);
    await promoteIfRoom();
  }
}
// A word's picture: the parent's photo, a ready picture file, or the emoji.
const ROT = {}; // which of a word's photos shows next (#6: 2–3 photos per word take turns)
function wordImg(w, cls) {
  if (w.photo) {
    const pics = [[w.photo, w.photoV], ...(w.more || []).map(m => [m.photo, m.v])];
    const i = pics.length > 1 && !/thumb/.test(cls) ? (ROT[w.id] = ((ROT[w.id] ?? -1) + 1) % pics.length) : 0;
    return h('img', { class: cls, src: urlForBlob(w.id + ':p:' + pics[i][1], pics[i][0]), alt: '' });
  }
  if (w.img) return h('img', { class: cls + ' drawn', src: w.img, alt: '' });
  return h('div', { class: cls + ' emoji' }, w.emoji || '❔');
}
// New child: their own name and photo become the first word, then the starter words wait in the queue.
async function createChild({ name, photo, audio, demo }) {
  const c = { id: uid(), name, photo, photoV: uid(), audio, audioV: uid(), demo: !!demo };
  children.push(c); await saveChildren();
  S = { ...DEFAULTS };
  await DB.set('settings:' + c.id, S);
  let order = 0;
  // A quick try (demo) has no real name, so no name-word: only the ready starter words.
  if (!demo) await DB.putWord({ id: uid(), childId: c.id, text: name, emoji: '🙂', photo, photoV: c.photoV, audio, audioV: c.audioV, audioFile: null, status: 'active', streak: 0, order: order++ });
  for (const sw of STARTER_WORDS) {
    await DB.putWord({ id: uid(), childId: c.id, text: sw.text, emoji: sw.emoji, img: sw.img, audioFile: sw.audioFile, photo: null, audio: null,
      status: order < S.activeMax ? 'active' : 'queue', streak: 0, order: order++ });
  }
  await loadChild(c);
  return c;
}
const byStatus = st => words.filter(w => w.status === st);
async function promoteIfRoom() {
  while (byStatus('active').length < S.activeMax && byStatus('queue').length) {
    const next = (typeof nextQueued === 'function' ? await nextQueued() : null) || byStatus('queue')[0];
    next.status = 'active'; next.streak = 0;
    await DB.putWord(next);
  }
}

// ---------- screens ----------
// Motion: full (soft living motion), calm (fades only, no moving decor), off (nothing moves). The device's "reduce motion" means calm until the parent picks.
const motion = () => (S && S.motion) || (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full');
function applyMotion() { document.documentElement.dataset.motion = motion(); }
function screen(...kids) {
  applyMotion();
  $app.replaceChildren(...kids);
  const f = $app.firstElementChild; if (f) f.classList.add('enter');
  // 🗣 the communication board is one tap away on every child screen (fix #10), never on parent screens.
  if (f && typeof aacFab === 'function' && !f.matches('.parent, .aac, .onboarding')) { const fab = aacFab(); if (fab) $app.append(fab); }
  window.scrollTo(0, 0);
}

function avatar(c, cls = 'avatar') {
  return c.photo ? h('img', { class: cls, src: urlForBlob(c.id + ':cp:' + c.photoV, c.photo), alt: '' }) : h('span', { class: cls + ' emoji' }, '🙂');
}

function start() {
  if (!children.length && typeof familyWelcome === 'function' && localStorage.getItem('family-code')) return familyWelcome();
  if (!children.length) return onboarding();
  if (children.length > 1) return childPicker();
  homeScreen();
}

// Child screen 0: when there is more than one child, each taps their own photo.
function childPicker() {
  player.pause();
  screen(h('section', { class: 'home' }, parentGate(),
    h('div', { class: 'home-buttons' }, children.map(c =>
      h('button', { class: 'big-choice', onclick: async () => { await loadChild(c); homeScreen(); } },
        avatar(c, 'pick-photo'), h('span', { class: 'big-label' }, show(c.name)))))));
}

const GAMES = {
  letter: { icon: 'אָ', cls: 'letter-icon', label: 'אוֹתִיּוֹת', name: 'אותיות', ok: () => true },
  word: { icon: '🖼️', label: 'מִלִּים', name: 'מילים', ok: () => byStatus('active').length + byStatus('review').length >= 1 && usableWords().length >= 2 },
  gap: { icon: '🧩', label: 'מַה חָסֵר?', name: 'מה חסר?', ok: () => gapWords().length >= 1 },
  syl: { icon: 'בָּ', cls: 'letter-icon', label: 'הֲבָרוֹת', name: 'הברות', ok: () => true },
};
// Each game tile has its own soft color (a hue; the tile mixes it with lots of white).
const TINT = { letter: 170, word: 200, gap: 140, syl: 255, build: 14, bubbles: 205, memory: 330, feed: 30, sort: 45, trace: 350, board: 280 };
// Today's schedule (speech-therapist review #1): 2–3 games in a fixed order, "first → then → done".
let TODAY = { d: '', done: [] };
const dayKey = () => new Date().toLocaleDateString('en-CA');
const todayList = () => {
  const l = (S.today && S.today.length ? S.today : DEFAULTS.today).filter(g => GAMES[g] && GAMES[g].ok()).slice(0, 3);
  return l.length ? l : Object.keys(GAMES).filter(g => GAMES[g].ok()).slice(0, 2);
};
async function markDone(g) {
  if (!child || !g) return;
  if (TODAY.d !== dayKey()) TODAY = { d: dayKey(), done: [] };
  if (!TODAY.done.includes(g)) { TODAY.done.push(g); await DB.set('today:' + child.id, TODAY); }
}
// How many answers to show (#2): 2 at the start, 3 and then 4 once she masters items. The parent can fix a number instead.
function nOpts() {
  if (S.options !== 'auto') return +S.options || 4;
  const known = Object.values(letterStreak).filter(v => v >= MASTERED).length + words.filter(w => w.status === 'known' || w.status === 'review').length;
  return known >= 6 ? 4 : known >= 2 ? 3 : 2;
}

// Nivti, the app's companion (original drawing): a round sprout. Squash-and-stretch hops only in full motion.
const NIVTI_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22 C46 8 30 6 26 12 C34 14 42 18 50 26 Z" fill="#6FA67B"/><path d="M50 26 C54 10 72 6 78 12 C68 16 58 20 50 28 Z" fill="#8DB596"/>
<ellipse cx="50" cy="62" rx="34" ry="32" fill="#9FCB8E"/><ellipse cx="50" cy="68" rx="24" ry="20" fill="#C6E3B5"/>
<g class="nv-eyes"><circle cx="38" cy="58" r="6" fill="#24363F"/><circle cx="62" cy="58" r="6" fill="#24363F"/><circle cx="40" cy="56" r="2" fill="#fff"/><circle cx="64" cy="56" r="2" fill="#fff"/></g>
<ellipse cx="30" cy="68" rx="5" ry="3" fill="#F2A99E" opacity=".8"/><ellipse cx="70" cy="68" rx="5" ry="3" fill="#F2A99E" opacity=".8"/>
<path d="M43 70 Q50 76 57 70" stroke="#24363F" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
function nivti(cls = '') { const el = h('span', { class: 'nivti ' + cls }); el.innerHTML = NIVTI_SVG; return el; }
function homeScreen() {
  player.pause();
  const games = (S.games && S.games.length ? S.games : DEFAULTS.games).filter(g => GAMES[g]);
  screen(h('section', { class: 'home' },
    parentGate(),
    S.stickers !== false && typeof albumScreen === 'function' ? h('button', { class: 'album-btn', 'aria-label': 'אלבום מדבקות', onclick: albumScreen }, '📒') : null,
    h('button', { class: 'me', 'aria-label': child.name, onclick: () => (children.length > 1 ? childPicker() : playChildName()) }, avatar(child, 'me-photo')),
    h('button', { class: 'nivti-home', 'aria-label': 'נבטי', onclick: e => { const n = e.currentTarget.firstChild; n.classList.remove('hop1'); void n.offsetWidth; n.classList.add('hop1'); playChildName(); } }, nivti()),
    S.showAll ? h('div', { class: 'home-buttons n' + games.length }, games.map((g, i) =>
      h('button', { class: 'big-choice', style: `--i:${i};--tint:${TINT[g] ?? 170}`, disabled: !GAMES[g].ok(), onclick: () => startGame(g) },
        h('span', { class: 'icon-badge' }, h('span', { class: 'big-icon ' + (GAMES[g].cls || '') }, GAMES[g].icon)), h('span', { class: 'big-label' }, GAMES[g].label))))
    : todayStrip()));
  greetChild();
}
// First → then → done. The next game glows softly; finished games get a check and stay playable.
function todayStrip() {
  const list = todayList(), next = list.find(g => !TODAY.done.includes(g)), all = !next;
  const STEP = ['קוֹדֶם', 'אַחַר כָּךְ', 'וְאָז'];
  return h('div', { class: 'today n' + (list.length + 1) },
    list.map((g, i) => h('div', { class: 'today-step' }, h('span', { class: 'today-when' }, STEP[i]),
      h('button', { class: 'big-choice' + (g === next ? ' next' : '') + (TODAY.done.includes(g) ? ' done' : ''), style: `--i:${i};--tint:${TINT[g] ?? 170}`, onclick: () => startGame(g) },
        h('span', { class: 'icon-badge' }, h('span', { class: 'big-icon ' + (GAMES[g].cls || '') }, GAMES[g].icon)), h('span', { class: 'big-label' }, GAMES[g].label),
        TODAY.done.includes(g) ? h('span', { class: 'today-check', 'aria-label': 'סיימנו' }, '✔') : null))),
    h('div', { class: 'today-step' }, h('span', { class: 'today-when' }, 'סִיַּמְנוּ'),
      h('div', { class: 'big-choice today-end' + (all ? ' lit' : ''), style: `--i:${list.length};--tint:45` },
        h('span', { class: 'icon-badge' }, h('span', { class: 'big-icon' }, '⭐')), h('span', { class: 'big-label' }, all ? 'כָּל הַכָּבוֹד!' : 'סִיַּמְנוּ'))));
}
// Greeting when the child arrives (Etgar, 10.12.2026): "שָׁלוֹם" + her name + "מַה שְׁלוֹמֵךְ?" (מַה שְׁלוֹמְךָ for a boy).
// Once per opening of the app and per child, not after every game. Browsers play sound only after a first touch: then it waits for it.
const greeted = new Set();
function greetChild() {
  if (!child || S.greet === false || !S.sound || greeted.has(child.id)) return;
  greeted.add(child.id);
  const who = child, go = () => {
    if (child !== who || document.querySelector('.home') == null) return;
    const n = document.querySelector('.nivti-home .nivti'); if (n) { n.classList.remove('hop1'); void n.offsetWidth; n.classList.add('hop1'); }
    const how = () => play(vpath(`greet/how_${who.gender === 'm' ? 'm' : 'f'}.mp3`), 'מה שלומך');
    play(vpath('greet/shalom.mp3'), 'שלום', () => {
      if (who.audio) play(urlForBlob(who.id + ':ca:' + who.audioV, who.audio), who.name, how);
      else { let done = false; const once = () => { if (!done) { done = true; how(); } }; speakFallback(who.name, once); setTimeout(once, 2500); } // no Hebrew voice on the device: still say "מה שלומך"
    });
  };
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) document.addEventListener('pointerdown', () => setTimeout(go, 250), { once: true });
  else setTimeout(go, 600);
}
function playChildName() {
  if (child.audio) play(urlForBlob(child.id + ':ca:' + child.audioV, child.audio), child.name);
  else speakFallback(child.name);
}

// Long press (2 s) on the small gear, then the parent code.
function parentGate() {
  let timer = null;
  const ring = h('span', { class: 'gate-ring' });
  const btn = h('button', { class: 'gate', 'aria-label': 'מסך הורה (לחיצה ארוכה)' }, '⚙', ring);
  const startHold = e => { e.preventDefault(); btn.classList.add('holding'); timer = setTimeout(() => { btn.classList.remove('holding'); PIN ? pinPad(parentScreen) : pinPad(parentScreen, 'set'); }, 2000); };
  const stop = () => { btn.classList.remove('holding'); clearTimeout(timer); };
  btn.addEventListener('pointerdown', startHold);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
  btn.addEventListener('contextmenu', e => e.preventDefault());
  return btn;
}

// 4-digit parent code. mode 'check' opens the parent screen; mode 'set' asks twice and saves it.
function pinPad(onOk, mode = 'check') {
  let typed = '', firstEntry = null;
  const title = h('h2', {}, mode === 'set' ? 'בחר קוד הורה (4 ספרות)' : 'קוד הורה');
  const dots = h('div', { class: 'pin-dots' });
  const msg = h('div', { class: 'muted pin-msg' }, mode === 'set' ? 'הקוד שומר שהילד לא ייכנס למסך ההורה בטעות.' : '');
  const draw = () => dots.replaceChildren(...[0, 1, 2, 3].map(i => h('span', { class: i < typed.length ? 'on' : '' })));
  const close = () => overlay.remove();
  const press = async d => {
    if (d === '⌫') { typed = typed.slice(0, -1); draw(); return; }
    if (typed.length >= 4) return;
    typed += d; draw();
    if (typed.length < 4) return;
    if (mode === 'check') {
      if (typed === PIN) { close(); onOk(); } else { msg.textContent = 'לא נכון, נסה שוב'; typed = ''; setTimeout(draw, 250); }
    } else if (!firstEntry) {
      firstEntry = typed; typed = ''; title.textContent = 'שוב, לאישור'; setTimeout(draw, 200);
    } else if (typed === firstEntry) {
      PIN = typed; await DB.set('pin', PIN); close(); onOk();
    } else { msg.textContent = 'הקודים לא זהים. מתחילים מחדש.'; firstEntry = null; typed = ''; title.textContent = 'בחר קוד הורה (4 ספרות)'; setTimeout(draw, 250); }
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(k =>
    k ? h('button', { class: 'pin-key', dir: 'ltr', onclick: () => press(k) }, k) : h('span'));
  draw();
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'modal pin' },
    title, dots, h('div', { class: 'pin-grid', dir: 'ltr' }, keys), msg,
    mode === 'check' ? h('button', { class: 'btn', onclick: close }, 'ביטול') : null));
  document.body.append(overlay);
}

// First run: welcome → parent code → first child.
// For the parent: how child mode works and how to connect the child's own device (Etgar 10.12.2026).
// Open the first time, then folded (the parent opens it when needed).
function howToCard() {
  const seen = localStorage.getItem('howto-seen') === '1';
  return h('details', { class: 'card howto', open: !seen, ontoggle: e => { if (!e.target.open) localStorage.setItem('howto-seen', '1'); } },
    h('summary', {}, h('h2', {}, '📘 איך זה עובד')),
    h('h3', {}, 'מצב ילד/ה'),
    h('ul', { class: 'acc-points' },
      h('li', {}, 'הכפתור "חזרה למשחק" למעלה מעביר למצב ילד/ה: מסך גדול ופשוט עם הברכה והמשחקים, בלי הגדרות.'),
      h('li', {}, 'הילד/ה לא יכול/ה להגיע לכאן לבד. כדי לחזור למסך הורה: לחיצה ארוכה (2 שניות) על ⚙ הקטן בפינה, ואז קוד ההורה.'),
      h('li', {}, 'כמה ילדים? לחיצה על התמונה למעלה במסך הילד/ה מחליפה ביניהם.')),
    h('h3', {}, 'מכשיר נפרד לילד/ה (טאבלט)'),
    h('ol', { class: 'acc-points' },
      h('li', {}, 'בטלפון שלך: נכנסים לחשבון (בכרטיס "חשבון" למטה).'),
      h('li', {}, 'בטאבלט: פותחים את abc.1979.co.il (בפעם הראשונה עוברים את מסך הפתיחה), נכנסים למסך הורה (לחיצה ארוכה על ⚙) ולוחצים "חיבור הטבלט לחשבון". מופיע קוד וברקוד.'),
      h('li', {}, 'בטלפון: סורקים את הברקוד במצלמה, או ב"מכשירים מצומדים" כאן מקלידים את המספר, ומאשרים.'),
      h('li', {}, 'זהו. בטאבלט לא צריך סיסמה. הוא מקבל מהטלפון את המילים, הרצפים ולוח התקשורת, ואת ההקלטות והתמונות אם הגיבוי בענן מופעל. בטאבלט לוחצים "חזרה למשחק" ומשאירים אותו במצב ילד/ה.')),
    h('p', { class: 'muted' }, 'טיפ: בטאבלט אפשר להוסיף את האתר למסך הבית ("הוספה למסך הבית" בתפריט הדפדפן), והוא ייפתח כמו אפליקציה, גם בלי אינטרנט.'));
}
function onboarding() {
  screen(h('section', { class: 'parent onboarding' },
    h('div', { class: 'card' },
      h('h1', {}, 'ברוכים הבאים'),
      typeof aboutApp === 'function' ? aboutApp() : null, // for the parent, once at the start. The child gets straight to "שלום" and the games.
      h('p', {}, 'הכל נשמר רק במכשיר הזה, בלי פרסומות. חשבון וגיבוי בענן הם רשות, במסך ההורה.'),
      h('p', {}, 'שני צעדים קצרים: קוד הורה, ואז הילד או הילדה – שם, תמונה והקלטה של השם בקול שלך.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', onclick: () => (PIN ? childEditor(null, true) : pinPad(() => childEditor(null, true), 'set')) }, 'מתחילים'),
        h('button', { class: 'btn', onclick: async () => { await createChild({ name: 'ילד/ה', photo: null, audio: null, demo: true }); homeScreen(); } }, 'רק לנסות עכשיו'),
        typeof familyWelcome === 'function' && FEATURES.accounts ? h('button', { class: 'btn', onclick: () => familyWelcome() }, 'יש לי חשבון או הזמנה למשפחה') : null),
      h('p', { class: 'muted' }, '"רק לנסות" נכנס מיד למשחק עם מילים מוכנות, בלי קוד, שם או תמונה. אפשר להשלים אחר כך במסך ההורה (לחיצה ארוכה על ⚙).'))));
}

// ---------- shared editor parts: photo + recording ----------
function photoPicker(draft, onChange) {
  const pic = h('div', { class: 'edit-pic' });
  const draw = () => pic.replaceChildren(draft.photo ? h('img', { src: URL.createObjectURL(draft.photo), alt: '' }) : h('span', { class: 'emoji' }, draft.emoji || '📷'));
  const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    draft.photo = await shrinkImage(f); draft.photoV = uid(); draw(); onChange && onChange();
  } });
  const btn = h('label', { class: 'btn primary' }, '📷 צילום או בחירת תמונה', input);
  draw();
  return { pic, btn, input, draw };
}

function recorder(draft, getText) {
  let rec = null, chunks = [];
  const recBtn = h('button', { class: 'btn' }, draft.audio ? '🎙️ הקלטה מחדש' : '🎙️ הקלטה');
  const state = h('span', { class: 'muted' });
  const draw = () => { state.textContent = draft.audio ? 'יש הקלטה שלך ✓' : (draft.audioFile ? 'קול מוכן' : 'אין קול עדיין – כדאי להקליט'); };
  recBtn.addEventListener('click', async () => {
    if (rec && rec.state === 'recording') { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = [];
      rec = new MediaRecorder(stream);
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        draft.audio = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }); draft.audioV = uid();
        recBtn.textContent = '🎙️ הקלטה מחדש'; recBtn.classList.remove('recording'); draw();
      };
      rec.start();
      recBtn.textContent = '⏹ עצירה'; recBtn.classList.add('recording'); state.textContent = 'מקליט… להגיד את המילה לאט וברור, ואז עצירה';
    } catch (e) { alert('אין גישה למיקרופון. צריך לאשר מיקרופון.'); }
  });
  const playBtn = h('button', { class: 'btn', onclick: () => {
    if (draft.audio) play(URL.createObjectURL(draft.audio), getText());
    else play(vpath(draft.audioFile), getText());
  } }, '▶ השמעה');
  draw();
  return h('div', { class: 'field' }, 'קול', h('div', { class: 'btns' }, recBtn, playBtn), state);
}

// Add or edit a child. A new child's name + photo + voice become their first word.
function childEditor(c, firstRun = false) {
  const isNew = !c;
  const draft = c ? { ...c } : { name: '', photo: null, audio: null };
  const nameIn = h('input', { class: 'text-in', dir: 'rtl', lang: 'he', value: draft.name, placeholder: 'השם, אפשר עם ניקוד', autocomplete: 'off' });
  const P = photoPicker(draft);
  const close = () => overlay.remove();
  let wasDemoNow = false;
  const save = async () => {
    draft.name = fixFinals(nameIn.value.trim());
    if (!draft.name) { alert('צריך לכתוב שם'); return; }
    if (isNew) await createChild(draft);
    else {
      const wasDemo = c.demo; wasDemoNow = !!wasDemo;
      Object.assign(c, draft); c.demo = false; await saveChildren();
      if (wasDemo) {
        // The quick try now gets a real name: it becomes her first word, like for a new child.
        await DB.putWord({ id: uid(), childId: c.id, text: c.name, emoji: '🙂', photo: c.photo, photoV: c.photoV, audio: c.audio, audioV: c.audioV, audioFile: null, status: 'active', streak: 0, order: -Date.now() });
        await loadChild(c); await rebalance();
      } else {
      // Keep the child's name-word in step with the profile.
      const all = (await DB.allWords()).filter(w => w.childId === c.id);
      const nameWord = all.sort((a, b) => a.order - b.order)[0];
      if (nameWord && c.photo && !nameWord.photo) { nameWord.photo = c.photo; nameWord.photoV = c.photoV; await DB.putWord(nameWord); }
      await loadChild(c);
      }
    }
    close();
    const next = () => (firstRun ? homeScreen() : parentScreen());
    if ((isNew || wasDemoNow) && typeof homeWordsWizard === 'function') return homeWordsWizard(next);
    next();
  };
  const del = async () => {
    if (!confirm(`למחוק את הפרופיל של "${c.name}" עם כל המילים, התמונות וההתקדמות? אי אפשר לבטל.`)) return;
    for (const w of (await DB.allWords()).filter(w => w.childId === c.id)) await DB.delWord(w.id);
    children = children.filter(x => x.id !== c.id); await saveChildren();
    close();
    if (children.length) { await loadChild(children[0]); parentScreen(); } else { child = null; onboarding(); }
  };
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'modal' },
    h('h2', {}, isNew ? 'ילד או ילדה חדשים' : 'עריכת פרופיל'),
    h('label', { class: 'field' }, 'שם', nameIn),
    h('div', { class: 'field' }, 'תמונה – לא חובה (אם יש, היא תהיה גם המילה הראשונה במשחק)', h('div', { class: 'pic-row' }, P.pic, h('div', { class: 'col' }, P.btn))),
    h('p', { class: 'muted' }, 'רק השם חובה. תמונה והקלטה אפשר להוסיף אחר כך.'),
    recorder(draft, () => nameIn.value),
    h('div', { class: 'btns end' },
      h('button', { class: 'btn primary', onclick: save }, 'שמירה'),
      firstRun ? null : h('button', { class: 'btn', onclick: close }, 'ביטול'),
      isNew ? null : h('button', { class: 'btn danger', onclick: del }, 'מחיקת פרופיל'))));
  document.body.append(overlay);
}

// ---------- game ----------
let G = null;
function usableWords() { return words.filter(w => w.status !== 'paused'); }

function startGame(type) {
  typeof track === 'function' && track({ k: 'start', g: type });
  if (GAMES[type] && GAMES[type].start) return GAMES[type].start(); // games with their own screen (games.js)
  G = { type, n: 0, last: null, combo: 0 };
  nextTrial();
}

function pickWeighted(items, streakOf) {
  // Items with a lower streak come up more often; never the same target twice in a row.
  const pool = items.filter(x => x !== G.last);
  const list = pool.length ? pool : items;
  const weights = list.map(x => 1 + Math.max(0, MASTERED - streakOf(x)));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

function letterTrial() {
  const pool = S.letters.length ? S.letters : DEFAULTS.letters;
  const target = pickWeighted(pool, ch => letterStreak[ch] || 0);
  const opts = [target];
  const candidates = shuffle(pool.filter(c => c !== target)).concat(shuffle(LETTERS.filter(l => !l.final).map(l => l.ch)));
  for (const c of candidates) {
    if (opts.length >= nOpts()) break;
    if (!opts.includes(c) && opts.every(o => !looksAlike(o, c))) opts.push(c);
  }
  const L = LETTERS.find(l => l.ch === target);
  return {
    target, options: shuffle(opts), streak: letterStreak[target] || 0,
    say: () => playLetter(L),
    label: c => c,
    prompt: () => h('button', { class: 'speaker big', 'aria-label': 'להשמיע שוב', onclick: () => playLetter(L) }, '🔊'),
    onRight: async first => { letterStreak[target] = first ? (letterStreak[target] || 0) + 1 : Math.min(letterStreak[target] || 0, 2); await saveProgress(); },
    onWrong: async () => { letterStreak[target] = Math.min(letterStreak[target] || 0, 2); await saveProgress(); },
  };
}

function wordTrial() {
  const active = byStatus('active'), review = byStatus('review');
  let pool = active;
  if (review.length && (Math.random() < 0.25 || !active.length)) pool = review;
  const target = pickWeighted(pool, w => w.streak);
  const opts = [target];
  const others = shuffle(usableWords().filter(w => w.id !== target.id && stripNiqqud(w.text) !== stripNiqqud(target.text)));
  // Prefer words that start with a different letter (easier to tell apart at first).
  others.sort((a, b) => (firstLetter(a.text) === firstLetter(target.text)) - (firstLetter(b.text) === firstLetter(target.text)));
  for (const w of others) { if (opts.length >= nOpts()) break; opts.push(w); }
  return {
    target, options: shuffle(opts), streak: target.streak,
    say: () => playWord(target),
    label: w => show(w.text),
    prompt: () => h('div', { class: 'picture-wrap' },
      wordImg(target, 'picture'),
      h('button', { class: 'speaker', 'aria-label': 'להשמיע שוב', onclick: () => playWord(target) }, '🔊')),
    onRight: async first => {
      target.streak = first ? target.streak + 1 : Math.min(target.streak, 2);
      if (target.status === 'active' && target.streak >= MASTERED) { target.status = 'review'; target.streak = 3; G.newWordLearned = true; }
      await DB.putWord(target);
      await promoteIfRoom();
    },
    onWrong: async () => { target.streak = Math.min(target.streak, 2); await DB.putWord(target); },
  };
}

// "מה חסר?": a picture and its word with the first letter missing; she picks the letter.
function gapWords() { return usableWords().filter(w => SYL_BASE.includes(firstLetter(w.text)) && stripNiqqud(w.text).trim().length >= 2); }
function splitFirst(text) {
  const t = text.trim(), i = t.indexOf(firstLetter(t));
  let j = i + 1; while (j < t.length && /[֑-ׇ]/.test(t[j])) j++;
  return [t.slice(i, j), t.slice(j)];
}
function gapTrial() {
  const target = pickWeighted(gapWords(), w => w.gapStreak || 0);
  const ch = firstLetter(target.text), [head, rest] = splitFirst(target.text);
  const opts = [ch];
  for (const c of shuffle(S.letters.filter(x => SYL_BASE.includes(x))).concat(shuffle(SYL_BASE.split('')))) {
    if (opts.length >= nOpts()) break;
    if (!opts.includes(c) && opts.every(o => !looksAlike(o, c))) opts.push(c);
  }
  const box = h('span', { class: 'gap-box' }, '?');
  return {
    target: ch, item: target, options: shuffle(opts), streak: target.gapStreak || 0,
    say: () => playWord(target),
    label: c => c,
    prompt: () => h('div', { class: 'picture-wrap' },
      wordImg(target, 'picture small'),
      h('div', { class: 'gap-word', dir: 'rtl' }, box, show(rest)),
      h('button', { class: 'speaker', 'aria-label': 'להשמיע שוב', onclick: () => playWord(target) }, '🔊')),
    onRight: async first => {
      box.textContent = show(head); box.classList.add('filled');
      target.gapStreak = first ? (target.gapStreak || 0) + 1 : Math.min(target.gapStreak || 0, 2);
      await DB.putWord(target);
    },
    onWrong: async () => { target.gapStreak = Math.min(target.gapStreak || 0, 2); await DB.putWord(target); },
  };
}

// Syllables: she hears "בָּ" and picks it. Letters come from her active letters, vowels from the parent's choice.
const sylKey = k => 'syl:' + k;
const sylParts = k => k.split('|');
const sylShown = k => { const [ch, v] = sylParts(k); return sylText(ch, v); };
function playSyl(k, then) { const [ch, v] = sylParts(k); play(recSrc(sylKey(k)) || vpath(sylAudio(ch, v)), sylText(ch, v), then); }
function sylPool() {
  const ls = S.letters.filter(c => SYL_BASE.includes(c));
  const vs = S.vowels && S.vowels.length ? S.vowels : ['a'];
  return (ls.length >= 2 ? ls : DEFAULTS.letters).flatMap(ch => vs.map(v => ch + '|' + v));
}
function sylTrial() {
  const pool = sylPool(), vs = S.vowels && S.vowels.length ? S.vowels : ['a'];
  const target = pickWeighted(pool, k => letterStreak[sylKey(k)] || 0);
  const opts = [target];
  const all = shuffle(SYL_BASE.split('').flatMap(ch => vs.map(v => ch + '|' + v)));
  for (const k of shuffle(pool.slice()).concat(all)) {
    if (opts.length >= nOpts()) break;
    const [ch] = sylParts(k);
    // Same letter with another vowel is fine (that is the skill); different letters must not look alike.
    if (!opts.includes(k) && opts.every(o => sylParts(o)[0] === ch || !looksAlike(sylParts(o)[0], ch))) opts.push(k);
  }
  return {
    target, options: shuffle(opts), streak: letterStreak[sylKey(target)] || 0,
    say: () => playSyl(target),
    label: sylShown,
    prompt: () => h('button', { class: 'speaker big', 'aria-label': 'להשמיע שוב', onclick: () => playSyl(target) }, '🔊'),
    onRight: async first => { const k = sylKey(target); letterStreak[k] = first ? (letterStreak[k] || 0) + 1 : Math.min(letterStreak[k] || 0, 2); await saveProgress(); },
    onWrong: async () => { const k = sylKey(target); letterStreak[k] = Math.min(letterStreak[k] || 0, 2); await saveProgress(); },
  };
}

function nextTrial() {
  if (G.n >= S.trials) return endScreen();
  G.n++;
  const T = { letter: letterTrial, word: wordTrial, gap: gapTrial, syl: sylTrial }[G.type]();
  G.last = T.item || T.target;
  // Hint mode (parent): full = glow + dim the rest; soft = a light frame only; off = nothing until a wrong answer.
  const mode = S.hint || 'soft';
  let hint = mode === 'off' ? 0 : mode === 'soft' ? Math.min(hintFor(T.streak), 1) : hintFor(T.streak), first = true, done = false;
  const hint0 = hint;
  const trackIt = () => (G.type === 'word' ? T.target.text : G.type === 'gap' ? T.item.text : G.type === 'syl' ? 'syl:' + sylParts(T.target)[0] : T.target);

  const choices = T.options.map(o => h('button', { class: 'choice' + (G.type === 'word' ? ' word' : G.type === 'syl' ? ' syl' : ''), dir: 'rtl' }, T.label(o)));
  const applyHint = () => choices.forEach((b, i) => {
    const right = T.options[i] === T.target;
    b.classList.remove('hint-1', 'hint-2', 'hint-3', 'dim');
    if (right && hint) b.classList.add('hint-' + hint);
    if (!right && hint === 3) b.classList.add('dim');
  });
  // Say any option out loud: the word she chose, the letter, or the syllable.
  const sayOpt = (o, then) => {
    if (G.type === 'word') return playWord(o, then);
    if (G.type === 'syl') return playSyl(o, then);
    const L = LETTERS.find(l => l.ch === o);
    return play(recSrc('letter:' + o) || vpath(L.audio), L.name, then);
  };
  let locked = false; // while the feedback is speaking, taps wait
  choices.forEach((b, i) => b.addEventListener('click', async () => {
    if (done || locked) return;
    const o = T.options[i];
    if (o === T.target) {
      done = true;
      typeof track === 'function' && track({ k: 'ans', g: G.type, it: trackIt(), ok: first, h: hint0 > 0 });
      b.classList.add('right');
      chime(first && hint === 0);
      if (first) G.combo = (G.combo || 0) + 1;
      if (first && S.fireworks && G.combo % S.fireworks === 0 && G.n < S.trials) fireworks(1600);
      await T.onRight(first);
      // "אבא – כל הכבוד!": the word again, then praise (also after a mistake), and a big ⭐ on the screen.
      cheer();
      const game = G; let went = false;
      const go = () => { if (went) return; went = true; if (G === game && document.querySelector('.game')) nextTrial(); };
      const sayRight = then => (G.type === 'gap' ? playWord(T.item, then) : sayOpt(T.target, then));
      const sayItem = G.type === 'gap' ? T.item : G.type === 'word' ? T.target : null;
      speakRight(() => sayRight(() => (S.sayToo && sayItem && typeof sayToo === 'function' && G === game ? sayToo(sayItem, go) : setTimeout(go, 450))));
      setTimeout(() => { if (!G || !G.holdSay) go(); }, 8000); // never stuck if a sound does not end
    } else {
      // Errorless: no ✖. She hears (and in the word game sees) what she chose, then "בוא ננסה שוב", then the prompt again.
      if (first) await T.onWrong();
      first = false; hint = mode === 'full' ? 3 : 2; applyHint(); G.combo = 0;
      locked = true;
      const peek = G.type === 'word' ? h('div', { class: 'peek' },
        o.photo || o.img ? wordImg(o, 'peek-img') : h('span', { class: 'peek-emoji' }, o.emoji || '❔'),
        h('span', { class: 'peek-word' }, show(o.text))) : null;
      if (peek) b.append(peek);
      b.classList.add('chosen');
      const release = () => { if (!locked) return; locked = false; if (peek) peek.remove(); b.classList.remove('chosen'); fadeAway(b); };
      const t0 = Date.now(); // the picture stays at least 2 s, also with the sound off
      sayOpt(o, () => speakTryAgain(() => setTimeout(() => { release(); setTimeout(T.say, 250); }, Math.max(0, 2000 - (Date.now() - t0)))));
      setTimeout(release, 9000);
    }
  }));
  applyHint();

  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' },
    Array.from({ length: S.trials }, (_, i) => h('span', { class: i < G.n - 1 ? 'dot done' : i === G.n - 1 ? 'dot now' : 'dot' })));
  screen(h('section', { class: 'game' },
    h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'), dots),
    h('div', { class: 'prompt' }, T.prompt()),
    h('div', { class: 'choices n' + choices.length }, choices)));
  setTimeout(T.say, 350);
}

// A wrong choice softly shrinks and fades; its place stays empty so the other buttons do not move.
function fadeAway(el) { el.disabled = true; el.classList.add('gone'); }
function endScreen() {
  chime(true);
  const type = G && G.type;
  typeof track === 'function' && track({ k: 'end', g: type });
  markDone(type);
  const starN = h('span', { class: 'end-count' });
  screen(h('section', { class: 'end' },
    h('div', { class: 'end-hero', 'aria-hidden': 'true' }, nivti('end-friend'), h('span', { class: 'end-wave' }, '👋')),
    h('div', { class: 'end-text' }, show('סִיַּמְנוּ!'), h('br'), show('כָּל הַכָּבוֹד!')),
    h('div', { class: 'end-mark' }, '⭐', starN),
    h('div', { class: 'end-btns' },
      type && GAMES[type] ? h('button', { class: 'end-btn wide', onclick: () => startGame(type) }, h('span', { class: 'end-ic' }, '🔁'), h('span', {}, show('עוֹד פַּעַם'))) : null,
      h('button', { class: 'end-btn wide', onclick: homeScreen }, h('span', { class: 'end-ic' }, '🏠'), h('span', {}, show('הַבַּיְתָה'))))));
  // One more star for every finished round (kept per child).
  DB.get('stars:' + child.id).then(n => { n = (n || 0) + 1; DB.set('stars:' + child.id, n); starN.textContent = ' ' + n; });
  speakDone();
  fireworks(2600);
  celebrate();
  if (typeof stickerReward === 'function') stickerReward($app.querySelector('.end'));
}
function speakTryAgain(then) { play(recSrc('ui:tryagain') || vpath('ui/tryagain.mp3'), 'בוא ננסה שוב', then); }
// Specific praise (#9): "נָכוֹן!" and then the letter or word itself.
function speakRight(then) { play(recSrc('ui:right') || vpath('ui/right.mp3'), 'נכון!', then); }
function speakBravo(then) { play(recSrc('ui:bravo') || vpath('ui/bravo.mp3'), 'כל הכבוד!', then); }
// A big star and "כל הכבוד!" in the middle of the screen for a moment.
function cheer() {
  const el = h('div', { class: 'cheer', 'aria-hidden': 'true' }, h('span', { class: 'cheer-star' }, '⭐'), h('span', { class: 'cheer-text' }, show('כָּל הַכָּבוֹד!')));
  document.body.append(el);
  setTimeout(() => el.remove(), 1700);
  celebrate();
}
// Soft paper confetti that floats down slowly. Few pieces in calm, none when motion is off.
function celebrate() {
  const m = motion();
  if (m === 'off') return;
  const n = m === 'full' ? 26 : 10;
  const colors = ['#ffd66b', '#7cc49a', '#9ec9f5', '#f4a7b9', '#ffb86b', '#b9a7f4'];
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const p = h('i', { class: i % 3 === 0 ? 'round' : '' });
    p.style.cssText = `left:${4 + Math.random() * 92}%;background:${colors[i % colors.length]};animation-delay:${(Math.random() * 0.5).toFixed(2)}s;` +
      `animation-duration:${((m === 'full' ? 2.4 : 3.4) + Math.random()).toFixed(2)}s;--dx:${Math.round((Math.random() * 2 - 1) * 70)}px;--r:${Math.round(180 + Math.random() * 360)}deg`;
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 5000);
}
function speakAgain(then) { play(recSrc('ui:again') || vpath('ui/again.mp3'), 'ננסה שוב', then); }

// Fireworks after a few first-try answers in a row (and at the end). Soft colors, short, no loud bang.
// The parent can make them rarer or turn them off; with "reduce motion" on the device they are a gentle glow.
function fireworks(ms = 2200) {
  if (!S.fireworks) return;
  if (motion() === 'off') { sparkle(); return; }
  const cv = h('canvas', { class: 'fireworks', 'aria-hidden': 'true' });
  document.body.append(cv);
  const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const calm = motion() !== 'full';
  const colors = ['#ffd66b', '#7cc49a', '#4f9d93', '#f4a7b9', '#9ec9f5', '#ffb86b'];
  const parts = [];
  const burst = (x, y) => {
    const c = colors[Math.floor(Math.random() * colors.length)], n = calm ? 14 : 46;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n, sp = (calm ? 1.2 : 2.5) + Math.random() * (calm ? 1 : 3.5);
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c });
    }
    sparkle();
  };
  const W = innerWidth, H = innerHeight, shots = calm ? 1 : 4;
  for (let i = 0; i < shots; i++) setTimeout(() => burst(W * (0.2 + Math.random() * 0.6), H * (0.15 + Math.random() * 0.35)), i * 320);
  const t0 = performance.now();
  const tick = now => {
    ctx.clearRect(0, 0, W, H);
    for (const q of parts) {
      q.x += q.vx; q.y += q.vy; q.vy += 0.05; q.vx *= 0.985; q.life -= 0.012;
      if (q.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, q.life); ctx.fillStyle = q.c;
      ctx.beginPath(); ctx.arc(q.x, q.y, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    if (now - t0 < ms) requestAnimationFrame(tick); else cv.remove();
  };
  requestAnimationFrame(tick);
}
function sparkle() {
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    [1319, 1568, 2093].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.06;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch (e) { /* audio blocked */ }
}
function speakDone() { play(recSrc('ui:done') || vpath('ui/done.mp3'), 'סיימנו! כל הכבוד!'); }

// ---------- parent screen ----------
const STATUS_LABEL = { active: 'פעילה', queue: 'בתור', review: 'חזרה', paused: 'עצורה' };

function seg(label, values, cur, onPick, fmt = v => v) {
  return h('div', { class: 'row' }, h('span', { class: 'row-label' }, label),
    h('div', { class: 'seg' }, values.map(v => h('button', { class: v === cur ? 'on' : '', onclick: () => onPick(v) }, fmt(v)))));
}

// Several on/off choices in one row (at least `min` stay on).
// The parent taps games in the order of the day (up to 3). Tapping a chosen one removes it.
function todayPicker(set) {
  const cur = (S.today && S.today.length ? S.today : DEFAULTS.today).filter(g => GAMES[g]);
  return h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'סדר היום (2–3 משחקים, לפי הסדר)'),
    h('div', { class: 'seg wrap' }, Object.keys(GAMES).map(g => {
      const i = cur.indexOf(g);
      return h('button', { class: i >= 0 ? 'on' : '', onclick: () => {
        const next = i >= 0 ? cur.filter(x => x !== g) : [...cur, g].slice(-3);
        if (next.length < 1) return;
        set('today', next);
      } }, (i >= 0 ? (i + 1) + '. ' : '') + GAMES[g].name);
    })),
    h('p', { class: 'muted' }, 'סדר יום קבוע וצפוי (קודם ← אחר כך ← סיימנו) עוזר לילדים על הרצף. 5–10 דקות ביום מספיקות, ומסיימים בהצלחה.'));
}
function multi(label, values, cur, onSet, fmt, min) {
  return h('div', { class: 'row' }, h('span', { class: 'row-label' }, label),
    h('div', { class: 'seg wrap' }, values.map(v => h('button', { class: cur.includes(v) ? 'on' : '', onclick: () => {
      const next = cur.includes(v) ? cur.filter(x => x !== v) : values.filter(x => cur.includes(x) || x === v);
      if (next.length < min) return;
      onSet(next);
    } }, fmt(v)))));
}

function parentScreen() {
  player.pause();
  const set = async (k, v) => { S[k] = v; await saveSettings(); if (k === 'activeMax') await rebalance(); parentScreen(); };
  const letterChips = LETTERS.map(l => {
    const on = S.letters.includes(l.ch), st = letterStreak[l.ch] || 0;
    return h('button', { class: 'chip letter' + (on ? ' on' : ''), title: l.name, onclick: async () => {
      if (on && S.letters.length <= 2) { alert('צריך לפחות 2 אותיות פעילות'); return; }
      S.letters = on ? S.letters.filter(c => c !== l.ch) : [...S.letters, l.ch];
      await saveSettings(); parentScreen();
    } }, l.ch, on ? h('span', { class: 'meter m' + Math.min(3, Math.floor(st / 2)) }) : null);
  });

  const groups = ['active', 'queue', 'review', 'paused'].map(st => {
    const list = byStatus(st);
    return h('div', { class: 'wgroup' },
      h('h3', {}, st === 'active' ? `פעילות עכשיו (${list.length}/${S.activeMax})` : `${STATUS_LABEL[st]} (${list.length})`),
      list.length ? list.map(wordRow) : h('p', { class: 'muted' }, '—'));
  });

  const kids = h('div', { class: 'kids' }, children.map(c =>
    h('div', { class: 'kid' + (c.id === child.id ? ' on' : '') },
      h('button', { class: 'kid-pick', onclick: async () => { await loadChild(c); parentScreen(); } }, avatar(c, 'kid-photo'), h('span', {}, c.name)),
      h('button', { class: 'icon', 'aria-label': 'עריכת פרופיל', onclick: () => childEditor(c) }, '✎'))),
    h('button', { class: 'kid add', onclick: () => childEditor(null) }, '+ ילד/ה'));

  screen(h('section', { class: 'parent' },
    typeof inboxCard === 'function' ? inboxCard() : null,
    h('div', { class: 'parent-top' }, h('h1', {}, 'מסך הורה'), h('div', { class: 'btns top-btns' }, typeof logoutBtn === 'function' ? logoutBtn() : null, h('button', { class: 'btn', onclick: () => (children.length > 1 ? childPicker() : homeScreen()) }, 'חזרה למשחק'))),
    howToCard(),
    h('div', { class: 'card' }, h('h2', {}, 'ילדים'),
      h('p', { class: 'muted' }, 'לכל ילד יש מילים, הגדרות והתקדמות משלו. ההגדרות למטה הן של הילד המסומן.'), kids),
    typeof recordAllScreen === 'function' ? h('button', { class: 'snap', onclick: () => recordAllScreen() }, h('span', { class: 'snap-icon' }, '🎙'),
      h('span', {}, h('b', {}, 'להקליט את הכל בקול שלך'), h('br'), h('small', {}, 'אותיות, צלילים ומילים ברצף. נשמר במכשיר וגובר על הקול המוכן'))) : null,
    typeof reportScreen === 'function' ? h('button', { class: 'snap', onclick: reportScreen }, h('span', { class: 'snap-icon' }, '📊'),
      h('span', {}, h('b', {}, 'דוח התקדמות ועצות לתרגול'), h('br'), h('small', {}, 'מה עשינו, מה קשה, מה מעניין, ומה לתרגל הלאה'))) : null,
    typeof accountCard === 'function' ? accountCard() : null,
    typeof familyCard === 'function' ? familyCard() : null,
    typeof staffLinksCard === 'function' ? staffLinksCard() : null,
    typeof pairCard === 'function' ? pairCard() : null,
    typeof routinesCard === 'function' ? routinesCard() : null,
    typeof aacEditor === 'function' ? h('button', { class: 'snap', onclick: aacEditor }, h('span', { class: 'snap-icon' }, '🗣'),
      h('span', {}, h('b', {}, 'לוח תקשורת'), h('br'), h('small', {}, 'מילים קבועות במקום קבוע, משפטים, הקלטה בקול שלך ומצב הדגמה'))) : null,
    typeof homeWordsWizard === 'function' ? h('button', { class: 'snap', onclick: () => homeWordsWizard(parentScreen) }, h('span', { class: 'snap-icon' }, '🏠'),
      h('span', {}, h('b', {}, 'מילים מהבית'), h('br'), h('small', {}, 'אמא, אבא ו-3–5 דברים שלה בצילום אמיתי. הן נכנסות ראשונות'))) : null,
    typeof sayTooCard === 'function' ? sayTooCard() : null,
    h('button', { class: 'snap', onclick: () => wordEditor(null, true) },
      h('span', { class: 'snap-icon' }, '📷'),
      h('span', {}, h('b', {}, 'צלם ולמד'), h('br'), h('small', {}, 'מצלמים משהו מהבית, כותבים מה זה, מקליטים – והוא נכנס למשחק'))),
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, `המילים של ${child.name}`), h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: sharePack }, 'שיתוף מילים'), h('label', { class: 'btn' }, 'הוספת ערכה', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: e => importPack(e.target.files[0]) })), h('button', { class: 'btn primary', onclick: () => wordEditor(null) }, '+ מילה'))),
      h('p', { class: 'muted' }, '⭐ = מילה אהובה: נכנסת ראשונה. אחריה נכנסות מילים עם צילום אמיתי, מילים שהילד/ה בוחר/ת הרבה בלוח, ומילים יומיומיות.'),
      h('p', { class: 'muted' }, 'עוצר מילים: רק המילים ה"פעילות" נלמדות. מילה שנלמדה (6 פעמים נכון ברצף, 3 האחרונות בלי רמז) עוברת ל"חזרה", והבאה בתור נכנסת לבד.'),
      groups),
    voicesCard(),
    typeof libCard === 'function' ? libCard() : null,
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'אותיות פעילות'),
        h('div', { class: 'btns' },
          h('button', { class: 'btn', onclick: async () => { S.letters = LETTERS.map(l => l.ch); await saveSettings(); parentScreen(); } }, 'כל האותיות'),
          h('button', { class: 'btn', onclick: async () => { S.letters = LETTERS.filter(l => !l.final).map(l => l.ch); await saveSettings(); parentScreen(); } }, 'בלי סופיות'),
          h('button', { class: 'btn', onclick: async () => { S.letters = [...DEFAULTS.letters]; await saveSettings(); parentScreen(); } }, 'חזרה ל-6 הראשונות'))),
      h('p', { class: 'muted' }, 'לחיצה מוסיפה או מורידה אות. הפס הקטן מראה כמה האות יציבה. כדאי לא לבחור יחד אותיות דומות (ב/כ, ד/ר, ה/ח/ת).'),
      h('div', { class: 'chips' }, letterChips)),
    h('div', { class: 'card' }, h('h2', {}, 'הגדרות'),
      seg('אפשרויות בכל שאלה', ['auto', 2, 3, 4], S.options, v => set('options', v), v => (v === 'auto' ? 'אוטומטי (2 ← 3 ← 4)' : v)),
      seg('אותיות: מה שומעים', ['sound', 'name', 'both'], S.letterSay || 'sound', v => set('letterSay', v), v => ({ sound: 'צליל (שָׁ)', name: 'שם (שִׁין)', both: 'שניהם' })[v]),
      seg('שאלות בסבב', [4, 6, 8], S.trials, v => set('trials', v)),
      seg('מילים פעילות בכל פעם', [3, 4, 5], S.activeMax, v => set('activeMax', v)),
      seg('קול מוכן', Object.keys(VOICES), S.voice, v => set('voice', v), v => VOICES[v]),
      seg('רמז', ['full', 'soft', 'off'], S.hint || 'soft', v => set('hint', v), v => ({ full: 'מלא', soft: 'עדין', off: 'בלי' }[v])),
      typeof sayTooSetting === 'function' ? sayTooSetting(set) : null,
      seg('מדבקות אחרי כל סבב', [true, false], S.stickers !== false, v => set('stickers', v), v => (v ? 'כן' : 'לא')),
      seg('אנימציות', ['full', 'calm', 'off'], motion(), v => set('motion', v), v => ({ full: 'מלא', calm: 'רגוע', off: 'כבוי' })[v]),
      seg('זיקוקים', [3, 5, 0], S.fireworks ?? 3, v => set('fireworks', v), v => (v ? `כל ${v} הצלחות` : 'כבוי')),
      todayPicker(set),
      seg('מה הילד/ה רואה בבית', [false, true], !!S.showAll, v => set('showAll', v), v => (v ? 'כל המשחקים' : 'רק סדר היום')),
      S.showAll ? multi('משחקים במסך הבית', Object.keys(GAMES), S.games || DEFAULTS.games, v => set('games', v), k => GAMES[k].name, 1) : null,
      seg('לוח מילים ודפי אותיות', ['all', 'letters'], S.wordsFilter || 'all', v => set('wordsFilter', v), v => (v === 'all' ? 'כל המילים' : 'רק מהאותיות הפעילות')),
      multi('תנועות בהברות', Object.keys(SYL_VOWELS), S.vowels || DEFAULTS.vowels, v => set('vowels', v), k => SYL_VOWELS[k], 1),
      seg('ניקוד', [true, false], S.niqqud, v => set('niqqud', v), v => (v ? 'עם' : 'בלי')),
      seg('צלילים וקול', [true, false], S.sound, v => set('sound', v), v => (v ? 'פועל' : 'כבוי')),
      seg(`ברכה בכניסה (שלום ${child.name}, מה שלומך?)`, [true, false], S.greet !== false, v => set('greet', v), v => (v ? 'פועל' : 'כבוי')),
      seg('בת או בן (לברכה וללוח התקשורת)', ['f', 'm'], child.gender || 'f', async v => { child.gender = v; await saveChildren(); parentScreen(); }, v => (v === 'f' ? 'בת' : 'בן'))),
    h('div', { class: 'card' }, h('h2', {}, 'קוד הורה וגיבוי'),
      h('p', { class: 'muted' }, 'הכל שמור רק במכשיר הזה: מילים, תמונות, הקלטות והתקדמות. הגיבוי הוא קובץ אחד ששולחים לטלפון או ל-Drive, ומשחזרים ממנו בכל מכשיר.'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', onclick: () => pinPad(parentScreen, 'set') }, 'שינוי קוד הורה'),
        h('button', { class: 'btn primary', onclick: () => exportData(true) }, 'שליחת גיבוי לטלפון / Drive'),
        h('button', { class: 'btn', onclick: () => exportData(false) }, 'ייצוא לקובץ'),
        h('label', { class: 'btn' }, 'ייבוא מקובץ', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: e => importData(e.target.files[0]) })),
        h('button', { class: 'btn danger', onclick: resetAll }, 'איפוס מלא'))),
    h('p', { class: 'muted credits' }, 'תמונות: Fluent Emoji של Microsoft (MIT). גופנים: Fredoka ו-Assistant (OFL). ', h('a', { href: 'LICENSES.md', target: '_blank', rel: 'noopener' }, 'קרדיטים ורישיונות'))));
}

async function rebalance() {
  const act = byStatus('active');
  for (const w of act.slice(S.activeMax)) { w.status = 'queue'; await DB.putWord(w); }
  await promoteIfRoom();
}

function thumb(w) {
  return w.photo || w.img ? wordImg(w, 'thumb') : h('span', { class: 'thumb emoji' }, w.emoji || '❔');
}

function wordRow(w) {
  const sel = h('select', { onchange: async e => { w.status = e.target.value; w.streak = 0; await DB.putWord(w); await rebalance(); parentScreen(); } },
    Object.entries(STATUS_LABEL).map(([k, v]) => h('option', { value: k, selected: k === w.status }, v)));
  return h('div', { class: 'wrow' },
    typeof favBtn === 'function' ? favBtn(w) : null,
    thumb(w),
    h('span', { class: 'wtext' }, w.text, w.more && w.more.length ? h('small', { class: 'muted' }, ` · ${w.more.length + 1} תמונות`) : null),
    h('span', { class: 'wvoice', title: w.audio ? 'הקלטה שלך' : 'קול מוכן' }, w.audio ? '🎙️' : (w.audioFile ? '🔈' : '—')),
    h('button', { class: 'icon', 'aria-label': 'להשמיע', onclick: () => playWord(w) }, '▶'),
    !w.audio && w.audioFile ? fixBtn(w.audioFile, w.text, parentScreen) : null,
    sel,
    h('button', { class: 'icon', 'aria-label': 'עריכה', onclick: () => wordEditor(w) }, '✎'));
}

// Shrinks a camera photo to at most 900 px so the device does not fill up.
function shrinkImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 900 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => { URL.revokeObjectURL(img.src); res(b); }, 'image/jpeg', 0.85);
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

// snap = "צלם ולמד": the camera opens right away, the new word goes first in line.
function wordEditor(w, snap = false) {
  const isNew = !w;
  const draft = w ? { ...w } : { id: uid(), childId: child.id, text: '', emoji: '', photo: null, audio: null, audioFile: null,
    status: byStatus('active').length < S.activeMax ? 'active' : 'queue', streak: 0, order: snap ? -Date.now() : Date.now() };
  const textIn = h('input', { class: 'text-in', dir: 'rtl', lang: 'he', value: draft.text, placeholder: 'מה בתמונה? למשל: מַיִם', autocomplete: 'off' });
  const fixLine = h('div', { class: 'fix-line' });
  const updateFix = () => {
    const fixed = fixFinals(textIn.value);
    fixLine.replaceChildren();
    if (fixed !== textIn.value) fixLine.append('אות סופית? ', h('button', { class: 'btn small', onclick: () => { textIn.value = fixed; updateFix(); } }, `לתקן ל-"${fixed}"`));
    else if (textIn.value && !/[ְ-ׇּׁׂ]/.test(textIn.value)) fixLine.append('טיפ: מילה עם ניקוד קלה יותר לקריאה. במקלדת עברית: לחיצה ארוכה על אות מציגה ניקוד.');
  };
  textIn.addEventListener('input', updateFix);

  const P = photoPicker(draft, () => textIn.focus());
  const emojiIn = h('input', { class: 'emoji-in', value: draft.emoji || '', maxlength: 4, placeholder: '🙂', oninput: e => { draft.emoji = e.target.value; P.draw(); } });

  const close = () => overlay.remove();
  const save = async () => {
    draft.text = textIn.value.trim();
    if (!draft.text) { alert('צריך לכתוב מה בתמונה'); return; }
    if (!draft.photo && draft.more && draft.more.length) { const m = draft.more.shift(); draft.photo = m.photo; draft.photoV = m.v; } // an extra photo becomes the main one
    if (!isNew && stripNiqqud(draft.text) !== stripNiqqud(w.text)) draft.audioFile = null; // the ready voice belongs to the old word
    if (isNew && snap && draft.status === 'queue') {
      // A photo just taken is what she cares about now: it goes in, the newest active word waits.
      const act = byStatus('active'); const out = act[act.length - 1];
      if (out) { out.status = 'queue'; await DB.putWord(out); }
      draft.status = 'active';
    }
    if (isNew) words.push(draft); else Object.assign(words.find(x => x.id === draft.id), draft);
    await DB.putWord(draft);
    words.sort((a, b) => a.order - b.order);
    await rebalance();
    close(); parentScreen();
  };
  const del = async () => {
    if (!confirm(`למחוק את "${draft.text}"? אי אפשר לבטל.`)) return;
    await DB.delWord(draft.id); words = words.filter(x => x.id !== draft.id); await promoteIfRoom(); close(); parentScreen();
  };

  updateFix();
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'modal' },
    h('h2', {}, snap ? 'צלם ולמד' : isNew ? 'מילה חדשה' : 'עריכת מילה'),
    h('div', { class: 'field' }, 'תמונה', h('div', { class: 'pic-row' }, P.pic,
      h('div', { class: 'col' }, P.btn,
        draft.photo ? h('button', { class: 'btn', onclick: () => { draft.photo = null; P.draw(); } }, 'הסרת תמונה') : null,
        h('span', { class: 'muted' }, 'או אימוג׳י כשאין תמונה:'), emojiIn))),
    typeof morePhotos === 'function' ? morePhotos(draft) : null,
    h('label', { class: 'field' }, 'מה זה (המילה)', textIn), fixLine,
    recorder(draft, () => textIn.value),
    h('div', { class: 'btns end' },
      h('button', { class: 'btn primary', onclick: save }, 'שמירה'),
      h('button', { class: 'btn', onclick: close }, 'ביטול'),
      isNew ? null : h('button', { class: 'btn danger', onclick: del }, 'מחיקה'))));
  document.body.append(overlay);
  if (snap) P.input.click(); else if (isNew) textIn.focus();
}



// ---------- the parent's own voice for letters and phrases ----------
// Any ready voice that does not sound right can be replaced by the parent's recording. It is used for every child.
const PHRASES = [{ key: 'ui:right', label: 'נכון! (לפני האות או המילה)', file: 'ui/right.mp3', say: () => speakRight() }, { key: 'ui:bravo', label: 'כל הכבוד!', file: 'ui/bravo.mp3', say: () => speakBravo() },
  { key: 'ui:tryagain', label: 'בוא ננסה שוב', file: 'ui/tryagain.mp3', say: () => speakTryAgain() },
  { key: 'ui:done', label: 'סיימנו! כל הכבוד!', file: 'ui/done.mp3', say: () => speakDone() },
  { key: 'ui:again', label: 'ננסה שוב (בבניית מילה)', file: 'ui/again.mp3', say: () => speakAgain() }];

// "לא נשמע טוב?" (parent only): up to 4 finished versions of a ready voice; the parent picks one and the child
// hears only that one. Nothing is generated on the device: the versions were made in advance (tools/make_voice.py).
function fixBtn(file, label, after) {
  return h('button', { class: 'icon fix', 'aria-label': 'לא נשמע טוב? בחירת גרסה', title: 'לא נשמע טוב?', onclick: () => voiceFix(file, label, after) }, '🔧');
}
function voiceFix(file, label, after) {
  const me = curVoice(), other = otherVoice(me);
  const opts = [
    { v: '', name: `${VOICES[me]} – רגיל` },
    { v: 'alt', name: `${VOICES[me]} – הגייה אחרת` },
    { v: 'other', name: `${VOICES[other]} – רגיל` },
    { v: 'other-alt', name: `${VOICES[other]} – הגייה אחרת` },
  ];
  const close = () => overlay.remove();
  const rows = opts.map(o => {
    const url = vurl(o.v.includes('other') ? other : me, o.v.includes('alt'), file);
    const cur = (FIX[file] || '') === o.v;
    return h('div', { class: 'vrow' + (cur ? ' picked' : '') },
      h('button', { class: 'icon', 'aria-label': 'להשמיע', onclick: () => { player.pause(); player.src = url; player.play().catch(() => {}); } }, '▶'),
      h('span', { class: 'vlabel' }, o.name),
      cur ? h('span', { class: 'vstate mine' }, 'נבחר') :
        h('button', { class: 'btn small', onclick: async () => {
          if (o.v) FIX[file] = o.v; else delete FIX[file];
          await DB.set('voicefix', FIX); close(); after && after();
        } }, 'לבחור'));
  });
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'modal' },
    h('h2', {}, `לא נשמע טוב? "${label}"`),
    h('p', { class: 'muted' }, 'לשמוע כל גרסה ולבחור את הטובה. הילד ישמע רק את הגרסה שבחרת. אם אף אחת לא טובה – הכי טוב להקליט בקול שלך (🎙️).'),
    rows,
    h('div', { class: 'btns end' }, h('button', { class: 'btn', onclick: close }, 'סגירה'))));
  document.body.append(overlay);
}
let activeRec = null;
async function recordInto(key, btn, onDone) {
  if (activeRec) { activeRec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [], rec = new MediaRecorder(stream);
    activeRec = rec;
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      activeRec = null;
      REC[key] = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }); RECV[key] = uid();
      await DB.set('recs', REC);
      onDone();
    };
    rec.start();
    btn.textContent = '⏹'; btn.classList.add('recording');
  } catch (e) { alert('אין גישה למיקרופון. צריך לאשר מיקרופון.'); }
}

function voiceRow(key, big, label, playFn, file) {
  const row = h('div', { class: 'vrow' });
  const draw = () => {
    const mine = !!REC[key];
    const recBtn = h('button', { class: 'icon', 'aria-label': 'הקלטה' }, '🎙️');
    recBtn.addEventListener('click', () => recordInto(key, recBtn, draw));
    row.replaceChildren(...[
      big ? h('span', { class: 'vbig' }, big) : null,
      h('span', { class: 'vlabel' }, label),
      h('span', { class: 'vstate' + (mine ? ' mine' : '') }, mine ? 'הקול שלך' : (file && FIX[file] ? 'גרסה שבחרת' : 'קול מוכן')),
      h('button', { class: 'icon', 'aria-label': 'להשמיע', onclick: playFn }, '▶'),
      !mine && file ? fixBtn(file, label, draw) : null,
      recBtn,
      mine ? h('button', { class: 'icon', 'aria-label': 'חזרה לקול המוכן', onclick: async () => { delete REC[key]; await DB.set('recs', REC); draw(); } }, '↺') : null].filter(Boolean));
  };
  draw();
  return row;
}

function voicesCard() {
  const body = h('div', { class: 'vlist', hidden: true });
  const toggle = h('button', { class: 'btn', onclick: () => { body.hidden = !body.hidden; toggle.textContent = body.hidden ? 'פתיחה' : 'סגירה'; } }, 'פתיחה');
  body.append(
    h('h3', {}, 'משפטים'),
    ...PHRASES.map(p => voiceRow(p.key, null, p.label, p.say, p.file)),
    h('h3', {}, 'שמות האותיות'),
    ...LETTERS.map(l => voiceRow('letter:' + l.ch, l.ch, l.name, () => playLetter(l), l.audio)),
    h('h3', {}, 'הברות (התנועות שנבחרו בהגדרות)'),
    ...(S.vowels || DEFAULTS.vowels).flatMap(v => SYL_BASE.split('').map(ch => {
      const k = ch + '|' + v;
      return voiceRow(sylKey(k), sylText(ch, v), SYL_VOWELS[v].split(' ')[0], () => playSyl(k), sylAudio(ch, v));
    })));
  const mineCount = Object.keys(REC).length;
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'הקול שלך'), toggle),
    h('p', { class: 'muted' }, `קול מוכן שלא נשמע טוב? מקליטים במקומו בקול שלך: 🎙️ להתחלה, ⏹ לסיום, ↺ חוזר לקול המוכן. 🔧 = לא נשמע טוב? בוחרים גרסה מוכנה אחרת. ההקלטות והבחירות משמשות את כל הילדים (יש ${mineCount} הקלטות שלך). את המילים מקליטים בעריכת כל מילה (✎).`),
    body);
}

// ---------- sharing between families ----------
// A word pack holds only words: text, photo, voice. Never the child's profile, name-word or progress.
function sharePack() {
  const nameWordId = words.slice().sort((a, b) => a.order - b.order).find(w => stripNiqqud(w.text) === stripNiqqud(child.name))?.id;
  const picks = new Set();
  const rows = words.filter(w => w.id !== nameWordId).map(w => {
    const cb = h('input', { type: 'checkbox', onchange: e => (e.target.checked ? picks.add(w.id) : picks.delete(w.id)) });
    return h('label', { class: 'wrow' }, cb, thumb(w), h('span', { class: 'wtext' }, w.text));
  });
  const close = () => overlay.remove();
  const go = async () => {
    if (!picks.size) { alert('צריך לבחור לפחות מילה אחת'); return; }
    const out = { app: 'letters-app', kind: 'pack', v: 1, words: [] };
    for (const w of words.filter(x => picks.has(x.id))) {
      const e = await enc(w);
      out.words.push({ text: e.text, emoji: e.emoji, photo: e.photo, audio: e.audio, audioFile: e.audioFile });
    }
    const name = `ערכת-מילים-${out.words.length}.json`;
    const file = new File([JSON.stringify(out)], name, { type: 'application/json' });
    close();
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'ערכת מילים', text: 'ערכת מילים לאפליקציית אותיות: באפליקציה, במסך הורה → הוספת ערכה' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = h('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove();
  };
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'modal' },
    h('h2', {}, 'שיתוף מילים עם משפחה אחרת'),
    h('p', { class: 'muted' }, 'נשלחות רק המילים שבוחרים, עם התמונה והקול שלהן. בלי הפרופיל, בלי השם ובלי ההתקדמות. כדאי לא לשתף תמונות שרואים בהן אנשים מהמשפחה.'),
    h('div', {}, rows),
    h('div', { class: 'btns end' }, h('button', { class: 'btn primary', onclick: go }, 'שיתוף'), h('button', { class: 'btn', onclick: close }, 'ביטול'))));
  document.body.append(overlay);
}

async function importPack(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'letters-app' || data.kind !== 'pack') throw new Error('not a pack');
    const have = new Set(words.map(w => stripNiqqud(w.text)));
    const fresh = data.words.filter(w => w.text && !have.has(stripNiqqud(w.text)));
    if (!confirm(`להוסיף ${fresh.length} מילים חדשות ל${child.name}? הן ייכנסו לתור.` + (fresh.length < data.words.length ? ` (${data.words.length - fresh.length} כבר קיימות)` : ''))) return;
    let order = Date.now();
    for (const w of fresh) {
      const d = await dec(w);
      const rec = { id: uid(), childId: child.id, text: d.text, emoji: d.emoji || '', photo: d.photo, photoV: uid(), audio: d.audio, audioV: uid(),
        audioFile: typeof d.audioFile === 'string' && /^words\/[a-z]+\.mp3$/.test(d.audioFile) ? d.audioFile : null,
        status: 'queue', streak: 0, order: order++ };
      await DB.putWord(rec); words.push(rec);
    }
    await promoteIfRoom(); parentScreen();
  } catch (e) { alert('הקובץ לא נקרא. צריך ערכת מילים של האפליקציה הזאת.'); }
}

// ---------- backup ----------
const blobToDataUrl = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
const dataUrlToBlob = async u => (await fetch(u)).blob();
const enc = async o => ({ ...o, photo: o.photo ? await blobToDataUrl(o.photo) : null, audio: o.audio ? await blobToDataUrl(o.audio) : null, ...(o.staffAudio ? { staffAudio: await blobToDataUrl(o.staffAudio) } : {}),
  ...(o.more ? { more: await Promise.all(o.more.map(async m => ({ v: m.v, photo: await blobToDataUrl(m.photo) }))) } : {}) });
const dec = async o => ({ ...o, photo: o.photo ? await dataUrlToBlob(o.photo) : null, audio: o.audio ? await dataUrlToBlob(o.audio) : null, ...(o.staffAudio ? { staffAudio: await dataUrlToBlob(o.staffAudio) } : {}),
  ...(o.more ? { more: await Promise.all(o.more.map(async m => ({ v: m.v, photo: await dataUrlToBlob(m.photo) }))) } : {}) });

async function exportData(share = false) {
  const out = { app: 'letters-app', v: 2, at: new Date().toISOString(), pin: PIN, children: [], words: [], kv: {} };
  for (const c of children) {
    out.children.push(await enc(c));
    out.kv['settings:' + c.id] = await DB.get('settings:' + c.id);
    out.kv['letterStreak:' + c.id] = await DB.get('letterStreak:' + c.id);
    for (const k of ['log:', 'stars:', 'stickers:', 'libHidden:', 'aac:']) out.kv[k + c.id] = await DB.get(k + c.id); // report, stars, stickers, hidden words, board
    const rts = await DB.get('routines:' + c.id);
    if (rts) out.kv['routines:' + c.id] = await Promise.all(rts.map(async r => ({ ...r, steps: await Promise.all(r.steps.map(enc)) })));
  }
  for (const w of await DB.allWords()) out.words.push(await enc(w));
  out.recs = {}; for (const [k, b] of Object.entries(REC)) out.recs[k] = await blobToDataUrl(b);
  out.voicefix = FIX;
  const name = `אותיות-גיבוי-${out.at.slice(0, 10)}.json`, blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  // On a phone/tablet: the system share sheet (WhatsApp to yourself, Drive, mail). Otherwise a normal download.
  if (share && navigator.canShare) {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'גיבוי אותיות' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}
async function importData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'letters-app' || data.v !== 2) throw new Error('not ours');
    if (!confirm('הייבוא יחליף את כל הילדים, המילים וההגדרות במכשיר. להמשיך?')) return;
    await DB.clearAll();
    for (const w of data.words) await DB.putWord(await dec(w));
    const kids = []; for (const c of data.children) kids.push(await dec(c));
    await DB.set('children', kids);
    for (const [k, v] of Object.entries(data.kv || {})) {
      if (v == null) continue;
      if (k.startsWith('routines:')) await DB.set(k, await Promise.all(v.map(async r => ({ ...r, steps: await Promise.all(r.steps.map(dec)) }))));
      else await DB.set(k, v);
    }
    if (data.pin) await DB.set('pin', data.pin);
    if (data.voicefix) await DB.set('voicefix', data.voicefix);
    if (data.recs) { const r = {}; for (const [k, u] of Object.entries(data.recs)) r[k] = await dataUrlToBlob(u); await DB.set('recs', r); }
    blobUrls.clear();
    await load(); parentScreen();
  } catch (e) { alert('הקובץ לא נקרא. צריך קובץ גיבוי של האפליקציה הזאת.'); }
}
async function resetAll() {
  if (!confirm('איפוס מלא: כל הילדים, המילים, התמונות, ההקלטות, ההתקדמות וקוד ההורה יימחקו מהמכשיר. אי אפשר לבטל. להמשיך?')) return;
  await DB.clearAll(); blobUrls.clear(); await load(); start();
}

// ---------- keep the screen on ----------
// The screen must not go dark in the middle of a game. Web: Screen Wake Lock (needs https, no permission prompt).
// The APK adds FLAG_KEEP_SCREEN_ON (see README). The lock drops when the app is hidden, so it is taken again on return.
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } } catch (e) { /* not supported or not allowed here */ }
}
document.addEventListener('visibilitychange', keepAwake);
document.addEventListener('pointerdown', keepAwake, { passive: true });

// ---------- start ----------
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
load().then(start);
