'use strict';
// Word board (לוח מילים) and letter pages (מילים לפי אותיות). Free play: no questions, no end.
// Opening a word plays it while each letter lights up with its sound ("karaoke").
// Timing: the voiced part of the audio file is found by its loudness (works for ready voices and parent recordings alike),
// and the letters share that time in sound-groups (a silent ו/י/א/ה lights together with the letter before it).

// ---------- which words ----------
function bankWords() {
  const hidden = new Set(LIBHIDE);
  const libPlain = new Set(LIBRARY.map(l => stripNiqqud(l.text)));
  // the child's own words (photos, recordings) come first in their letter; ready ones that are also in the bank are not doubled
  const own = words.filter(w => w.status !== 'paused' && !(w.audioFile && libPlain.has(stripNiqqud(w.text))));
  let all = own.concat(LIBRARY.filter(l => !hidden.has(l.key)));
  if (S.wordsFilter === 'letters') all = all.filter(w => S.letters.includes(firstLetter(w.text)));
  return all;
}
const BASE_LETTERS = SYL_BASE.split('');
const wordsOf = ch => bankWords().filter(w => firstLetter(w.text) === ch);

// ---------- karaoke ----------
const spanCache = new Map();
async function speechSpan(src) {
  if (!src) return null;
  if (spanCache.has(src)) return spanCache.get(src);
  let span = null;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const ab = await actx.decodeAudioData(await (await fetch(src)).arrayBuffer());
    const d = ab.getChannelData(0), step = Math.round(ab.sampleRate * 0.01), rms = [];
    for (let i = 0; i + step <= d.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += d[j] * d[j]; rms.push(Math.sqrt(s / step)); }
    const thr = Math.max(...rms) * 0.12;
    const a = rms.findIndex(v => v > thr), b = rms.length - 1 - [...rms].reverse().findIndex(v => v > thr);
    if (a >= 0 && b > a) span = [a * 0.01, (b + 1) * 0.01];
  } catch (e) { /* cannot read: even timing */ }
  spanCache.set(src, span);
  return span;
}
// Letters (with their niqqud marks) grouped by sound.
// Syllables, not letters (speech-therapist review #3): "יָ-עֵל" lights up in 2 parts. A letter with its own vowel starts a syllable;
// a letter with no vowel (reading vowel ו/י/ה/א, closing letter, silent shva) joins the syllable before it. Shva at the start or after
// another shva is voiced and starts one. וֹ/וּ after a vowel-less letter carry that letter's vowel. Without niqqud: the old sound grouping.
const VOWEL = /[ֱ-ׇֻ]/, SHVA = 'ְ';
function soundGroups(text) {
  const shown = show(text), clusters = [];
  for (const c of shown) {
    if (/[֑-ׇ]/.test(c) && clusters.length) clusters[clusters.length - 1].t += c;
    else clusters.push({ t: c });
  }
  const hasNiqqud = VOWEL.test(shown);
  let g = -1;
  clusters.forEach((c, i) => {
    const base = c.t[0], prev = clusters[i - 1], next = clusters[i + 1];
    const wordStart = !prev || prev.t === ' ', wordEnd = !next || next.t === ' ';
    let start;
    if (base === ' ') c.space = true;
    else if (wordStart) start = true;
    else if (!hasNiqqud) {
      const marks = c.t.slice(1).replace(/[ּׁׂ]/g, '');
      start = !(((base === 'ו' || base === 'י') && (!marks || /ֹ/.test(c.t))) || ((base === 'ה' || base === 'א') && wordEnd && !marks));
    } else {
      const isMater = k => { const x = clusters[k], y = clusters[k - 1]; if (!x || !y || y.t === ' ' || x.t[0] !== 'ו' || VOWEL.test(y.t) || y.t.includes(SHVA)) return false;
        return (x.t.includes('ּ') && !VOWEL.test(x.t) && !x.t.includes(SHVA)) || /[ֹֺ]/.test(x.t); };
      const voiced = k => clusters[k] && (VOWEL.test(clusters[k].t) || isMater(k));
      const v = VOWEL.test(c.t), sh = c.t.includes(SHVA), psh = prev && prev.t.includes(SHVA);
      const furtive = wordEnd && /[חעה]/.test(base) && c.t.includes('ַ') && voiced(i - 1);
      if (isMater(i) || furtive) start = false; // וּ/וֹ carry the vowel of the letter before; furtive patah is heard with the last syllable
      else if (v) start = true;
      else if (isMater(i + 1)) start = true; // the letter right before וּ/וֹ opens that syllable
      else if (sh) start = psh && !wordEnd; // second of two shvas is voiced
      else start = false; // reading vowel, closing letter
    }
    if (!c.space && start) g++;
    c.g = c.space ? -1 : Math.max(g, 0);
  });
  return { clusters, n: g + 1 };
}
function karaokeWord(w, cls = '') {
  const { clusters, n } = soundGroups(w.text);
  const spans = clusters.map(c => (c.space ? h('span', { class: 'ks' }, ' ') : h('span', { class: 'kl', 'data-g': c.g }, c.t)));
  const el = h('div', { class: 'kword ' + cls, dir: 'rtl' }, spans);
  el.n = n; el.letters = spans.filter(s => s.classList.contains('kl'));
  return el;
}
let karaokeRun = 0;
function sayKaraoke(w, el) {
  const run = ++karaokeRun;
  const light = g => el.letters.forEach(s => { const k = +s.dataset.g; s.classList.toggle('lit', k === g); s.classList.toggle('was', k < g); });
  const clear = () => el.letters.forEach(s => s.classList.remove('lit', 'was'));
  const src = w.audio ? urlForBlob(w.id + ':a:' + w.audioV, w.audio) : (w.audioFile && recSrc('w:' + w.audioFile)) || vpath(w.audioFile);
  clear();
  const timed = (ms) => { for (let g = 0; g < el.n; g++) setTimeout(() => { if (run === karaokeRun) light(g); }, g * ms); setTimeout(() => { if (run === karaokeRun) clear(); }, el.n * ms + 500); };
  if (!S.sound || !src) { playWord(w); timed(420); return; }
  playWord(w, () => { if (run === karaokeRun) setTimeout(() => { if (run === karaokeRun) clear(); }, 400); });
  speechSpan(src).then(span => {
    if (run !== karaokeRun) return;
    if (!span) return timed(Math.max(260, ((player.duration || 1.2) * 1000) / el.n));
    const [a, b] = span, tick = () => {
      if (run !== karaokeRun) return;
      const t = player.currentTime;
      if (t >= a) light(Math.min(el.n - 1, Math.floor(((t - a) / Math.max(0.2, b - a)) * el.n)));
      if (!player.paused && !player.ended) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
const letterFor = ch => LETTERS.find(l => l.ch === ch) || LETTERS.find(l => l.ch === stripNiqqud(ch));

// ---------- the big word (overlay) ----------
function openWord(list, i) {
  const w = list[i];
  typeof track === 'function' && track({ k: 'pick', g: G && G.type, it: w.text });
  const kw = karaokeWord(w, 'big');
  kw.letters.forEach(s => s.addEventListener('click', e => { e.stopPropagation(); const L = letterFor(s.textContent[0]); if (L) { karaokeRun++; playLetter(L); s.classList.add('lit'); setTimeout(() => s.classList.remove('lit'), 700); } }));
  const card = h('button', { class: 'wb-big', 'aria-label': 'להשמיע שוב', onclick: () => sayKaraoke(w, kw) }, wordImg(w, 'wb-big-img'));
  const go = d => { const j = i + d; if (j >= 0 && j < list.length) { close(); openWord(list, j); } };
  const layer = h('div', { class: 'wb-layer', role: 'dialog' },
    h('div', { class: 'wb-sheet' },
      h('button', { class: 'wb-close', 'aria-label': 'סגירה', onclick: () => close() }, '✕'),
      card, kw,
      h('div', { class: 'wb-nav' },
        h('button', { class: 'wb-arrow', 'aria-label': 'הקודמת', disabled: i === 0, onclick: () => go(-1) }, '→'),
        h('button', { class: 'speaker', 'aria-label': 'להשמיע', onclick: () => sayKaraoke(w, kw) }, '🔊'),
        h('button', { class: 'wb-arrow', 'aria-label': 'הבאה', disabled: i === list.length - 1, onclick: () => go(1) }, '←'))));
  const close = () => { karaokeRun++; player.pause(); layer.remove(); };
  layer.addEventListener('click', e => { if (e.target === layer) close(); });
  swipe(layer, d => go(d));
  document.body.append(layer);
  setTimeout(() => sayKaraoke(w, kw), 300);
}
// Swipe left/right (RTL: a swipe to the left goes forward).
function swipe(el, cb) {
  let x0 = null;
  el.addEventListener('pointerdown', e => { x0 = e.clientX; });
  el.addEventListener('pointerup', e => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 70) cb(dx < 0 ? 1 : -1); });
}
function wordTile(w, list, i, colorFirst) {
  const [head, rest] = splitFirst(w.text);
  return h('button', { class: 'wb-card', style: `--i:${i % 12}`, onclick: () => openWord(list, i) },
    wordImg(w, 'wb-img'),
    h('span', { class: 'wb-word', dir: 'rtl' }, colorFirst ? h('b', { class: 'first' }, show(head)) : show(head), show(rest)));
}
const backBar = (onBack, mid) => h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'חזרה', onclick: onBack }, '🏠'), mid || h('span'));

