'use strict';
// Parent report + home-practice tips (general principles; no real clinician is involved in this content). Activity is logged only on this device (kv 'log:<childId>').
// Rules for "what to practice next" follow common practice for autistic children (errorless learning, distributed practice,
// generalization, interest-based words). The thresholds are working values, not clinical rules.

const LOG_MAX = 4000;
let logBuf = null, logTimer = null;
async function loadLog() { if (!logBuf || logBuf.child !== child.id) logBuf = { child: child.id, ev: (await DB.get('log:' + child.id)) || [] }; return logBuf.ev; }
function track(e) {
  if (!child) return;
  const id = child.id;
  loadLog().then(ev => {
    if (logBuf.child !== id) return;
    ev.push({ at: Date.now(), ...e });
    if (ev.length > LOG_MAX) ev.splice(0, ev.length - LOG_MAX);
    clearTimeout(logTimer);
    logTimer = setTimeout(() => DB.set('log:' + id, ev), 800);
  });
}
// The letter an answer is about: a letter, the first letter of a word, or the letter of a syllable.
function letterOfItem(it) {
  if (!it) return null;
  if (it.startsWith('syl:')) return it.slice(4, 5);
  const p = stripNiqqud(it);
  return p.length === 1 ? p : firstLetter(it);
}

// ---------- numbers ----------
const DAY = 86400000;
function summarize(ev, from, to) {
  const inR = ev.filter(e => e.at >= from && e.at < to);
  const ans = inR.filter(e => e.k === 'ans');
  const games = {}, picks = {};
  inR.filter(e => e.k === 'start').forEach(e => { games[e.g] = (games[e.g] || 0) + 1; });
  inR.filter(e => e.k === 'pick' || (e.k === 'ans' && e.g === 'word')).forEach(e => { if (e.it) picks[stripNiqqud(e.it)] = (picks[stripNiqqud(e.it)] || 0) + 1; });
  // time: from each start to the last event before a 10-minute gap
  let ms = 0, s = null, last = null;
  for (const e of inR) { if (s === null || e.at - last > 10 * 60000) { if (s !== null) ms += last - s; s = e.at; } last = e.at; }
  if (s !== null) ms += last - s;
  const days = new Set(inR.map(e => new Date(e.at).toDateString())).size;
  return { ans, games, picks, minutes: Math.round(ms / 60000), days, first: ans.length ? Math.round((100 * ans.filter(a => a.ok).length) / ans.length) : null };
}
function letterStats(ev) {
  const by = {};
  ev.filter(e => e.k === 'ans').forEach(e => { const L = letterOfItem(e.it); if (!L) return; (by[L] = by[L] || []).push(e); });
  return Object.entries(by).map(([L, list]) => {
    const last = list.slice(-10);
    const pct = Math.round((100 * last.filter(a => a.ok).length) / last.length);
    const noHint = last.filter(a => a.ok && !a.h).length;
    const days = new Set(list.filter(a => a.ok && !a.h).map(a => new Date(a.at).toDateString())).size;
    return { L, n: list.length, pct, known: last.length >= 6 && (100 * noHint) / last.length >= 80 && days >= 2, hard: last.length >= 4 && pct < 50 };
  });
}
// 3 wrong in a row anywhere in the last week = a sign of frustration
function frustration(ev) {
  let run = 0, times = 0;
  ev.filter(e => e.k === 'ans' && e.at > Date.now() - 7 * DAY).forEach(a => { run = a.ok ? 0 : run + 1; if (run === 3) times++; });
  return times;
}
function recommend(ev) {
  const st = letterStats(ev), out = [];
  const hard = st.filter(s => s.hard), known = st.filter(s => s.known);
  const active = S.letters.filter(c => SYL_BASE.includes(c));
  const activeSt = active.map(c => st.find(s => s.L === c)).filter(Boolean);
  if (hard.length) out.push(`להמשיך לתרגל את ${hard.map(s => s.L).join(', ')}: פחות מחצי הצלחות בניסיון ראשון. כדאי להוסיף לה/לו מילה עם תמונה ולהשאיר את הרמז על "מלא" או "עדין".`);
  if (hard.length > 2) out.push('לא להוסיף כרגע אותיות חדשות. קודם לייצב את מה שיש.');
  else if (activeSt.length && activeSt.every(s => s.pct >= 70)) {
    const fav = Object.entries(summarize(ev, Date.now() - 14 * DAY, Date.now() + 1).picks).sort((a, b) => b[1] - a[1]).map(([w]) => firstLetter(w));
    const cand = [...fav, ...SYL_BASE.split('')].find(c => !S.letters.includes(c) && !active.some(a => looksAlike(a, c)));
    if (cand) out.push(`מוכנים לאות חדשה אחת: ${cand}${fav.includes(cand) ? ' (מופיעה במילים שהיא/הוא בוחר/ת הכי הרבה)' : ''}. מוסיפים במסך ההורה, ב"אותיות פעילות".`);
  }
  if (known.length) out.push(`כבר יודעים את ${known.map(s => s.L).join(', ')}. כדאי לחפש את האותיות האלה גם מחוץ לאפליקציה: בספר, על אריזה, בשלט ברחוב.`);
  if (frustration(ev) >= 2) out.push('היו השבוע כמה רצפים של 3 טעויות. כדאי לקצר את המפגשים (5–8 דקות), להתחיל במשהו קל ולסיים בהצלחה.');
  if (!out.length) out.push('אין עדיין מספיק נתונים. אחרי כמה סבבים תופיע כאן המלצה.');
  return out;
}

