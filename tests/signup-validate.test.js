const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSignup } = require('../js/signup-validate.js');

const validForm = {
  email: 'jane@example.com',
  firstName: 'Jane',
  lastName: 'Doe',
  companyName: 'Acme Inc',
  industry: '',
  companySize: '',
  country: 'BR',
  language: 'pt-BR',
};

test('validateSignup: fully valid form returns ok', () => {
  const r = validateSignup(validForm);
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, {});
});

test('validateSignup: empty email is signup_error_required', () => {
  const r = validateSignup({ ...validForm, email: '' });
  assert.equal(r.ok, false);
  assert.equal(r.errors.email, 'signup_error_required');
});

test('validateSignup: malformed email is signup_error_invalid_email', () => {
  for (const bad of ['plainaddress', '@no-local.com', 'no-at-sign.com', 'spaces in@example.com']) {
    const r = validateSignup({ ...validForm, email: bad });
    assert.equal(r.ok, false, `expected failure for "${bad}"`);
    assert.equal(r.errors.email, 'signup_error_invalid_email');
  }
});

test('validateSignup: missing required text fields each get signup_error_required', () => {
  for (const field of ['firstName', 'lastName', 'companyName']) {
    const r = validateSignup({ ...validForm, [field]: '   ' });
    assert.equal(r.ok, false);
    assert.equal(r.errors[field], 'signup_error_required');
  }
});

test('validateSignup: email length cap', () => {
  const long = 'a'.repeat(245) + '@x.com'; // 251 chars OK
  assert.equal(validateSignup({ ...validForm, email: long }).ok, true);
  const tooLong = 'a'.repeat(250) + '@x.com'; // 256 chars FAIL
  const r = validateSignup({ ...validForm, email: tooLong });
  assert.equal(r.ok, false);
  assert.equal(r.errors.email, 'signup_error_invalid_email');
});

test('validateSignup: firstName/lastName length cap 100', () => {
  const r = validateSignup({ ...validForm, firstName: 'a'.repeat(101) });
  assert.equal(r.ok, false);
  assert.equal(r.errors.firstName, 'signup_error_required');
});

test('validateSignup: companyName length cap 255', () => {
  const r = validateSignup({ ...validForm, companyName: 'a'.repeat(256) });
  assert.equal(r.ok, false);
  assert.equal(r.errors.companyName, 'signup_error_required');
});

test('validateSignup: returns all errors at once (not just first)', () => {
  const r = validateSignup({ ...validForm, email: '', firstName: '', lastName: '' });
  assert.equal(r.ok, false);
  assert.equal(r.errors.email, 'signup_error_required');
  assert.equal(r.errors.firstName, 'signup_error_required');
  assert.equal(r.errors.lastName, 'signup_error_required');
});

test('validateSignup: optional fields can be empty', () => {
  const r = validateSignup({ ...validForm, industry: '', companySize: '', country: '' });
  assert.equal(r.ok, true);
});
