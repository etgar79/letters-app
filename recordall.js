'use strict';
// "🎙 להקליט את הכל": the parent records every letter (sound + name), word and praise in a row, in their own voice.
// Each recording is cleaned up automatically (silence cut at both ends, level normalized) so karaoke timing works,
// stays on this device, and always wins over the ready voice.

// Library words and words with a ready voice file are recorded under 'w:<audioFile>'; words with no file keep it on the word itself.
const wordRecKey = w => (w.audioFile ? 'w:' + w.audioFile : null);

// What to record. scope 'now' = what the child is learning now (~10 min); 'all' = everything.
function recItems(scope) {
  const items = [];
  const letters = scope === 'now' ? S.letters.map(letterOf).filter(Boolean) : LETTERS;
  const vowels = S.vowels && S.vowels.length ? S.vowels : ['a'];
  for (const l of letters) {
    if (SYL_BASE.includes(l.ch)) for (const v of (scope === 'now' ? vowels : ['a', ...vowels.filter(x => x !== 'a')])) {
      items.push({ key: 'syl:' + l.ch + '|' + v, big: sylText(l.ch, v), say: sylText(l.ch, v), kind: 'צליל', hint: 'רק הצליל, קצר', ref: then => playSyl(l.ch + '|' + v, then) });
    }
    items.push({ key: 'letter:' + l.ch, big: l.ch, say: l.name, kind: 'שם האות', hint: 'שם האות', ref: then => playLetterName(l, then) });
  }
  const mine = scope === 'now' ? words.filter(w => w.status === 'active' || w.status === 'review') : words;
  const seen = new Set();
  for (const w of mine) {
    const k = wordRecKey(w) || 'word:' + w.id;
    if (seen.has(k)) continue; seen.add(k);
    items.push({ key: k, word: w, say: w.text, kind: 'מילה', hint: 'המילה, לאט וברור', ref: then => playWord(w, then) });
  }
  if (scope === 'all' && typeof LIBRARY !== 'undefined') for (const w of LIBRARY) {
    const k = 'w:' + w.audioFile;
    if (seen.has(k)) continue; seen.add(k);
    const lw = w;
    items.push({ key: k, word: lw, say: w.text, kind: 'מילה', hint: 'המילה, לאט וברור', ref: then => playWord(lw, then) });
  }
  for (const p of PHRASES) items.push({ key: p.key, say: p.label.replace(/ \(.*\)/, ''), kind: 'משפט עידוד', hint: 'בשמחה, לא בצעקה', ref: then => p.say(then) });
  return items;
}
const hasRec = it => !!(REC[it.key] || (it.key.startsWith('word:') && it.word && it.word.audio));

// ---------- clean-up: cut silence, normalize, store as small mono WAV ----------
async function cleanRecording(blob) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close && ctx.close();
    const src = buf.getChannelData(0), rate = buf.sampleRate;
    let peak = 0; for (let i = 0; i < src.length; i++) peak = Math.max(peak, Math.abs(src[i]));
    if (peak < 0.01) return blob; // nothing heard; keep as is
    const frame = Math.round(rate * 0.01), thr = peak * 0.08;
    let first = -1, last = -1;
    for (let f = 0; f * frame < src.length; f++) {
      let s = 0; const a = f * frame, b = Math.min(src.length, a + frame);
      for (let i = a; i < b; i++) s += src[i] * src[i];
      if (Math.sqrt(s / (b - a)) > thr) { if (first < 0) first = a; last = b; }
    }
    if (first < 0) return blob;
    const pad = Math.round(rate * 0.06);
    first = Math.max(0, first - pad); last = Math.min(src.length, last + pad * 2);
    // resample to 22050 Hz mono, gain to peak 0.9, short fade in/out so nothing clicks
    const out = 22050, ratio = rate / out, n = Math.floor((last - first) / ratio), gain = 0.9 / peak, fade = Math.round(out * 0.01);
    const pcm = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let v = src[first + Math.floor(i * ratio)] * gain;
      if (i < fade) v *= i / fade; else if (i > n - fade) v *= (n - i) / fade;
      pcm[i] = Math.max(-1, Math.min(1, v)) * 0x7fff;
    }
    const head = new DataView(new ArrayBuffer(44)), str = (o, s) => [...s].forEach((c, i) => head.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); head.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true);
    head.setUint32(24, out, true); head.setUint32(28, out * 2, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true); str(36, 'data'); head.setUint32(40, n * 2, true);
    return new Blob([head.buffer, pcm.buffer], { type: 'audio/wav' });
  } catch (e) { return blob; }
}

async function saveItemRec(it, blob) {
  if (it.key.startsWith('word:')) { it.word.audio = blob; it.word.audioV = uid(); await DB.putWord(it.word); return; }
  REC[it.key] = blob; RECV[it.key] = uid();
  await DB.set('recs', REC);
  typeof uploadRecording === 'function' && uploadRecording(it.key, blob);
}