// ---------- screens ----------
function bar(pct) { return h('span', { class: 'rbar' }, h('span', { style: `width:${pct || 0}%` })); }
async function reportScreen() {
  const ev = await loadLog();
  const now = Date.now(), week = summarize(ev, now - 7 * DAY, now + 1), prev = summarize(ev, now - 14 * DAY, now - 7 * DAY);
  const st = letterStats(ev).sort((a, b) => a.pct - b.pct);
  const topGames = Object.entries(week.games).sort((a, b) => b[1] - a[1]);
  const topWords = Object.entries(summarize(ev, now - 30 * DAY, now + 1).picks).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const trend = week.first !== null && prev.first !== null ? week.first - prev.first : null;
  screen(h('section', { class: 'parent report' },
    h('div', { class: 'parent-top' }, h('h1', {}, `דוח של ${child.name}`), h('button', { class: 'btn', onclick: parentScreen }, 'חזרה')),
    h('div', { class: 'card' }, h('h2', {}, 'מה עשינו השבוע'),
      h('div', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('b', {}, String(week.minutes)), h('span', {}, 'דקות')),
        h('div', { class: 'kpi' }, h('b', {}, String(week.days)), h('span', {}, 'ימים')),
        h('div', { class: 'kpi' }, h('b', {}, String(week.ans.length)), h('span', {}, 'תשובות')),
        h('div', { class: 'kpi' }, h('b', {}, week.first === null ? '—' : week.first + '%'), h('span', {}, 'נכון בניסיון ראשון'))),
      trend !== null ? h('p', { class: 'muted' }, trend >= 0 ? `↗ ${trend}% יותר מהשבוע הקודם` : `↘ ${-trend}% פחות מהשבוע הקודם. זה בסדר, יש שבועות כאלה.`) : null,
      topGames.length ? h('p', {}, 'משחקים: ', topGames.map(([g, n]) => `${GAMES[g] ? GAMES[g].name : g} (${n})`).join(' · ')) : h('p', { class: 'muted' }, 'עוד לא שיחקו השבוע.')),
    h('div', { class: 'card' }, h('h2', {}, '⭐ מה כדאי לתרגל הלאה'), h('ul', { class: 'recs' }, recommend(ev).map(r => h('li', {}, r))),
      h('p', { class: 'muted' }, 'ההמלצה היא כלי עזר. אתם מכירים את הילד/ה הכי טוב.')),
    h('div', { class: 'card' }, h('h2', {}, 'אותיות'),
      st.length ? h('div', { class: 'lstats' }, st.map(s => h('div', { class: 'lstat' + (s.hard ? ' hard' : s.known ? ' known' : '') },
        h('b', {}, s.L), bar(s.pct), h('span', {}, `${s.pct}%`), h('small', {}, s.known ? 'יודע/ת' : s.hard ? 'מתקשה' : `${s.n} ניסיונות`)))) : h('p', { class: 'muted' }, 'עוד אין נתונים.'),
      h('p', { class: 'muted' }, 'האחוז מחושב לפי 10 הניסיונות האחרונים בכל אות. "יודע/ת" אומר 80% ומעלה בלי רמז, בשני ימים שונים לפחות.')),
    h('div', { class: 'card' }, h('h2', {}, 'מה מעניין אותה/אותו'),
      topWords.length ? h('div', { class: 'chips' }, topWords.map(([w, n]) => h('span', { class: 'chip on' }, `${w} · ${n}`))) : h('p', { class: 'muted' }, 'כשהיא/הוא ישחק/תשחק בלוח המילים ובמשחק המילים, יופיעו כאן המילים שנבחרות הכי הרבה.'),
      h('p', { class: 'muted' }, 'מילים שהילד/ה אוהב/ת הן הכי טובות ללמידה. אפשר להוסיף עוד מילים כאלה ב"+ מילה".')),
    h('button', { class: 'snap', onclick: slpScreen }, h('span', { class: 'snap-icon' }, '💡'),
      h('span', {}, h('b', {}, 'עצות לתרגול'), h('br'), h('small', {}, 'איך לתרגל בבית, מה לעשות בתסכול ואיך לשלב מילים ביום-יום')))));
  if (typeof aacReport === 'function') aacReport().then(c => { const r = document.querySelector('.report'); if (c && r) r.insertBefore(c, r.lastElementChild); });
}

