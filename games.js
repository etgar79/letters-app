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
const pic = (w, cls) => wordImg(w, cls);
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
  const calm = motion() === 'off', slow = motion() === 'calm';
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
    const where = calm ? `top:${22 + Math.random() * 58}%;bottom:auto;` : `animation-duration:${(slow ? 16 : 10) + Math.random() * 4}s;`;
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
// Easier memory: 3 rounds that grow (2 → 3 → 4 pairs). Every round first shows all cards face up for a moment.
// The picture card has its word under it, with the first letter in color, so the link to the letter card is visible.
function firstColored(text) {
  const [head, rest] = splitFirst(text);
  return h('span', { class: 'mword', dir: 'rtl' }, h('b', { class: 'first' }, show(head)), show(rest));
}
function memoryGame() {
  G = { type: 'memory', n: 0, total: 3, last: null, combo: 0 };
  memoryRound();
}
function memoryRound() {
  if (G.n >= G.total) return endScreen();
  G.n++;
  // Same with same: a round of picture pairs (each picture with its written word), then a round of letter pairs.
  const words = shuffle(usableWords().slice());
  const picRound = G.n % 2 === 1 && words.length >= 2;
  const want = Math.min(G.n + 1, 4);
  let items;
  if (picRound) items = words.slice(0, Math.min(words.length, want)).map(w => ({ kind: 'pic', w, key: w.id }));
  else {
    const ls = shuffle((S.letters.length >= 2 ? S.letters : DEFAULTS.letters).slice());
    items = ls.slice(0, want).map(ch => ({ kind: 'letter', ch, key: ch }));
  }
  const pairs = items;
  const cards = shuffle(items.flatMap(it => [it, it]));
  const say = it => it.kind === 'letter' ? sayLetter(it.ch) : playWord(it.w);
  let open = [], matched = 0, busy = true;
  const els = cards.map(c => {
    const front = c.kind === 'letter' ? h('span', { class: 'mletter' }, c.ch)
      : h('span', { class: 'mpicwrap' }, pic(c.w, 'mpic'), firstColored(c.w.text));
    const el = h('button', { class: 'mcard up', 'aria-label': 'קלף' }, h('span', { class: 'mback' }, '✿'), h('span', { class: 'mfront' }, front));
    el.addEventListener('click', () => flip(c, el));
    return el;
  });
  const flip = (c, el) => {
    if (busy || el.classList.contains('up')) return;
    el.classList.add('up');
    open.push({ c, el });
    if (open.length < 2) { say(c); return; }
    const [x, y] = open; open = [];
    busy = true;
    if (x.c.key === y.c.key) {
      x.el.classList.add('done'); y.el.classList.add('done');
      matched++; chime(true); goodAnswer(true); cheer();
      const after = () => speakBravo(() => {
        busy = false;
        if (matched === pairs.length) { const game = G; setTimeout(() => { if (G === game && stillHere('memory')) memoryRound(); }, 700); }
      });
      if (x.c.kind === 'pic') playWord(x.c.w, after); else { sayLetter(x.c.ch); setTimeout(after, 900); }
    } else {
      G.combo = 0;
      say(c);
      setTimeout(() => { x.el.classList.remove('up'); y.el.classList.remove('up'); busy = false; }, 1800);
    }
  };
  screen(h('section', { class: 'game memory' },
    topbar(G.n, G.total),
    h('div', { class: 'mgrid n' + cards.length }, els)));
  // Look first: all cards open for a few seconds, then they turn over.
  setTimeout(() => { if (!stillHere('memory')) return; els.forEach(e => e.classList.remove('up')); busy = false; }, 1500 + pairs.length * 900);
}

