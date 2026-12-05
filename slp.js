'use strict';
// Clinician-style fixes 5–8 (design/PLAN-slp.md §9, written by AI from common practice, not by a clinician):
// 5 real photos first · 6 several photos per word (generalization) · 7 queue order by interest · 8 "גם להגיד 🎤" after a right answer.

// ---------- #7 which queued word comes in next ----------
// ⭐ favorite first, then words with a real photo, then words she picks a lot (report), then everyday words, then the parent's order.
const FUNCTIONAL = new Set(['אמא', 'אבא', 'מים', 'אוכל', 'עוד', 'די', 'כוס', 'בקבוק', 'מיטה', 'אמבטיה', 'שירותים', 'נעליים', 'בגדים', 'גן', 'בית', 'חלב', 'לחם', 'מוצץ', 'שמיכה', 'סבא', 'סבתא']);
async function interestCounts() {
  if (typeof loadLog !== 'function' || typeof summarize !== 'function') return {};
  try { return summarize(await loadLog(), Date.now() - 30 * 864e5, Date.now() + 1).picks || {}; } catch (e) { return {}; }
}
function wordPriority(w, picks) {
  const own = child && stripNiqqud(w.text) === stripNiqqud(child.name); // her own name is never the one that waits
  return (w.fav ? 1000 : 0) + (own ? 800 : 0) + (w.home ? 500 : 0) + (w.photo ? 200 : 0) + (FUNCTIONAL.has(stripNiqqud(w.text).trim()) ? 100 : 0) + Math.min(40, picks[w.text] || 0) * 2;
}
async function nextQueued() {
  const q = byStatus('queue'); if (!q.length) return null;
  const picks = await interestCounts();
  return q.slice().sort((a, b) => wordPriority(b, picks) - wordPriority(a, picks) || a.order - b.order)[0];
}
// A word marked ⭐ comes in now: the active word with the lowest priority waits in the queue.
async function toggleFav(w) {
  w.fav = !w.fav; await DB.putWord(w);
  if (w.fav && w.status === 'queue') {
    const act = byStatus('active');
    if (act.length >= S.activeMax) {
      const picks = await interestCounts();
      const out = act.filter(x => !x.fav).sort((a, b) => wordPriority(a, picks) - wordPriority(b, picks))[0];
      if (out) { out.status = 'queue'; await DB.putWord(out); }
    }
    if (byStatus('active').length < S.activeMax) { w.status = 'active'; w.streak = 0; await DB.putWord(w); }
  }
  parentScreen();
}
function favBtn(w) {
  return h('button', { class: 'icon fav' + (w.fav ? ' on' : ''), 'aria-label': w.fav ? 'מילה אהובה (ללחוץ כדי לבטל)' : 'סימון כמילה אהובה', title: 'מילה אהובה נכנסת ראשונה', onclick: () => toggleFav(w) }, w.fav ? '⭐' : '☆');
}

// ---------- #6 more photos of the same thing ----------
function morePhotos(draft) {
  const box = h('div', { class: 'field' });
  const draw = () => {
    draft.more = draft.more || [];
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      draft.more = [...draft.more, { photo: await shrinkImage(f), v: uid() }]; draw();
    } });
    box.replaceChildren('עוד תמונות של אותו דבר (לא חובה)',
      h('p', { class: 'muted' }, '2–3 תמונות שונות (כוס אחרת, כלב אחר) עוזרות להבין שהמילה היא כל כוס ולא רק אחת מסוימת. במשחק הן מתחלפות.'),
      h('div', { class: 'more-pics' },
        draft.more.map((m, i) => h('div', { class: 'more-pic' }, h('img', { src: URL.createObjectURL(m.photo), alt: '' }),
          h('button', { class: 'icon', 'aria-label': 'הסרת התמונה', onclick: () => { draft.more = draft.more.filter((_, j) => j !== i); draw(); } }, '✕'))),
        draft.more.length < 2 ? h('label', { class: 'btn small' }, '+ עוד תמונה', input) : null));
  };
  draw();
  return box;
}