const SLP = {
  principles: [
    ['למידה ללא טעויות', 'בהתחלה עוזרים מראש כדי שהילד/ה יצליח/תצליח כמעט תמיד, ואז מורידים את העזרה בהדרגה. כך נמנע תסכול, וטעות לא נתקעת בזיכרון.'],
    ['חיזוק', 'מיד אחרי הצלחה: מילה חמה, מדבקה או צליל. בהתחלה מחזקים כל הצלחה ובהמשך רק חלק מהן. משבחים במדויק: "יופי, מצאת את מ׳!"'],
    ['חזרה מפוזרת', '5 דקות כמה פעמים ביום עדיפות על חצי שעה ברצף. חוזרים גם על אותיות ישנות.'],
    ['הכללה', 'אות שזוהתה רק במסך עוד לא נלמדה באמת. מחפשים אותה גם בספר, על אריזה ובשלט, ועם אנשים שונים.'],
    ['תקשורת תומכת (תת״ח)', 'מותר וכדאי לענות בהצבעה, בבחירת תמונה או בלחיצה, ולא רק בדיבור. אוריינות פותחת דרך להגיד בדיוק מה רוצים.'],
    ['קצב שהילד/ה קובע/ת', 'מתקדמים רק כשיש הצלחה יציבה. מותר לחזור אחורה, וזה חלק מהלמידה.'],
    ['מילים שלמות לצד צלילים', 'הרבה ילדים על הרצף מזהים קודם מילה שלמה ומוכרת. זה מצוין כהתחלה, ובמקביל לומדים בעדינות את הצליל של כל אות.'],
    ['תחומי עניין', 'רכבות, חיות או דמות אהובה: מילים מתחום העניין מגבירות קשב ומוטיבציה.'],
    ['תסכול והתפרקות', 'התפרקות היא הצפה ולא התנהגות "רעה". באותו רגע לא מלמדים: מרגיעים, מורידים דרישות וחוזרים מאוחר יותר.'],
    ['מפגשים קצרים', '3–10 דקות מספיקות בגיל הזה. עדיף לסיים בהצלחה, כשעוד נהנים.'],
  ],
  tips: [
    ['איך לתרגל את זה בבית', ['תרגלו מעט וקצר: 5 דקות פעמיים–שלוש ביום עדיפות על מפגש אחד ארוך.', 'התחילו תמיד במשהו שהילד/ה כבר יודע/ת, כדי לפתוח בהצלחה.', 'אם הילד/ה מתלבט/ת, עזרו מיד: הצביעו או אמרו את התשובה. אחר כך תנו לנסות שוב לבד.', 'שבחו מיד ובמדויק: "כל הכבוד, זאת ב׳ של בננה!"', 'סיימו כשעוד כיף, ולא כשכבר נמאס.', 'שבו באותה פינה שקטה ובאותה שעה בערך. צפיוּת מרגיעה.']],
    ['מה לעשות כשהילד/ה מתוסכל/ת', ['עצרו את התרגול. אין צורך "לסיים את הסבב".', 'הורידו דרישות: שאלה קלה מאוד או משחק אהוב, כדי לחזור לתחושת הצלחה.', 'דברו מעט ובשקט. בזמן הצפה הרבה מילים רק מעמיסות.', 'הציעו הפסקה בדרך מוכרת: כרטיס "הפסקה", חיבוק, או פינה רגועה.', 'שימו לב מה קרה לפני (משימה קשה, רעש, עייפות) והתאימו בפעם הבאה.', 'חזרה אחורה זה בסדר. זה לא כישלון, זה חלק מהדרך.']],
    ['איך לשלב את המילים ביום-יום', ['חפשו "אות של היום" בבית: על אריזות, בספרים, בשלטים ברחוב.', 'הדביקו מדבקות עם המילה על חפצים: "דלת", "כוס", "מיטה".', 'כתבו את שם הילד/ה ושמות בני המשפחה במקומות שרואים כל יום.', 'שלבו מילים מתחום העניין: דמויות, חיות או כלי רכב אהובים.', 'קראו יחד ספר קצר והצביעו על מילה מוכרת. תנו לילד/ה "לקרוא" אותה.', 'אם יש לוח תקשורת, הוסיפו את המילה הכתובה ליד כל תמונה.']],
    ['איך לבחור מה ללמוד הלאה', ['עברו לאות חדשה רק כשהקודמת מצליחה כמעט תמיד בניסיון הראשון, וגם ביום אחר.', 'אות חדשה אחת בכל פעם, ולצידה אותיות מוכרות.', 'הפרידו בין אותיות דומות (ב/כ, ד/ר, ס/ש). לא באותו שבוע.', 'התחילו באותיות של מילים חשובות: השם, "אמא", "אבא", ומילים מתחום העניין.', 'חזרו מדי פעם על אותיות ישנות, כדי שלא יישכחו.', 'היעזרו בהמלצה שבדוח, אבל אתם מכירים את הילד/ה הכי טוב.']],
  ],
  disclaimer: 'המידע כאן הוא הדרכה כללית להורים, שמבוססת על עקרונות מקובלים בספרות המקצועית על ילדים על הרצף. הוא לא מחליף אבחון, טיפול או ליווי של קלינאית תקשורת מוסמכת או של אנשי מקצוע אחרים שמכירים את ילדכם. אם יש קושי מתמשך בתקשורת, בדיבור, בהבנה או בהתנהגות, או אם עולה דאגה, פנו לקלינאית תקשורת, לרופא/ת הילדים או למכון להתפתחות הילד.',
};
function slpScreen() {
  screen(h('section', { class: 'parent slp' },
    h('div', { class: 'parent-top' }, h('h1', {}, '💡 עצות לתרגול'), h('button', { class: 'btn', onclick: reportScreen }, 'חזרה לדוח')),
    h('p', { class: 'slp-sub' }, 'עצות לתרגול בבית, לפי עקרונות מקובלים בקלינאות תקשורת.'),
    h('p', { class: 'muted slp-note' }, 'העצות אינן תחליף להערכה של קלינאית תקשורת.'),
    h('div', { class: 'card note-card' }, h('b', {}, 'חשוב: '), SLP.disclaimer),
    SLP.tips.map(([title, list], i) => h('details', { class: 'card', open: i === 0 }, h('summary', {}, h('h2', {}, title)), h('ul', { class: 'tips' }, list.map(t => h('li', {}, t))))),
    h('details', { class: 'card' }, h('summary', {}, h('h2', {}, 'העקרונות שעליהם העצות מבוססות')),
      SLP.principles.map(([t, d]) => h('p', {}, h('b', {}, t + '. '), d))),
    h('p', { class: 'muted' }, 'מקורות: NCAEP 2020, AFIRM, ASHA, LSHSS 2020–2021, Spector 2011, Gunn & Delafield-Butt 2016, SPARK.')));
}
