'use strict';
// More games: build a word, bubbles, memory, and the sticker album. Loaded after app.js and uses its helpers.
// Mechanics only are inspired by common reading apps; every look, character and sound here is our own.

// ---------- small shared bits ----------
function pop() { // soft "pop" for a bubble
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
    o.type = 'sine'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(1200, t + 0.08);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.18);
  } catch (e) { /* audio blocked */ }
}
const letterOf = ch => LETTERS.find(l => l.ch === ch);
const sayLetter = ch => { const L = letterOf(ch); if (L) playLetter(L); };
const hintMode = () => S.hint || 'soft';
const startHint = streak => (hintMode() === 'off' ? 0 : hintMode() === 'soft' ? Math.min(hintFor(streak), 1) : hintFor(streak));
const pic = (w, cls) => (w.photo ? h('img', { class: cls, src: urlForBlob(w.id + ':p:' + w.photoV, w.photo), alt: '' }) : h('div', { class: cls + ' emoji' }, w.emoji || '❔'));
function topbar(n, total) {
  return h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'),
    h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: total }, (_, i) => h('span', { class: i < n - 1 ? 'dot done' : i === n - 1 ? 'dot now' : 'dot' }))));
}
const stillHere = cls => !!document.querySelector('.' + cls);
function goodAnswer(first) { // the same reward rhythm as the other games
  if (first) G.combo = (G.combo || 0) + 1; else G.combo = 0;
  if (first && S.fireworks && G.combo % S.fireworks === 0) fireworks(1600);
}

// ========== 1. build a word ==========
// A picture under tiles and empty boxes. She taps the letters in order; each right letter fills a box and lifts a tile.
function buildWords() { return usableWords().filter(w => { const n = stripNiqqud(w.text).replace(/\s/g, '').length; return n >= 2 && n <= 6; }); }
function buildGame() {
  G = { type: 'build', n: 0, total: Math.min(S.trials, 4), last: null, combo: 0 };
  buildRound();
}
function buildRound() {
  if (G.n >= G.total) return endScreen();
  G.n++;
  const w = pickWeighted(buildWords(), x => x.buildStreak || 0);
  G.last = w;
  const letters = stripNiqqud(w.text).replace(/\s/g, '').split('');
  let next = 0, first = true, mistakes = 0;
  const hint0 = startHint(w.buildStreak || 0);
  const slots = letters.map(() => h('span', { class: 'slot' }));
  const tiles = letters.map(() => h('span', { class: 'tile' }));
  const cover = h('div', { class: 'cover n' + Math.min(letters.length, 6) }, tiles);
  const tray = shuffle(letters.map((ch, i) => ({ ch, i }))).map(t => {
    const b = h('button', { class: 'choice small-l', dir: 'rtl' }, t.ch);
    b.addEventListener('click', () => tap(b, t.ch));
    return b;
  });
  const mark = () => {
    const want = letters[next];
    const firstFree = tray.find(b => !b.disabled && b.textContent === want);
    tray.forEach(b => b.classList.remove('hint-1', 'hint-2', 'hint-3'));
    const level = mistakes ? (hintMode() === 'full' ? 3 : 2) : hint0;
    if (firstFree && level) firstFree.classList.add('hint-' + Math.min(level, 2));
  };
  const tap = async (b, ch) => {
    if (b.disabled || next >= letters.length) return;
    if (ch === letters[next]) {
      b.disabled = true; b.classList.add('used');
      slots[next].textContent = ch; slots[next].classList.add('filled');
      tiles[next].classList.add('gone');
      sayLetter(ch);
      next++;
      if (next < letters.length) { mark(); return; }
      // Done: the whole word, with niqqud, and the picture is open.
      word.textContent = show(w.text); word.classList.add('shown');
      chime(first); goodAnswer(first);
      w.buildStreak = first ? (w.buildStreak || 0) + 1 : Math.min(w.buildStreak || 0, 2);
      await DB.putWord(w);
      cheer();
      setTimeout(() => playWord(w, () => speakBravo()), 500);
      const game = G;
      setTimeout(() => { if (G === game && stillHere('build')) buildRound(); }, 3600);
    } else {
      first = false; mistakes++;
      b.classList.add('wobble'); setTimeout(() => b.classList.remove('wobble'), 500);
      mark();
      speakAgain(() => sayLetter(letters[next]));
    }
  };
  const word = h('div', { class: 'built-word' }, ' ');
  screen(h('section', { class: 'game build' },
    topbar(G.n, G.total),
    h('div', { class: 'prompt' }, h('div', { class: 'picture-wrap' },
      h('div', { class: 'reveal' }, pic(w, 'picture small'), cover),
      h('button', { class: 'speaker', 'aria-label': 'להשמיע שוב', onclick: () => playWord(w) }, '🔊'))),
    h('div', { class: 'slots', dir: 'rtl' }, slots), word,
    h('div', { class: 'choices tray' }, tray)));
  mark();
  setTimeout(() => playWord(w), 350);
}

