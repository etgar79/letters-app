'use strict';
// Built-in word bank: a few concrete words for every letter, with a picture and a ready voice.
// Used by the word board (לוח מילים) and the letter pages (מילים לפי אותיות). The child's own words are added to these.
// say: 1 = the voice reads it WITH niqqud (the plain spelling could be read another way, e.g. חלב = chalav / chelev); say: '...' = exactly this spelling (checked with Whisper).
// img: a picture file instead of an emoji.
const LIBRARY = [
  // א
  { key: 'ima', text: 'אִמָּא', emoji: '👩' }, { key: 'aba', text: 'אַבָּא', emoji: '👨' }, { key: 'arnav', text: 'אַרְנָב', emoji: '🐇' },
  { key: 'ananas', text: 'אֲנָנָס', emoji: '🍍' }, { key: 'arye', text: 'אַרְיֵה', emoji: '🦁' }, { key: 'oto', text: 'אוֹטוֹ', emoji: '🚗' },
  // ב
  { key: 'bayit', text: 'בַּיִת', emoji: '🏠' }, { key: 'banana', text: 'בָּנָנָה', emoji: '🍌' }, { key: 'balon', text: 'בַּלּוֹן', emoji: '🎈' },
  { key: 'beitsa', text: 'בֵּיצָה', emoji: '🥚', say: 1 }, { key: 'barvaz', text: 'בַּרְוָז', emoji: '🦆' },
  // ג
  { key: 'glida', text: 'גְּלִידָה', emoji: '🍦' }, { key: 'gezer', text: 'גֶּזֶר', emoji: '🥕', say: 1 }, { key: 'gamal', text: 'גָּמָל', emoji: '🐫' },
  { key: 'gitara', text: 'גִּיטָרָה', emoji: '🎸' }, { key: 'geshem', text: 'גֶּשֶׁם', emoji: '🌧️' },
  // ד
  { key: 'dag', text: 'דָּג', emoji: '🐟' }, { key: 'dov', text: 'דֹּב', emoji: '🐻', say: 'דוב' }, { key: 'dvora', text: 'דְּבוֹרָה', emoji: '🐝' },
  { key: 'delet', text: 'דֶּלֶת', emoji: '🚪' }, { key: 'dolfin', text: 'דּוֹלְפִין', emoji: '🐬' },
  // ה
  { key: 'har', text: 'הַר', emoji: '⛰️' }, { key: 'hipopotam', text: 'הִיפּוֹפּוֹטָם', emoji: '🦛' }, { key: 'helikopter', text: 'הֶלִיקוֹפְּטֶר', emoji: '🚁' },
  { key: 'hamburger', text: 'הַמְבּוּרְגֶּר', emoji: '🍔' },
  // ו
  { key: 'vered', text: 'וֶרֶד', emoji: '🌹' }, { key: 'vafel', text: 'וַפְל', emoji: '🧇', say: 1 }, { key: 'vav_hook', text: 'וָו', emoji: '🪝', say: 1 },
  // ז
  { key: 'zebra', text: 'זֶבְּרָה', emoji: '🦓' }, { key: 'zeev', text: 'זְאֵב', emoji: '🐺' }, { key: 'zayit', text: 'זַיִת', emoji: '🫒' },
  { key: 'zvuv', text: 'זְבוּב', emoji: '🪰' },
  // ח
  { key: 'chatul', text: 'חָתוּל', emoji: '🐈' }, { key: 'chalav', text: 'חָלָב', emoji: '🥛', say: 1 }, { key: 'chamor', text: 'חֲמוֹר', emoji: '🫏' },
  { key: 'chalon', text: 'חַלּוֹן', emoji: '🪟' }, { key: 'chipushit', text: 'חִפּוּשִׁית', emoji: '🐞' },
  // ט
  { key: 'til', text: 'טִיל', emoji: '🚀' }, { key: 'telefon', text: 'טֶלֶפוֹן', emoji: '📞' }, { key: 'tavas', text: 'טַוָּס', emoji: '🦚', say: 'טווס' },
  { key: 'traktor', text: 'טְרַקְטוֹר', emoji: '🚜' }, { key: 'televizia', text: 'טֶלֶוִיזְיָה', emoji: '📺' },
  // י
  { key: 'yad', text: 'יָד', emoji: '✋' }, { key: 'yareach', text: 'יָרֵחַ', emoji: '🌙' }, { key: 'yeled', text: 'יֶלֶד', emoji: '👦' },
  { key: 'yalda', text: 'יַלְדָּה', emoji: '👧' }, { key: 'yael', text: 'יָעֵל', emoji: '🐐', img: 'img/yael.svg', say: 1 }, { key: 'yona', text: 'יוֹנָה', emoji: '🕊️' },
  // כ
  { key: 'kelev', text: 'כֶּלֶב', emoji: '🐕' }, { key: 'kadur', text: 'כַּדּוּר', emoji: '⚽' }, { key: 'kova', text: 'כּוֹבַע', emoji: '👒' },
  { key: 'kos', text: 'כּוֹס', emoji: '🥤' }, { key: 'kochav', text: 'כּוֹכָב', emoji: '⭐' }, { key: 'kise', text: 'כִּסֵּא', emoji: '🪑' },
  // ל
  { key: 'lechem', text: 'לֶחֶם', emoji: '🍞', say: 1 }, { key: 'limon', text: 'לִימוֹן', emoji: '🍋' }, { key: 'lev', text: 'לֵב', emoji: '❤️' },
  { key: 'livyatan', text: 'לִוְיָתָן', emoji: '🐳' }, { key: 'leta', text: 'לְטָאָה', emoji: '🦎' },
  // מ
  { key: 'mayim', text: 'מַיִם', emoji: '💧' }, { key: 'mita', text: 'מִטָּה', emoji: '🛏️', say: 'מיטה' }, { key: 'mechonit', text: 'מְכוֹנִית', emoji: '🚙' },
  { key: 'mafteach', text: 'מַפְתֵּחַ', emoji: '🔑' }, { key: 'melech', text: 'מֶלֶךְ', emoji: '🤴' }, { key: 'mitriya', text: 'מִטְרִיָּה', emoji: '☂️' },
  // נ
  { key: 'nachash', text: 'נָחָשׁ', emoji: '🐍', say: 1 }, { key: 'nemala', text: 'נְמָלָה', emoji: '🐜' }, { key: 'ner', text: 'נֵר', emoji: '🕯️' },
  { key: 'naal', text: 'נַעַל', emoji: '👟' }, { key: 'namer', text: 'נָמֵר', emoji: '🐯' },
  // ס
  { key: 'sefer', text: 'סֵפֶר', emoji: '📖', say: 1 }, { key: 'sus', text: 'סוּס', emoji: '🐎' }, { key: 'saba', text: 'סַבָּא', emoji: '👴' },
  { key: 'savta', text: 'סַבְתָּא', emoji: '👵' }, { key: 'sira', text: 'סִירָה', emoji: '⛵' }, { key: 'snai', text: 'סְנָאִי', emoji: '🐿️' },
  // ע
  { key: 'ets', text: 'עֵץ', emoji: '🌳' }, { key: 'uga', text: 'עוּגָה', emoji: '🎂' }, { key: 'achbar', text: 'עַכְבָּר', emoji: '🐁' },
  { key: 'agvaniya', text: 'עַגְבָנִיָּה', emoji: '🍅' }, { key: 'anan', text: 'עָנָן', emoji: '☁️' },
  // פ
  { key: 'pil', text: 'פִּיל', emoji: '🐘' }, { key: 'perach', text: 'פֶּרַח', emoji: '🌸', say: 1 }, { key: 'para', text: 'פָּרָה', emoji: '🐄' },
  { key: 'pitsa', text: 'פִּיצָה', emoji: '🍕' }, { key: 'parpar', text: 'פַּרְפַּר', emoji: '🦋' },
  // צ
  { key: 'tsav', text: 'צָב', emoji: '🐢' }, { key: 'tsipor', text: 'צִפּוֹר', emoji: '🐦' }, { key: 'tsfardea', text: 'צְפַרְדֵּעַ', emoji: '🐸' },
  { key: 'tsalachat', text: 'צַלַּחַת', emoji: '🍽️' }, { key: 'tseva', text: 'צֶבַע', emoji: '🎨', say: 1 },
  // ק
  { key: 'kof', text: 'קוֹף', emoji: '🐒' }, { key: 'kipod', text: 'קִפּוֹד', emoji: '🦔' }, { key: 'keshet', text: 'קֶשֶׁת', emoji: '🌈', say: 1 },
  { key: 'kaktus', text: 'קַקְטוּס', emoji: '🌵' }, { key: 'kerach', text: 'קֶרַח', emoji: '🧊', say: 1 },
  // ר
  { key: 'rakevet', text: 'רַכֶּבֶת', emoji: '🚂' }, { key: 'robot', text: 'רוֹבּוֹט', emoji: '🤖' }, { key: 'regel', text: 'רֶגֶל', emoji: '🦵', say: 1 },
  { key: 'radio', text: 'רַדְיוֹ', emoji: '📻' }, { key: 'ramzor', text: 'רַמְזוֹר', emoji: '🚦' },
  // ש
  { key: 'shemesh', text: 'שֶׁמֶשׁ', emoji: '☀️' }, { key: 'shaon', text: 'שָׁעוֹן', emoji: '⌚' }, { key: 'shokolad', text: 'שׁוֹקוֹלָד', emoji: '🍫' },
  { key: 'shual', text: 'שׁוּעָל', emoji: '🦊' }, { key: 'shablul', text: 'שַׁבְּלוּל', emoji: '🐌' }, { key: 'shinayim', text: 'שִׁנַּיִם', emoji: '🦷' },
  // ת
  { key: 'tapuach', text: 'תַּפּוּחַ', emoji: '🍎' }, { key: 'tarnegol', text: 'תַּרְנְגוֹל', emoji: '🐓' }, { key: 'tut', text: 'תּוּת', emoji: '🍓' },
  { key: 'tinok', text: 'תִּינוֹק', emoji: '👶' }, { key: 'te', text: 'תֵּה', emoji: '🍵' },
];
LIBRARY.forEach(w => { w.audioFile = `words/${w.key}.mp3`; w.lib = true; });
