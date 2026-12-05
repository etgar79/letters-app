// Hebrew letters: shape, name with niqqud, audio file (inside audio/<voice>/).
const LETTERS = [
  { ch: 'א', name: 'אָלֶף' }, { ch: 'ב', name: 'בֵּית' }, { ch: 'ג', name: 'גִּימֶל' },
  { ch: 'ד', name: 'דָּלֶת' }, { ch: 'ה', name: 'הֵא' }, { ch: 'ו', name: 'וָו' },
  { ch: 'ז', name: 'זַיִן' }, { ch: 'ח', name: 'חֵית' }, { ch: 'ט', name: 'טֵית' },
  { ch: 'י', name: 'יוֹד' }, { ch: 'כ', name: 'כַּף' }, { ch: 'ל', name: 'לָמֶד' },
  { ch: 'מ', name: 'מֵם' }, { ch: 'נ', name: 'נוּן' }, { ch: 'ס', name: 'סָמֶךְ' },
  { ch: 'ע', name: 'עַיִן' }, { ch: 'פ', name: 'פֵּא' }, { ch: 'צ', name: 'צָדִי' },
  { ch: 'ק', name: 'קוֹף' }, { ch: 'ר', name: 'רֵישׁ' }, { ch: 'ש', name: 'שִׁין' },
  { ch: 'ת', name: 'תָּו' },
  { ch: 'ך', name: 'כַּף סוֹפִית', final: true }, { ch: 'ם', name: 'מֵם סוֹפִית', final: true },
  { ch: 'ן', name: 'נוּן סוֹפִית', final: true }, { ch: 'ף', name: 'פֵּא סוֹפִית', final: true },
  { ch: 'ץ', name: 'צָדִי סוֹפִית', final: true },
];
LETTERS.forEach((l, i) => { l.audio = `letters/${String(i + 1).padStart(2, '0')}.mp3`; });

// Letters that look alike: never shown together as choices.
const SIMILAR = [
  'בכפ', 'דרך', 'החת', 'וזןי', 'סםט', 'עצש', 'גנ', 'מםס', 'כךב', 'פף', 'צץ', 'ןו',
];
function looksAlike(a, b) { return SIMILAR.some(g => g.includes(a) && g.includes(b)); }

const FINAL_OF = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
const NIQQUD_RE = /[֑-ׇ]/g;
function stripNiqqud(s) { return s.replace(NIQQUD_RE, ''); }
// First real letter of a word (ignores niqqud).
function firstLetter(s) { return stripNiqqud(s).trim().charAt(0); }
// Suggests final forms at word ends ("שלומ" -> "שלום"). Keeps niqqud.
function fixFinals(text) {
  return text.replace(/([כמנפצ])([֑-ׇ]*)(?=$|[\s.,!?])/g, (m, ch, marks) => FINAL_OF[ch] + marks);
}

// Syllables: base letter + vowel (same rules as tools/make_voice.py). Audio: syl/<NN><vowel>.mp3.
const SYL_VOWELS = { a: 'קָמָץ (אָ)', e: 'סֶגּוֹל (אֶ)', i: 'חִירִיק (אִ)', o: 'חוֹלָם (אוֹ)', u: 'שׁוּרוּק (אוּ)' };
const SYL_BASE = 'אבגדהוזחטיכלמנסעפצקרשת';
function sylText(ch, v) {
  const c = { 'ב': 'בּ', 'כ': 'כּ', 'פ': 'פּ', 'ש': 'שׁ' }[ch] || ch;
  const mark = { a: 'ָ', e: 'ֶ', i: 'ִ', o: 'וֹ', u: 'וּ' }[v];
  if (ch === 'ו' && (v === 'o' || v === 'u')) return 'ו' + mark;
  return c + mark;
}
function sylAudio(ch, v) { return `syl/${String(SYL_BASE.indexOf(ch) + 1).padStart(2, '0')}${v}.mp3`; }

// Starter words: emoji until the parent adds a real photo and their own voice.
const STARTER_WORDS = [
  { key: 'ima', text: 'אִמָּא', emoji: '👩' },
  { key: 'aba', text: 'אַבָּא', emoji: '👨' },
  { key: 'mayim', text: 'מַיִם', emoji: '💧' },
  { key: 'kelev', text: 'כֶּלֶב', emoji: '🐕' },
  { key: 'chatul', text: 'חָתוּל', emoji: '🐈' },
  { key: 'bayit', text: 'בַּיִת', emoji: '🏠' },
  { key: 'kadur', text: 'כַּדּוּר', emoji: '⚽' },
  { key: 'tapuach', text: 'תַּפּוּחַ', emoji: '🍎' },
  { key: 'shemesh', text: 'שֶׁמֶשׁ', emoji: '☀️' },
  { key: 'sefer', text: 'סֵפֶר', emoji: '📖' },
  { key: 'yael', text: 'יָעֵל', emoji: '🐐', img: 'img/yael.svg' },
];
STARTER_WORDS.forEach(w => { w.audioFile = `words/${w.key}.mp3`; });