// ========== 5. feed the hedgehog ==========
// A hungry hedgehog asks for a letter; she taps the right letter-cookie and it is eaten.
function feedGame() {
  G = { type: 'feed', n: 0, total: S.trials, last: null, combo: 0 };
  feedRound();
}
function feedRound() {
  if (G.n >= G.total) return endScreen();
  G.n++;
  const pool = S.letters.filter(c => SYL_BASE.includes(c));
  const use = pool.length >= 2 ? pool : DEFAULTS.letters;
  const target = pickWeighted(use, ch => letterStreak[ch] || 0);
  G.last = target;
  const opts = [target];
  for (const c of shuffle(use.filter(x => x !== target)).concat(shuffle(SYL_BASE.split('')))) {
    if (opts.length >= Math.min(S.options, 4)) break;
    if (!opts.includes(c) && opts.every(o => !looksAlike(o, c))) opts.push(c);
  }
  let first = true, locked = false, done = false;
  const hint0 = startHint(letterStreak[target] || 0);
  const face = h('span', { class: 'friend-face' }, '🦔');
  const friend = h('button', { class: 'friend', 'aria-label': 'להשמיע שוב', onclick: () => sayLetter(target) }, face, h('span', { class: 'friend-ask' }, '🔊'));
  const cookies = shuffle(opts).map(ch => {
    const b = h('button', { class: 'cookie' + (ch === target && hint0 ? ' hint-1' : ''), dir: 'rtl' }, ch);
    b.addEventListener('click', async () => {
      if (done || locked) return;
      if (ch === target) {
        done = true;
        const fr = friend.getBoundingClientRect(), br = b.getBoundingClientRect();
        b.style.transform = `translate(${fr.left + fr.width / 2 - (br.left + br.width / 2)}px, ${fr.top + fr.height / 2 - (br.top + br.height / 2)}px) scale(.2)`;
        b.classList.add('eaten');
        setTimeout(() => face.classList.add('munch'), 350);
        chime(first); goodAnswer(first); cheer();
        letterStreak[target] = first ? (letterStreak[target] || 0) + 1 : Math.min(letterStreak[target] || 0, 2);
        typeof track === 'function' && track({ k: 'ans', g: 'feed', it: target, ok: first, h: !!hint0 });
        await saveProgress();
        const game = G; let went = false;
        const go = () => { if (went) return; went = true; if (G === game && stillHere('feed')) feedRound(); };
        sayLetter(target); setTimeout(() => speakBravo(() => setTimeout(go, 400)), 900);
        setTimeout(go, 7000);
      } else {
        first = false; G.combo = 0; locked = true;
        b.classList.add('wobble'); setTimeout(() => b.classList.remove('wobble'), 500);
        cookies.forEach(x => x.classList.toggle('hint-2', x.textContent === target));
        const L = letterOf(ch);
        play(recSrc('letter:' + ch) || vpath(L.audio), L.name, () => speakTryAgain(() => { locked = false; fadeAway(b); sayLetter(target); }));
        setTimeout(() => { locked = false; fadeAway(b); }, 8000);
      }
    });
    return b;
  });
  screen(h('section', { class: 'game feed' }, topbar(G.n, G.total), h('div', { class: 'prompt' }, friend), h('div', { class: 'choices' }, cookies)));
  setTimeout(() => sayLetter(target), 350);
}

