'use strict';
// Fluent Emoji (Flat, MIT, Microsoft) stored in img/f/<codepoints>.svg — one picture style for the whole app.
const FLUENT = new Set(["1f0cf", "1f308", "1f319", "1f327", "1f333", "1f335", "1f337", "1f338", "1f339", "1f33b", "1f345", "1f349", "1f34b", "1f34c", "1f34d", "1f34e", "1f352", "1f353", "1f354", "1f355", "1f35e", "1f366", "1f36b", "1f36d", "1f375", "1f37d", "1f382", "1f388", "1f399", "1f3a8", "1f3b8", "1f3b9", "1f3e0", "1f401", "1f404", "1f407", "1f408", "1f40c", "1f40d", "1f40e", "1f410", "1f412", "1f413", "1f415", "1f418", "1f419", "1f41c", "1f41d", "1f41e", "1f41f", "1f420", "1f422", "1f426", "1f427", "1f42b", "1f42c", "1f42f", "1f433", "1f438", "1f43a", "1f43b", "1f43f", "1f44b", "1f452", "1f45f", "1f466", "1f467", "1f468", "1f469", "1f475", "1f476", "1f4a7", "1f4ca", "1f4d2", "1f4d6", "1f4de", "1f4f7", "1f4fa", "1f4fb", "1f50a", "1f511", "1f524", "1f527", "1f54a", "1f56f", "1f5bc", "1f5e3", "1f642", "1f680", "1f681", "1f682", "1f697", "1f699", "1f69c", "1f6a6", "1f6aa", "1f6b2", "1f6cf", "1f916", "1f934", "1f955", "1f95a", "1f95b", "1f964", "1f981", "1f986", "1f98a", "1f98b", "1f98e", "1f992", "1f993", "1f994", "1f99a", "1f99b", "1f9b5", "1f9b7", "1f9c1", "1f9c7", "1f9ca", "1f9e9", "1f9f1", "1f9fa", "1fa91", "1fa9d", "1fa9f", "1fab0", "1facf", "1fad2", "1fae7", "231a", "2600", "2601", "2602", "2699", "26bd", "26f0", "26f5", "270b", "270f", "2713", "2764", "2b50"]);
// Any element whose whole text is one emoji that we have as a picture shows the picture instead (1em, so the existing sizes stay).
const EMO_RE = /^(?:\p{Extended_Pictographic}️?(?:‍\p{Extended_Pictographic}️?)*)$/u;
function emoKey(t) { return [...t].filter(c => c !== '️').map(c => c.codePointAt(0).toString(16)).join('-'); }
function emoImg(t) {
  const k = emoKey(t);
  if (!FLUENT.has(k)) return null;
  const img = document.createElement('img');
  img.className = 'fl'; img.src = 'img/f/' + k + '.svg'; img.alt = ''; img.draggable = false;
  return img;
}
function fluentize(root) {
  if (!root || root.nodeType !== 1 || root.closest('input, textarea, [contenteditable], .no-fl')) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const todo = [];
  for (let n; (n = walker.nextNode());) { const t = n.nodeValue.trim(); if (t && t.length <= 8 && EMO_RE.test(t)) todo.push([n, t]); }
  for (const [n, t] of todo) { const img = emoImg(t); if (img && n.parentNode && !n.parentNode.closest('.no-fl, option, select')) n.parentNode.replaceChild(img, n); }
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) { if (n.nodeType === 1) fluentize(n); else if (n.nodeType === 3 && n.parentNode) fluentize(n.parentNode); } })
  .observe(document.documentElement, { childList: true, subtree: true, characterData: false });