// ========== 2. bubbles ==========
// Bubbles float up. She hears a letter and pops the bubbles that have it. Wrong bubbles just wobble.
function bubblesGame() {
  G = { type: 'bubbles', n: 0, total: 3, last: null, combo: 0 };
  bubbleRound();
}
function bubbleRound() {
  if (G.n >= G.total) return endScreen();
  G.n++;
  const pool = S.letters.length ? S.letters : DEFAULTS.letters;
  const target = pickWeighted(pool, ch => letterStreak[ch] || 0);
  G.last = target;
  const others = pool.filter(c => c !== target && !looksAlike(c, target));
  const fill = others.length ? others : LETTERS.filter(l => !l.final && l.ch !== target && !looksAlike(l.ch, target)).map(l => l.ch);
  const need = 4;
  let got = 0, first = true, timer = null;
  const hintOn = startHint(letterStreak[target] || 0) > 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sky = h('div', { class: 'sky' });
  const meter = h('div', { class: 'bmeter' }, Array.from({ length: need }, () => h('span')));
  const spawn = () => {
    if (!stillHere('bubbles')) { clearInterval(timer); return; }
    if (sky.children.length >= (calm ? 6 : 7)) return;
    // Never leave her without a bubble to pop.
    const hasT = [...sky.children].some(x => x.textContent === target && !x.classList.contains('popped'));
    const isT = !hasT || Math.random() < 0.45;
    const ch = isT ? target : fill[Math.floor(Math.random() * fill.length)];
    const size = 90 + Math.floor(Math.random() * 40);
    // With "reduce motion" on the device the bubbles stand still in random places (no floating).
    const where = calm ? `top:${22 + Math.random() * 58}%;bottom:auto;` : `animation-duration:${10 + Math.random() * 4}s;`;
    const b = h('button', { class: 'bubble' + (isT && hintOn ? ' hinted' : ''), dir: 'rtl',
      style: `right:${5 + Math.random() * 78}%;width:${size}px;height:${size}px;${where}--hue:${Math.floor(Math.random() * 360)}` }, ch);
    b.addEventListener('animationend', () => b.remove());
    b.addEventListener('pointerdown', async e => {
      e.preventDefault();
      if (b.classList.contains('popped')) return;
      if (ch === target) {
        b.classList.add('popped'); pop(); setTimeout(() => b.remove(), 300);
        meter.children[got].classList.add('on'); got++;
        if (got >= need) {
          clearInterval(timer);
          chime(first); goodAnswer(first);
          letterStreak[target] = first ? (letterStreak[target] || 0) + 1 : Math.min(letterStreak[target] || 0, 2);
          await saveProgress();
          const game = G;
          setTimeout(() => { if (G === game && stillHere('bubbles')) bubbleRound(); }, 1500);
        }
      } else {
        first = false;
        b.classList.add('wobble'); setTimeout(() => b.classList.remove('wobble'), 500);
        sayLetter(target);
      }
    });
    sky.append(b);
  };
  screen(h('section', { class: 'game bubbles' },
    topbar(G.n, G.total),
    h('div', { class: 'bubble-head' }, h('button', { class: 'speaker', 'aria-label': 'להשמיע שוב', onclick: () => sayLetter(target) }, '🔊'), meter),
    sky));
  setTimeout(() => sayLetter(target), 300);
  for (let i = 0; i < 3; i++) setTimeout(spawn, i * 400);
  timer = setInterval(spawn, calm ? 1800 : 1100);
}

// ========== 3. memory ==========
// Face-down cards: a letter and a picture that starts with it make a pair.
function memoryPairs() {
  const seen = new Set(), out = [];
  for (const w of shuffle(usableWords().slice())) {
    const ch = firstLetter(w.text);
    if (!letterOf(ch) || seen.has(ch)) continue;
    seen.add(ch); out.push(w);
  }
  return out;
}
function memoryGame() {
  G = { type: 'memory', n: 1, total: 1, last: null, combo: 0 };
  const pairs = memoryPairs().slice(0, S.options >= 4 ? 4 : 3);
  const cards = shuffle(pairs.flatMap(w => [{ w, kind: 'letter' }, { w, kind: 'pic' }]));
  let open = [], matched = 0, busy = false, misses = 0;
  const els = cards.map(c => {
    const front = c.kind === 'letter' ? h('span', { class: 'mletter' }, firstLetter(c.w.text)) : pic(c.w, 'mpic');
    const el = h('button', { class: 'mcard', 'aria-label': 'קלף' }, h('span', { class: 'mback' }, '✿'), h('span', { class: 'mfront' }, front));
    el.addEventListener('click', () => flip(c, el));
    return el;
  });
  const flip = (c, el) => {
    if (busy || el.classList.contains('up')) return;
    el.classList.add('up');
    if (c.kind === 'letter') sayLetter(firstLetter(c.w.text)); else playWord(c.w);
    open.push({ c, el });
    if (open.length < 2) return;
    const [a, b] = open; open = [];
    if (a.c.w === b.c.w) {
      a.el.classList.add('done'); b.el.classList.add('done');
      matched++; setTimeout(() => chime(misses === 0), 300); goodAnswer(true);
      if (matched === pairs.length) setTimeout(() => { if (stillHere('memory')) endScreen(); }, 1500);
    } else {
      busy = true; misses++; G.combo = 0;
      setTimeout(() => { a.el.classList.remove('up'); b.el.classList.remove('up'); busy = false; }, 1300);
    }
  };
  screen(h('section', { class: 'game memory' },
    topbar(1, 1),
    h('div', { class: 'mgrid n' + cards.length }, els)));
}

