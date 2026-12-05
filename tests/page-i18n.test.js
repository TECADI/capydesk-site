const test = require('node:test');
const assert = require('node:assert/strict');
const { applyTranslations } = require('../js/page-i18n.js');

function el(attrs, extra) {
  const a = Object.assign({}, attrs);
  return Object.assign({
    innerHTML: '', placeholder: '', alt: '', src: a.src || '',
    getAttribute(n) { return n in a ? a[n] : null; },
    setAttribute(n, v) { a[n] = v; this.attrs = a; },
    attrs: a,
  }, extra);
}

function fakeDoc(map) {
  return {
    documentElement: {},
    title: '',
    querySelectorAll(sel) { return map[sel] || []; },
  };
}

const dict = {
  pt: { page_title: 'Título', k: 'olá', ph: 'digite', al: 'logo', img: '/images/v2/ativos/custody.pt.webp', meta: 'desc' },
  en: { page_title: 'Title', k: 'hello', ph: 'type', al: 'logo-en', img: '/images/v2/ativos/custody.en.webp', meta: 'desc-en' },
};

test('applyTranslations sets text, alt, placeholder and title', () => {
  const t = el({ 'data-i18n': 'k' });
  const p = el({ 'data-i18n-placeholder': 'ph' });
  const a = el({ 'data-i18n-alt': 'al' });
  const doc = fakeDoc({
    '[data-i18n]': [t], '[data-i18n-placeholder]': [p], '[data-i18n-alt]': [a],
  });
  applyTranslations(dict, 'en', doc);
  assert.equal(t.innerHTML, 'hello');
  assert.equal(p.placeholder, 'type');
  assert.equal(a.alt, 'logo-en');
  assert.equal(doc.title, 'Title');
  assert.equal(doc.documentElement.lang, 'en');
  applyTranslations(dict, 'pt', doc);
  assert.equal(doc.documentElement.lang, 'pt-BR');
  assert.equal(t.innerHTML, 'olá');
});

test('data-i18n-src swaps the image per language', () => {
  const i = el({ 'data-i18n-src': 'img', src: '/images/v2/ativos/custody.pt.webp' });
  applyTranslations(dict, 'en', fakeDoc({ '[data-i18n-src]': [i] }));
  assert.equal(i.src, '/images/v2/ativos/custody.en.webp');
});

test('missing en key keeps the original src (pt fallback)', () => {
  const i = el({ 'data-i18n-src': 'nope', src: '/x.pt.webp' });
  applyTranslations(dict, 'en', fakeDoc({ '[data-i18n-src]': [i] }));
  assert.equal(i.src, '/x.pt.webp');
});

test('data-i18n-content updates meta content', () => {
  const m = el({ 'data-i18n-content': 'meta' });
  applyTranslations(dict, 'en', fakeDoc({ '[data-i18n-content]': [m] }));
  assert.equal(m.attrs.content, 'desc-en');
});

test('a translated image that fails to load falls back to the original (pt) src', () => {
  const i = el({ 'data-i18n-src': 'img', src: '/images/v2/ativos/custody.pt.webp' });
  const doc = fakeDoc({ '[data-i18n-src]': [i] });
  applyTranslations(dict, 'en', doc);
  assert.equal(i.src, '/images/v2/ativos/custody.en.webp');
  assert.equal(typeof i.onerror, 'function');
  i.onerror(); // en file 404s
  assert.equal(i.src, '/images/v2/ativos/custody.pt.webp');
  assert.equal(i.onerror, null, 'fallback fires once, no loop if pt also fails');
  // Switching back to pt and to en again re-arms the fallback.
  applyTranslations(dict, 'pt', doc);
  assert.equal(i.src, '/images/v2/ativos/custody.pt.webp');
  applyTranslations(dict, 'en', doc);
  assert.equal(i.src, '/images/v2/ativos/custody.en.webp');
  i.onerror();
  assert.equal(i.src, '/images/v2/ativos/custody.pt.webp');
});
