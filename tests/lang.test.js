const test = require('node:test');
const assert = require('node:assert/strict');
const { pickLang } = require('../js/lang.js');

test('pickLang: stored "pt" wins over navigator', () => {
  assert.equal(pickLang('pt', 'en-US'), 'pt');
});

test('pickLang: stored "en" wins over navigator', () => {
  assert.equal(pickLang('en', 'pt-BR'), 'en');
});

test('pickLang: no stored value falls back to navigator starting with pt', () => {
  assert.equal(pickLang(null, 'pt-BR'), 'pt');
});

test('pickLang: no stored value falls back to navigator starting with en', () => {
  assert.equal(pickLang(null, 'en-US'), 'en');
});

test('pickLang: invalid stored value falls back to navigator', () => {
  assert.equal(pickLang('garbage', 'pt-BR'), 'pt');
  assert.equal(pickLang('', 'pt-BR'), 'pt');
});

test('pickLang: nothing valid anywhere defaults to en', () => {
  assert.equal(pickLang(null, null), 'en');
  assert.equal(pickLang(null, ''), 'en');
  assert.equal(pickLang(undefined, undefined), 'en');
});

test('pickLang: navigator language not starting with pt picks en', () => {
  assert.equal(pickLang(null, 'fr-FR'), 'en');
  assert.equal(pickLang(null, 'es-ES'), 'en');
});