// ---------- the screen ----------
async function recordAllScreen(scope = null) {
  player.pause();
  if (!scope) return screen(h('section', { class: 'parent recall' },
    h('div', { class: 'card' }, h('h1', {}, '🎙 להקליט את הכל בקול שלך'),
      h('p', {}, 'הילד/ה ישמע/תשמע את הקול שלך במקום הקול המוכן. ההקלטות נשמרות רק במכשיר הזה (ובעתיד גם בגיבוי בחשבון ההורה, כשיופעל).'),
      h('ul', { class: 'rec-tips' }, h('li', {}, 'חדר שקט, בלי טלוויזיה ברקע.'), h('li', {}, 'הטלפון קרוב לפה, בערך כף יד.'), h('li', {}, 'לדבר לאט וברור, בטון רגוע ושמח.'), h('li', {}, 'לצליל של אות אומרים רק את הצליל הקצר: "שָׁ", לא "שִׁין".')),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', onclick: () => recordAllScreen('now') }, `רק מה שלומדים עכשיו (${recItems('now').length}, כ-10 דקות)`),
        h('button', { class: 'btn', onclick: () => recordAllScreen('all') }, `הכל (${recItems('all').length})`),
        h('button', { class: 'btn', onclick: parentScreen }, 'חזרה')))));
  const items = recItems(scope);
  const posKey = 'recpos:' + child.id + ':' + scope;
  let i = (await DB.get(posKey)) || 0;
  if (i >= items.length) i = 0;
  // resume: jump to the first item without a recording from where they stopped
  while (i < items.length && hasRec(items[i])) i++;
  if (i >= items.length) i = 0;
  let mr = null, stream = null;
  const box = h('div', { class: 'rec-item' });
  const bar = h('div', { class: 'rec-bar' }, h('i'));
  const count = h('span', { class: 'rec-count' });
  const stopAll = () => { try { mr && mr.state === 'recording' && mr.stop(); } catch (e) {} stream && stream.getTracks().forEach(t => t.stop()); };
  const draw = async () => {
    await DB.set(posKey, i);
    const it = items[i], done = items.filter(hasRec).length;
    bar.firstChild.style.width = (100 * done / items.length) + '%';
    count.textContent = `${done}/${items.length} הוקלטו · פריט ${i + 1}`;
    const mine = hasRec(it);
    const recBtn = h('button', { class: 'rec-big', 'aria-label': 'הקלטה' }, '🎙️');
    const state = h('p', { class: 'muted rec-state' }, mine ? '✔ הקול שלך שמור. אפשר לשמוע, להקליט שוב, או להמשיך.' : 'לוחצים, אומרים, ולוחצים שוב לעצירה.');
    recBtn.onclick = async () => {
      if (mr && mr.state === 'recording') { mr.stop(); return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch (e) { state.textContent = 'אין גישה למיקרופון. צריך לאשר מיקרופון בדפדפן.'; return; }
      const chunks = []; mr = new MediaRecorder(stream);
      mr.ondataavailable = e => chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop()); recBtn.classList.remove('recording'); recBtn.textContent = '⏳';
        const clean = await cleanRecording(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }));
        await saveItemRec(it, clean);
        draw(); setTimeout(() => (it.key.startsWith('word:') ? playWord(it.word) : play(recSrc(it.key), it.say)), 150);
      };
      mr.start(); recBtn.textContent = '⏹'; recBtn.classList.add('recording'); state.textContent = 'מקליט… עכשיו להגיד, ואז לעצור.';
    };
    box.replaceChildren(
      h('span', { class: 'rec-kind' }, it.kind),
      it.word ? (it.word.photo || it.word.img ? wordImg(it.word, 'rec-pic') : h('div', { class: 'rec-pic emoji' }, it.word.emoji || '❔')) : it.big ? h('div', { class: 'rec-glyph' }, it.big) : null,
      it.big === it.say ? null : h('div', { class: 'rec-say' }, it.say),
      h('p', { class: 'muted' }, it.hint),
      h('div', { class: 'rec-row' },
        h('button', { class: 'btn', onclick: () => it.ref() }, '▶ קול מוכן'),
        recBtn,
        h('button', { class: 'btn', disabled: !mine, onclick: () => (it.key.startsWith('word:') ? playWord(it.word) : play(recSrc(it.key), it.say)) }, '▶ הקול שלי')),
      state);
  };
  const go = d => { stopAll(); i = Math.max(0, Math.min(items.length - 1, i + d)); draw(); };
  screen(h('section', { class: 'parent recall' },
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, scope === 'now' ? '🎙 מה שלומדים עכשיו' : '🎙 הכל'), count), bar, box,
      h('div', { class: 'btns rec-nav' },
        h('button', { class: 'btn', onclick: () => go(-1) }, '→ הקודם'),
        h('button', { class: 'btn primary', onclick: () => go(1) }, 'הבא ←'),
        h('button', { class: 'btn', onclick: () => { stopAll(); parentScreen(); } }, 'סיום (ממשיכים אחר כך)')))));
  draw();
}