// ---------- 📖 word board ----------
function wordBoardGame() {
  G = { type: 'words' };
  const list = bankWords();
  screen(h('section', { class: 'game wboard' }, backBar(homeScreen),
    h('div', { class: 'wb-grid' }, list.map((w, i) => wordTile(w, list, i, false)))));
}

// ---------- 🔤 words by letter ----------
function letterPagesGame() {
  G = { type: 'letterpages' };
  const keys = BASE_LETTERS.map((ch, i) => {
    const n = wordsOf(ch).length;
    return h('button', { class: 'lp-key', style: `--i:${i % 12}`, disabled: !n, onclick: () => letterPage(ch) }, h('span', { class: 'lp-ch' }, ch), h('span', { class: 'lp-n' }, n ? '•'.repeat(Math.min(n, 6)) : ''));
  });
  screen(h('section', { class: 'game lpick' }, backBar(homeScreen), h('div', { class: 'lp-keys', dir: 'rtl' }, keys)));
}
function letterPage(ch) {
  G = { type: 'letterpages' };
  const withWords = BASE_LETTERS.filter(c => wordsOf(c).length);
  const i = withWords.indexOf(ch), list = wordsOf(ch);
  const step = d => { const j = i + d; if (j >= 0 && j < withWords.length) letterPage(withWords[j]); };
  const L = letterFor(ch);
  const sec = h('section', { class: 'game lpage' },
    backBar(letterPagesGame),
    h('div', { class: 'lp-head' },
      h('button', { class: 'wb-arrow', 'aria-label': 'האות הקודמת', disabled: i <= 0, onclick: () => step(-1) }, '→'),
      h('button', { class: 'lp-big', 'aria-label': L ? L.name : ch, onclick: () => L && playLetter(L) }, ch),
      h('button', { class: 'wb-arrow', 'aria-label': 'האות הבאה', disabled: i < 0 || i >= withWords.length - 1, onclick: () => step(1) }, '←')),
    list.length ? h('div', { class: 'wb-grid' }, list.map((w, k) => wordTile(w, list, k, true))) : h('p', { class: 'muted center' }, 'אין עדיין מילים לאות הזאת'));
  swipe(sec, d => step(d));
  screen(sec);
  if (L) setTimeout(() => playLetter(L), 300);
}