// ========== 6. sort into baskets ==========
// Two baskets, one letter each. A picture comes up; she taps the basket of the letter the word starts with.
function sortGroups() {
  const by = {};
  for (const w of usableWords()) { const ch = firstLetter(w.text); if (SYL_BASE.includes(ch)) (by[ch] = by[ch] || []).push(w); }
  return Object.entries(by).sort((x, y) => y[1].length - x[1].length);
}
function sortGame() {
  const groups = sortGroups();
  const two = shuffle(groups.slice(0, 4)).slice(0, 2);
  const items = shuffle(two.flatMap(([, ws]) => ws)).slice(0, 6);
  G = { type: 'sort', n: 0, total: items.length, last: null, combo: 0 };
  let first = true, locked = false;
  const baskets = two.map(([ch]) => {
    const inside = h('span', { class: 'basket-in' });
    const el = h('button', { class: 'basket', dir: 'rtl' }, h('span', { class: 'basket-letter' }, ch), h('span', { class: 'basket-icon' }, '🧺'), inside);
    el.addEventListener('click', () => drop(ch, el, inside));
    return el;
  });
  const stage = h('div', { class: 'sort-stage' });
  const dotsWrap = h('div', { class: 'dots', 'aria-hidden': 'true' });
  const drawDots = () => dotsWrap.replaceChildren(...items.map((_, i) => h('span', { class: i < G.n ? 'dot done' : i === G.n ? 'dot now' : 'dot' })));
  let cur = null;
  const next = () => {
    if (G.n >= items.length) return endScreen();
    cur = items[G.n]; first = true; drawDots();
    baskets.forEach(b => { b.disabled = false; b.classList.remove('gone', 'hint-2'); });
    const want = firstLetter(cur.text);
    baskets.forEach(b => b.classList.toggle('hint-1', startHint(cur.sortStreak || 0) > 0 && b.querySelector('.basket-letter').textContent === want));
    stage.replaceChildren(h('div', { class: 'sort-card' }, pic(cur, 'picture small'),
      h('button', { class: 'speaker', 'aria-label': 'להשמיע שוב', onclick: () => playWord(cur) }, '🔊')));
    setTimeout(() => playWord(cur), 300);
  };
  const drop = async (ch, el, inside) => {
    if (locked || !cur) return;
    const want = firstLetter(cur.text);
    if (ch === want) {
      locked = true;
      inside.append(cur.photo || cur.img ? wordImg(cur, 'mini') : h('span', { class: 'mini emoji' }, cur.emoji || '❔'));
      stage.replaceChildren();
      chime(first); goodAnswer(first);
      cur.sortStreak = first ? (cur.sortStreak || 0) + 1 : Math.min(cur.sortStreak || 0, 2);
      typeof track === 'function' && track({ k: 'ans', g: 'sort', it: cur.text, ok: first });
      await DB.putWord(cur);
      sayLetter(ch);
      G.n++;
      const game = G;
      setTimeout(() => { locked = false; if (G === game && stillHere('sort')) next(); }, 1600);
    } else {
      first = false; G.combo = 0; locked = true;
      el.classList.add('wobble'); setTimeout(() => el.classList.remove('wobble'), 500);
      baskets.forEach(b => b.classList.toggle('hint-2', b.querySelector('.basket-letter').textContent === want));
      sayLetter(ch); setTimeout(() => speakTryAgain(() => { locked = false; fadeAway(el); playWord(cur); }), 1100);
      setTimeout(() => { locked = false; fadeAway(el); }, 8000);
    }
  };
  screen(h('section', { class: 'game sort' },
    h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'), dotsWrap),
    stage, h('div', { class: 'baskets' }, baskets)));
  next();
}

// ========== 7. trace with a finger ==========
// A big pale letter; she paints over it with her finger. When most of it is covered, it lights up.
function traceGame() {
  G = { type: 'trace', n: 0, total: Math.min(S.trials, 4), last: null, combo: 0 };
  traceRound();
}
function traceRound() {
  if (G.n >= G.total) return endScreen();
  G.n++;
  const pool = S.letters.length ? S.letters : DEFAULTS.letters;
  const target = pickWeighted(pool, ch => letterStreak['trace:' + ch] || 0);
  G.last = target;
  const size = Math.round(Math.min(innerWidth * 0.8, innerHeight * 0.62, 520));
  const dpr = window.devicePixelRatio || 1;
  const cv = h('canvas', { class: 'trace-canvas', width: size * dpr, height: size * dpr, style: `width:${size}px;height:${size}px` });
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
  const font = `700 ${Math.round(size * 0.78)}px "Segoe UI", Arial, sans-serif`;
  const drawGuide = color => { ctx.save(); ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(target, size / 2, size * 0.54); ctx.restore(); };
  // Points inside the letter (from an off-screen copy) are what she needs to cover.
  const off = document.createElement('canvas'); off.width = size; off.height = size;
  const octx = off.getContext('2d'); octx.font = font; octx.textAlign = 'center'; octx.textBaseline = 'middle'; octx.fillText(target, size / 2, size * 0.54);
  const data = octx.getImageData(0, 0, size, size).data, pts = [], step = Math.max(6, Math.round(size / 60));
  for (let y = 0; y < size; y += step) for (let x = 0; x < size; x += step) if (data[(y * size + x) * 4 + 3] > 128) pts.push({ x, y, hit: false });
  const brush = size * 0.085;
  let painting = false, last = null, done = false;
  const reset = () => { ctx.clearRect(0, 0, size, size); drawGuide('#e9dfcf'); pts.forEach(p => { p.hit = false; }); };
  const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (size / r.width), y: (e.clientY - r.top) * (size / r.height) }; };
  const paint = p => {
    ctx.strokeStyle = '#4f9d93'; ctx.lineWidth = brush; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo((last || p).x, (last || p).y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p;
    for (const q of pts) if (!q.hit && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < (brush * 0.75) ** 2) q.hit = true;
  };
  const check = async () => {
    if (done || !pts.length) return;
    if (pts.filter(q => q.hit).length / pts.length < 0.72) return;
    done = true;
    ctx.clearRect(0, 0, size, size); drawGuide('#7cc49a');
    chime(true); goodAnswer(true); cheer();
    const k = 'trace:' + target; letterStreak[k] = (letterStreak[k] || 0) + 1; await saveProgress();
    const game = G;
    sayLetter(target); setTimeout(() => speakBravo(() => setTimeout(() => { if (G === game && stillHere('trace')) traceRound(); }, 500)), 900);
  };
  cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); painting = true; last = null; paint(at(e)); });
  cv.addEventListener('pointermove', e => { if (painting) paint(at(e)); });
  ['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, () => { painting = false; last = null; check(); }));
  reset();
  screen(h('section', { class: 'game trace' }, topbar(G.n, G.total),
    h('div', { class: 'trace-wrap' }, cv),
    h('div', { class: 'btns center' },
      h('button', { class: 'speaker', 'aria-label': 'להשמיע', onclick: () => sayLetter(target) }, '🔊'),
      h('button', { class: 'speaker', 'aria-label': 'מחדש', onclick: () => { done = false; reset(); } }, '↺'))));
  setTimeout(() => sayLetter(target), 350);
}

