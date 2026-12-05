const test = require('node:test');
const assert = require('node:assert/strict');
const { MODULES, STRINGS, renderNav, renderFooter } = require('../js/site-chrome.js');

const SLUGS = ['chamados-e-sla', 'base-de-conhecimento', 'ativos', 'automacao', 'integracoes', 'seguranca'];

test('MODULES lists the six module slugs in order', () => {
  assert.deepEqual(MODULES.map((m) => m.slug), SLUGS);
});

test('renderNav links every module page with absolute .html paths', () => {
  const html = renderNav('pt', '/index.html');
  for (const s of SLUGS) assert.ok(html.includes(`href="/recursos/${s}.html"`), s);
});

test('renderNav marks the current module as active', () => {
  const html = renderNav('pt', '/recursos/ativos.html');
  assert.match(html, /href="\/recursos\/ativos\.html"[^>]*aria-current="page"/);
  assert.equal(/href="\/recursos\/automacao\.html"[^>]*aria-current/.test(html), false);
});

test('renderNav has trial, login and Como começar links', () => {
  for (const lang of ['pt', 'en']) {
    const html = renderNav(lang, '/index.html');
    assert.ok(html.includes('href="/signup/"'));
    assert.ok(html.includes('href="https://app.capydesk.com.br"'));
    assert.ok(html.includes('href="/index.html#comecar"'));
  }
});

test('renderNav emits a tap-operable mobile menu with all modules', () => {
  const html = renderNav('pt', '/index.html');
  assert.match(html, /<button[^>]*aria-expanded="false"/);
  const menu = html.slice(html.indexOf('id="mobile-menu"'));
  assert.ok(menu.length > 0);
  for (const s of SLUGS) assert.ok(menu.includes(`/recursos/${s}.html`), s);
});

test('renderFooter has no href="#" and links privacy, terms, security', () => {
  const html = renderFooter('pt');
  assert.equal(html.includes('href="#"'), false);
  for (const h of ['/privacy.html', '/terms.html', '/recursos/seguranca.html', '/index.html#contato']) {
    assert.ok(html.includes(`href="${h}"`), h);
  }
});

test('chrome strings exist in pt and en with the same keys', () => {
  assert.deepEqual(Object.keys(STRINGS.pt).sort(), Object.keys(STRINGS.en).sort());
  assert.ok(Object.keys(STRINGS.pt).length > 0);
});

test('chrome copy contains no forbidden words', () => {
  const re = /14 dias|14-day|Preços|Pricing|SOC2|24\/7/i;
  for (const lang of ['pt', 'en']) {
    const all = JSON.stringify(STRINGS[lang]) + renderNav(lang, '/index.html') + renderFooter(lang);
    assert.equal(re.test(all), false, lang);
  }
});

test('wireChrome closes menus when a link inside is clicked, and toggles on buttons', () => {
  const { wireChrome } = require('../js/site-chrome.js');
  const mk = (id) => {
    const attrs = { 'aria-expanded': 'true' };
    return { id, attrs, classes: new Set(),
      getAttribute: (n) => attrs[n], setAttribute: (n, v) => { attrs[n] = v; },
      classList: { toggle(c, on) { on ? this.s.add(c) : this.s.delete(c); }, s: null } };
  };
  const els = { 'resources-btn': mk('b1'), 'resources-menu': mk('m1'), 'hamburger-btn': mk('b2'), 'mobile-menu': mk('m2') };
  for (const e of Object.values(els)) e.classList.s = e.classes;
  const handlers = {};
  const doc = { getElementById: (id) => els[id], addEventListener: (t, f) => { handlers[t] = f; } };
  wireChrome(doc, () => {});
  const click = (matches) => handlers.click({ target: { closest: (sel) => (matches.includes(sel) ? {} : null) } });

  click(['#resources-menu a', '#resources-menu']);
  assert.equal(els['resources-btn'].attrs['aria-expanded'], 'false');
  assert.ok(els['resources-menu'].classes.has('hidden'));
  click(['#mobile-menu a']);
  assert.equal(els['hamburger-btn'].attrs['aria-expanded'], 'false');
  assert.ok(els['mobile-menu'].classes.has('hidden'));
  click(['#hamburger-btn']);
  assert.equal(els['hamburger-btn'].attrs['aria-expanded'], 'true');
  click([]); // outside click closes the dropdown
  handlers.keydown({ key: 'Escape' });
  assert.equal(els['hamburger-btn'].attrs['aria-expanded'], 'false');
});

test('alignToHash re-scrolls a fragment target left under the fixed nav', () => {
  const { alignToHash } = require('../js/site-chrome.js');
  const calls = [];
  const target = (top) => ({
    getBoundingClientRect: () => ({ top }),
    scrollIntoView: (o) => calls.push(o),
  });
  const doc = (el) => ({ getElementById: (id) => (id === 'contato' ? el : null) });
  const win = { getComputedStyle: () => ({ scrollMarginTop: '96px' }) };

  assert.equal(alignToHash(doc(target(37)), win, '#contato'), true, 'off by 59px: realign');
  assert.deepEqual(calls, [{ block: 'start', behavior: 'instant' }]);
  assert.equal(alignToHash(doc(target(97)), win, '#contato'), false, 'already in place');
  assert.equal(alignToHash(doc(target(37)), win, ''), false, 'no hash');
  assert.equal(alignToHash(doc(target(37)), win, '#nope'), false, 'unknown id');
  assert.equal(calls.length, 1);
});