// ---------- parent: the ready word bank ----------
function libCard() {
  const toggle = async key => {
    LIBHIDE = LIBHIDE.includes(key) ? LIBHIDE.filter(k => k !== key) : [...LIBHIDE, key];
    await DB.set('libHidden:' + child.id, LIBHIDE); parentScreen();
  };
  return h('div', { class: 'card' },
    h('h2', {}, 'מאגר מילים מוכן (לוח מילים ודפי אותיות)'),
    h('p', { class: 'muted' }, 'מילים עם תמונה וקול מוכן. לחיצה מסתירה מילה או מחזירה אותה. מילים שאתה מוסיף ב"+ מילה" מופיעות גם כאן, בדף של האות שלהן.'),
    BASE_LETTERS.map(ch => {
      const lib = LIBRARY.filter(w => firstLetter(w.text) === ch);
      if (!lib.length) return null;
      return h('div', { class: 'lib-row' }, h('b', { class: 'lib-ch' }, ch),
        h('div', { class: 'chips' }, lib.map(w => h('button', { class: 'chip' + (LIBHIDE.includes(w.key) ? '' : ' on'), onclick: () => toggle(w.key) }, (w.img ? '🖼' : w.emoji) + ' ' + stripNiqqud(w.text)))));
    }));
}

Object.assign(GAMES, {
  words: { icon: '📖', label: 'לוּחַ מִלִּים', name: 'לוח מילים', ok: () => bankWords().length > 0, start: wordBoardGame },
  letterpages: { icon: '🔤', label: 'מִלִּים לְפִי אוֹת', name: 'מילים לפי אותיות', ok: () => true, start: letterPagesGame },
});