// ---------- #5 the first words come from home ----------
// Mom, dad and 3–5 of her own things, photographed by the parent. They go in first, before the ready words.
function homeWordsWizard(after) {
  const slots = [{ text: 'אִמָּא', fixed: true }, { text: 'אַבָּא', fixed: true }, { text: '' }, { text: '' }, { text: '' }, { text: '' }, { text: '' }]
    .map(s => ({ ...s, photo: null, photoV: null, audio: null, audioV: null }));
  const have = t => words.find(w => stripNiqqud(w.text) === stripNiqqud(t));
  const rows = slots.map((s, i) => {
    const ex = s.fixed && have(s.text);
    if (ex && ex.photo) { s.photo = ex.photo; s.photoV = ex.photoV; s.kept = true; }
    const pic = h('div', { class: 'home-pic' });
    const drawPic = () => pic.replaceChildren(s.photo ? h('img', { src: URL.createObjectURL(s.photo), alt: '' }) : h('span', {}, '📷'));
    drawPic();
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return; s.photo = await shrinkImage(f); s.photoV = uid(); s.kept = false; drawPic();
    } });
    const text = s.fixed ? h('span', { class: 'home-text' }, s.text)
      : h('input', { class: 'text-in', dir: 'rtl', lang: 'he', placeholder: i === 2 ? 'למשל: הַבֻּבָּה שֶׁלִּי' : 'עוד דבר שהיא אוהבת', oninput: e => { s.text = fixFinals(e.target.value.trim()); } });
    return h('div', { class: 'home-row' }, h('label', { class: 'home-pick', 'aria-label': 'צילום' }, pic, input), text, recorder(s, () => s.text));
  });
  const close = () => ov.remove();
  const save = async () => {
    const ready = slots.filter(s => s.photo && s.text && !s.kept);
    let order = Math.min(0, ...words.map(w => w.order)) - ready.length - 1;
    for (const s of ready) {
      let w = have(s.text);
      if (w) Object.assign(w, { photo: s.photo, photoV: s.photoV, home: true, order: order++, ...(s.audio ? { audio: s.audio, audioV: s.audioV } : {}) });
      else { w = { id: uid(), childId: child.id, text: s.text, emoji: '', photo: s.photo, photoV: s.photoV, audio: s.audio, audioV: s.audioV, audioFile: null, status: 'queue', streak: 0, order: order++, home: true }; words.push(w); }
      if (w.status !== 'review') w.status = 'active';
      await DB.putWord(w);
    }
    words.sort((a, b) => a.order - b.order);
    // The child's own name stays first; then the photos from home; ready words wait in the queue.
    const nameWord = words.find(w => stripNiqqud(w.text) === stripNiqqud(child.name));
    if (nameWord) { nameWord.order = order - ready.length - 2; await DB.putWord(nameWord); words.sort((a, b) => a.order - b.order); }
    await rebalance();
    close(); after && after();
  };
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal home-words' },
    h('h2', {}, `המילים הראשונות של ${child.name}`),
    h('p', { class: 'muted' }, 'ילדים לומדים קודם מילים של דברים אמיתיים מהבית. מצלמים את אמא, את אבא ו-3–5 דברים שלה (בובה, כוס, נעליים). אפשר גם להקליט כל מילה בקול שלכם. מה שצולם נכנס ראשון, לפני המילים המוכנות.'),
    rows,
    h('div', { class: 'btns end' }, h('button', { class: 'btn primary', onclick: save }, 'שמירה'), h('button', { class: 'btn', onclick: () => { close(); after && after(); } }, 'אחר כך'))));
  document.body.append(ov);
}

// ---------- #8 "גם להגיד 🎤": an optional moment to say the word after a right answer, no score ----------
const SAYTOO_MAX = 60;
let sayRec = null;
function sayToo(word, go) {
  if (!navigator.mediaDevices || !window.MediaRecorder) return setTimeout(go, 450);
  G.holdSay = true;
  let finished = false;
  const done = () => { if (finished) return; finished = true; G.holdSay = false; el.remove(); go(); };
  const mic = h('button', { class: 'saytoo-mic', 'aria-label': 'להגיד גם' }, '🎤');
  const el = h('div', { class: 'saytoo' }, h('div', { class: 'saytoo-word' }, show(word.text)), mic, h('div', { class: 'saytoo-hint' }, show('גַּם לְהַגִּיד?')));
  const idle = setTimeout(done, 5000);           // no tap: the game simply goes on
  mic.onclick = async () => {
    clearTimeout(idle); mic.disabled = true; mic.classList.add('rec');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = []; sayRec = new MediaRecorder(stream);
      sayRec.ondataavailable = e => chunks.push(e.data);
      sayRec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const list = (await DB.get('saytoo:' + child.id)) || [];
        list.push({ at: Date.now(), text: word.text, audio: new Blob(chunks, { type: sayRec.mimeType || 'audio/webm' }) });
        await DB.set('saytoo:' + child.id, list.slice(-SAYTOO_MAX));
        typeof track === 'function' && track({ k: 'say', it: word.text });
        chime(false); setTimeout(done, 500);
      };
      sayRec.start(); setTimeout(() => sayRec && sayRec.state === 'recording' && sayRec.stop(), 3000);
    } catch (e) { done(); }
  };
  document.body.append(el);
  setTimeout(done, 15000);                         // never stuck
}
function sayTooCard() {
  const box = h('div', { class: 'card', id: 'saytoo-card' });
  const draw = async () => {
    const list = ((await DB.get('saytoo:' + child.id)) || []).slice().reverse();
    if (!list.length && !S.sayToo) { box.hidden = true; return; }
    box.hidden = false;
    box.replaceChildren(h('h2', {}, `🎤 מה ${child.name} אמר/ה`),
      h('p', { class: 'muted' }, 'הקלטות קצרות מ"גם להגיד" אחרי תשובה נכונה. אין ציון ואין בדיקה. ההקלטות נשמרות רק במכשיר הזה (לא בגיבוי ולא בענן), עד 60 אחרונות.'),
      list.length ? list.slice(0, 20).map(r => h('div', { class: 'wrow' },
        h('span', { class: 'wtext' }, r.text), h('small', { class: 'muted' }, new Date(r.at).toLocaleDateString('he-IL')),
        h('button', { class: 'icon', 'aria-label': 'להשמיע', onclick: () => play(URL.createObjectURL(r.audio), r.text) }, '▶'))) : h('p', { class: 'muted' }, 'עוד אין הקלטות.'),
      list.length ? h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: async () => { if (confirm('למחוק את כל ההקלטות האלה מהמכשיר?')) { await DB.set('saytoo:' + child.id, []); draw(); } } }, 'מחיקת ההקלטות')) : null);
  };
  draw();
  return box;
}
function sayTooSetting(set) {
  return seg('אחרי תשובה נכונה: "גם להגיד 🎤"', [false, true], !!S.sayToo, async v => {
    if (v) {
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); }
      catch (e) { alert('צריך לאשר מיקרופון כדי להפעיל.'); return; }
    }
    set('sayToo', v);
  }, v => (v ? 'פועל' : 'כבוי'));
}