// ========== 8. free play: the letter board ==========
// No questions. Every letter she touches jumps and says its name, then a word that starts with it.
function boardGame() {
  G = { type: 'board' };
  const pics = h('div', { class: 'board-pic' });
  const keys = SYL_BASE.split('').map(ch => {
    const b = h('button', { class: 'bkey', dir: 'rtl' }, ch);
    let lp = null, longDone = false;
    b.addEventListener('pointerdown', () => { longDone = false; lp = setTimeout(() => { longDone = true; if (typeof letterPage === 'function') letterPage(ch); }, 700); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => clearTimeout(lp)));
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', () => {
      if (longDone) return;
      b.classList.remove('jump'); void b.offsetWidth; b.classList.add('jump');
      const w = shuffle(usableWords().filter(x => firstLetter(x.text) === ch))[0];
      const L = letterOf(ch);
      pics.replaceChildren(w ? h('div', { class: 'board-card' }, pic(w, 'board-img'), firstColored(w.text)) : h('div', { class: 'board-card' }, h('span', { class: 'board-big' }, ch)));
      play(recSrc('letter:' + ch) || vpath(L.audio), L.name, () => { if (w) setTimeout(() => playWord(w), 200); });
    });
    return b;
  });
  screen(h('section', { class: 'game board' },
    h('div', { class: 'topbar' }, h('button', { class: 'home-btn', 'aria-label': 'בית', onclick: homeScreen }, '🏠'), h('span')),
    pics, h('div', { class: 'board-keys', dir: 'rtl' }, keys)));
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
  endSection.insertBefore(h('button', { class: 'new-sticker', 'aria-label': 'מדבקה חדשה', onclick: albumScreen }, e), endSection.querySelector('.end-btns'));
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
  memory: { icon: '🃏', label: 'זִכָּרוֹן', name: 'זיכרון', ok: () => true, start: memoryGame },
  feed: { icon: '🦔', label: 'הַקִּפּוֹד הָרָעֵב', name: 'להאכיל את הקיפוד', ok: () => true, start: feedGame },
  sort: { icon: '🧺', label: 'מִיּוּן לְסַלִּים', name: 'מיון לסלים', ok: () => sortGroups().length >= 2, start: sortGame },
  trace: { icon: '✏️', label: 'כְּתִיבָה', name: 'כתיבה באצבע', ok: () => true, start: traceGame },
  board: { icon: '🎹', label: 'לוּחַ אוֹתִיּוֹת', name: 'לוח אותיות חופשי', ok: () => true, start: boardGame },
});
