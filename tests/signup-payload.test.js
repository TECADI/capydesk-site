const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSignupPayload } = require('../js/signup-payload.js');

const validForm = {
  email: 'jane@example.com',
  firstName: 'Jane',
  lastName: 'Doe',
  companyName: 'Acme Inc',
  industry: 'Tech',
  companySize: '11-50',
  country: 'BR',
  language: 'pt-BR',
};

test('buildSignupPayload: required fields pass through verbatim', () => {
  const p = buildSignupPayload(validForm, 'America/Sao_Paulo');
  assert.equal(p.email, 'jane@example.com');
  assert.equal(p.firstName, 'Jane');
  assert.equal(p.lastName, 'Doe');
  assert.equal(p.companyName, 'Acme Inc');
});

test('buildSignupPayload: optional fields pass through when set', () => {
  const p = buildSignupPayload(validForm, 'America/Sao_Paulo');
  assert.equal(p.industry, 'Tech');
  assert.equal(p.companySize, '11-50');
  assert.equal(p.country, 'BR');
  assert.equal(p.language, 'pt-BR');
});

test('buildSignupPayload: timezone is taken from second arg', () => {
  const p = buildSignupPayload(validForm, 'Europe/Lisbon');
  assert.equal(p.timezone, 'Europe/Lisbon');
});

test('buildSignupPayload: empty optional strings become null', () => {
  const p = buildSignupPayload({ ...validForm, industry: '', companySize: '', country: '' }, 'UTC');
  assert.equal(p.industry, null);
  assert.equal(p.companySize, null);
  assert.equal(p.country, null);
});

test('buildSignupPayload: required fields are trimmed', () => {
  const p = buildSignupPayload({ ...validForm, firstName: '  Jane  ', companyName: ' Acme ' }, 'UTC');
  assert.equal(p.firstName, 'Jane');
  assert.equal(p.companyName, 'Acme');
});

test('buildSignupPayload: email is trimmed and lowercased on the client too', () => {
  const p = buildSignupPayload({ ...validForm, email: '  Jane@Example.COM  ' }, 'UTC');
  assert.equal(p.email, 'jane@example.com');
});

test('buildSignupPayload: all unrendered contract fields are explicit null', () => {
  const p = buildSignupPayload(validForm, 'UTC');
  for (const key of ['website', 'phone', 'primaryContactEmail', 'addressLine1', 'addressLine2', 'city', 'stateRegion', 'postalCode', 'taxId']) {
    assert.equal(p[key], null, `${key} should be null`);
    assert.ok(key in p, `${key} should be present in payload`);
  }
});

test('buildSignupPayload: language pass-through (mapping happens at form layer, not here)', () => {
  assert.equal(buildSignupPayload({ ...validForm, language: 'en' }, 'UTC').language, 'en');
  assert.equal(buildSignupPayload({ ...validForm, language: 'pt-BR' }, 'UTC').language, 'pt-BR');
});

test('buildSignupPayload: missing timezone is null, not undefined', () => {
  const p = buildSignupPayload(validForm, null);
  assert.equal(p.timezone, null);
});