// ========== 4. sticker album ==========
// Every finished round gives a sticker. She sticks it anywhere on her own page; it stays where she put it.
const STICKERS = ['🦋', '🌈', '🐢', '🍓', '⭐', '🐠', '🌻', '🚀', '🎈', '🐞', '🍉', '🦁', '🐙', '🌙', '🧁', '🚂', '🐳', '🌵', '🍭', '🐝', '🦒', '🍒', '🐧', '🌷', '🦊', '🍦', '🐸', '☀️', '🚲', '🐬'];
const PER_PAGE = 16;
const stickersKey = () => 'stickers:' + child.id;
async function getStickers() { return (await DB.get(stickersKey())) || []; }
async function stickerReward(endSection) {
  if (S.stickers === false) return;
  const list = await getStickers();
  const e = STICKERS[Math.floor(Math.random() * STICKERS.length)];
  list.push({ e, x: null, y: null }); // not placed yet: it waits in her hand on the album page
  await DB.set(stickersKey(), list);
  endSection.insertBefore(h('button', { class: 'new-sticker', 'aria-label': 'מדבקה חדשה', onclick: albumScreen }, e), endSection.querySelector('.end-btn'));
}
async function albumScreen() {
  player.pause();
  const list = await getStickers();
  const waiting = list.findIndex(s => s.x == null);
  const placedCount = list.filter(s => s.x != null).length;
  let page = waiting >= 0 ? Math.floor(placedCount / PER_PAGE) : Math.max(0, Math.ceil(placedCount / PER_PAGE) - 1);
  const draw = () => {
    const sheet = h('div', { class: 'sheet' });
    list.forEach((s, i) => { if (s.x != null && (s.p || 0) === page) sheet.append(stickerEl(s, i, sheet)); });
    const hand = waiting >= 0 && list[waiting].x == null ? h('div', { class: 'hand' }, stickerEl(list[waiting], waiting, sheet, true)) : null;
    const pages = Math.max(page + 1, 1, ...list.filter(s => s.x != null).map(s => (s.p || 0) + 1));
    screen(h('section', { class: 'album' },
      h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'),
        h('div', { class: 'pager' },
          h('button', { class: 'icon', disabled: page <= 0, onclick: () => { page--; draw(); }, 'aria-label': 'עמוד קודם' }, '▶'),
          h('span', {}, `${page + 1}`),
          h('button', { class: 'icon', disabled: page >= pages - 1, onclick: () => { page++; draw(); }, 'aria-label': 'עמוד הבא' }, '◀'))),
      sheet, hand));
  };
  // Drag a sticker onto the page (or move one already there). Position is kept in % so it fits any screen.
  function stickerEl(s, i, sheet, inHand = false) {
    const el = h('span', { class: 'sticker' + (inHand ? ' in-hand' : ''), style: inHand ? '' : `right:${s.x}%;top:${s.y}%` }, s.e);
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag');
      const move = ev => { el.style.position = 'fixed'; el.style.left = ev.clientX - 40 + 'px'; el.style.top = ev.clientY - 40 + 'px'; el.style.right = 'auto'; };
      const up = async ev => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up);
        const r = sheet.getBoundingClientRect();
        const inside = ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom;
        if (inside || !inHand) {
          const cx = Math.min(Math.max(ev.clientX, r.left + 30), r.right - 30), cy = Math.min(Math.max(ev.clientY, r.top + 30), r.bottom - 30);
          s.x = Math.round(((r.right - cx) / r.width) * 100 - 6); s.y = Math.round(((cy - r.top) / r.height) * 100 - 6);
          if (inHand) { s.p = page; chime(true); }
          await DB.set(stickersKey(), list);
        }
        albumScreen();
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
    });
    return el;
  }
  draw();
}

// ---------- register ----------
Object.assign(GAMES, {
  build: { icon: '🧱', label: 'בּוֹנִים מִלָּה', name: 'בונים מילה', ok: () => buildWords().length >= 1, start: buildGame },
  bubbles: { icon: '🫧', label: 'בּוּעוֹת', name: 'בועות', ok: () => true, start: bubblesGame },
  memory: { icon: '🃏', label: 'זִכָּרוֹן', name: 'זיכרון', ok: () => memoryPairs().length >= 2, start: memoryGame },
});
