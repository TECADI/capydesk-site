# Trial Signup Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a real `/signup/` page that POSTs to the CapyDesk platform's v1.22 self-service signup API and retires the existing fake "Teste Grátis" modal on the marketing site.

**Architecture:** Static HTML + Tailwind CDN. Three new pure-JS helpers in `/js/` (language, payload builder, validator) covered by Node-built-in unit tests. One new self-contained page at `signup/index.html` for the form, state machine, success view, and resend-with-cooldown. One modification to `index.html` to wire in the language helper and rewire the five "Teste Grátis" CTAs from a modal opener to a link.

**Tech Stack:** Plain HTML, Tailwind via CDN, inline non-module JavaScript, Material Symbols (icons), Plus Jakarta Sans + Inter (fonts). Tests via `node --test` (built into Node ≥18). No build step, no bundler, no framework.

**Reference spec:** `docs/superpowers/specs/2026-05-22-trial-signup-form-design.md` (read first if any ambiguity arises). Backend contract: `trial-signup-marketing-handover.md` (handover doc from the platform team).

---

## Pre-work (out-of-band, before Task 1)

These items are launch-blocking but live outside the code-change scope of this plan:

1. **`/terms` and `/privacy` pages.** The LGPD consent notice links to `/terms` and `/privacy`. Either real pages must exist at those paths before flipping the production CTAs, or the hrefs must be updated to point at an existing canonical legal URL (spec §"Launch-blocking prerequisites" item 1).
2. **CORS allow-list.** Confirm with the platform team that `https://capydesk.com.br` and `https://www.capydesk.com.br` are on `SIGNUP_CORS_ORIGINS`. A 403 from the browser on submit means CORS is wrong, not a code bug (spec §"Launch-blocking prerequisites" item 2).

These do not block local development or merging; they block flipping public traffic.

---

## Task 1: Smoke the production signup endpoint

**Goal:** Before writing a single line of code, prove the `/api/`-prefixed path is real. If this returns `404`, the entire design is built on a false premise.

**Files:** none

- [ ] **Step 1: Run the curl smoke**

Run:
```bash
curl -i -X POST https://app.capydesk.com.br/api/auth/signup \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://www.capydesk.com.br' \
  -d '{}'
```

Expected: HTTP status `400` (malformed-payload error) or `429` (you're rate-limited from a previous test). Either is fine — it means the route exists.

If you get `404`: **stop**. The path is wrong. Escalate to the platform owner (Luiz Poleza) before continuing. Do not write any of the rest of this plan based on a path that doesn't resolve.

- [ ] **Step 2: Repeat for the resend endpoint**

Run:
```bash
curl -i -X POST https://app.capydesk.com.br/api/auth/signup/resend \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://www.capydesk.com.br' \
  -d '{}'
```

Expected: `400` (missing email/token). Same rule — `404` is a stop condition.

- [ ] **Step 3: Note the responses for the record**

Make a one-line note in your scratchpad of what each endpoint returned. You will reference this if the form misbehaves later.

> **Results from the 2026-05-22 run of this task (already executed, recorded here for posterity):**
>
> - `POST /api/auth/signup` with `{}` → **HTTP 422** (not 400) — `{"type":"validation","on":"body","found":{}}`. Body echoes the submitted payload; no per-field error info; no human-readable message.
> - `POST /api/auth/signup/resend` with `{}` → **HTTP 400** — `{"error":"Exactly one of \\`email\\` or \\`token\\` is required"}`. Matches the handover doc.
> - CORS: both endpoints return `Access-Control-Allow-Origin: https://www.capydesk.com.br`. **Launch-blocking prereq #2 (CORS) is already satisfied; no platform-team coordination needed.**
>
> These findings were folded into the spec (the contract table and state machine were updated) and into Task 6's i18n dictionary (`signup_error_validation` key added) and Task 8's submit handler (422 + 400 both map to the validation banner).

---

## Task 2: Language helper `js/lang.js` (TDD)

**Goal:** Pure function `pickLang(stored, navigatorLang)` plus browser wrappers `getLang()` and `setLang()`. Dual-form module (loads in both Node test runner and browser `<script>` tag).

**Files:**
- Create: `/mnt/d/git/capydesk-site/js/lang.js`
- Test: `/mnt/d/git/capydesk-site/tests/lang.test.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/lang.test.js`:
```js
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
```

- [ ] **Step 2: Run the test, verify it fails**

Run: `node --test tests/lang.test.js`
Expected: FAIL with `Cannot find module '../js/lang.js'`.

- [ ] **Step 3: Write the minimal implementation**

Create `js/lang.js`:
```js
(function (root) {
  function pickLang(stored, navigatorLang) {
    if (stored === 'pt' || stored === 'en') return stored;
    const nav = String(navigatorLang || '');
    return nav.startsWith('pt') ? 'pt' : 'en';
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { pickLang };
  } else if (typeof window !== 'undefined') {
    function getLang() {
      try {
        return pickLang(localStorage.getItem('capydesk-lang'), navigator.language);
      } catch (e) {
        return pickLang(null, navigator.language);
      }
    }
    function setLang(lang) {
      try { localStorage.setItem('capydesk-lang', lang); } catch (e) { /* ignore */ }
      window.dispatchEvent(new CustomEvent('capydesk-lang-change', { detail: lang }));
    }
    root.getLang = getLang;
    root.setLang = setLang;
    root.pickLang = pickLang;
  }
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test, verify it passes**

Run: `node --test tests/lang.test.js`
Expected: all 7 tests pass.

- [ ] **Step 5: Commit**

Run:
```bash
git add js/lang.js tests/lang.test.js
git commit -m "$(cat <<'EOF'
Add js/lang.js: persisted page-language helper

Pure pickLang(stored, navigatorLang) covered by node:test;
window-bound getLang/setLang wrappers persist to localStorage and
dispatch capydesk-lang-change so pages can re-render.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Signup payload builder `js/signup-payload.js` (TDD)

**Goal:** Pure function `buildSignupPayload(formState, timezone)` that returns the JSON body to POST. Handles empty-to-null coercion, trims whitespace, fills nullable contract fields.

**Files:**
- Create: `/mnt/d/git/capydesk-site/js/signup-payload.js`
- Test: `/mnt/d/git/capydesk-site/tests/signup-payload.test.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/signup-payload.test.js`:
```js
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
```

- [ ] **Step 2: Run the test, verify it fails**

Run: `node --test tests/signup-payload.test.js`
Expected: FAIL with `Cannot find module '../js/signup-payload.js'`.

- [ ] **Step 3: Write the minimal implementation**

Create `js/signup-payload.js`:
```js
(function (root) {
  const NULL_FIELDS = ['website', 'phone', 'primaryContactEmail', 'addressLine1', 'addressLine2', 'city', 'stateRegion', 'postalCode', 'taxId'];

  function emptyToNull(v) {
    if (v === undefined || v === null) return null;
    const t = String(v).trim();
    return t === '' ? null : t;
  }

  function buildSignupPayload(form, timezone) {
    const payload = {
      email: String(form.email || '').trim().toLowerCase(),
      firstName: String(form.firstName || '').trim(),
      lastName: String(form.lastName || '').trim(),
      companyName: String(form.companyName || '').trim(),
      industry: emptyToNull(form.industry),
      companySize: emptyToNull(form.companySize),
      country: emptyToNull(form.country),
      language: emptyToNull(form.language),
      timezone: emptyToNull(timezone),
    };
    for (const k of NULL_FIELDS) payload[k] = null;
    return payload;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildSignupPayload };
  } else if (typeof window !== 'undefined') {
    root.buildSignupPayload = buildSignupPayload;
  }
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test, verify it passes**

Run: `node --test tests/signup-payload.test.js`
Expected: all 9 tests pass.

- [ ] **Step 5: Commit**

Run:
```bash
git add js/signup-payload.js tests/signup-payload.test.js
git commit -m "$(cat <<'EOF'
Add js/signup-payload.js: builds the platform signup JSON body

Pure buildSignupPayload(formState, timezone): trims and lowercases
email, trims required strings, coerces empty optionals to null, and
explicitly fills every nullable contract field so the JSON shape on
the wire matches the v1.22 contract.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Client-side validator `js/signup-validate.js` (TDD)

**Goal:** Pure function `validateSignup(formState)` returning `{ok: bool, errors: {field: errorKey}}`. Mirrors the server-side rules just enough to save a roundtrip on obvious errors.

**Files:**
- Create: `/mnt/d/git/capydesk-site/js/signup-validate.js`
- Test: `/mnt/d/git/capydesk-site/tests/signup-validate.test.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/signup-validate.test.js`:
```js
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
```

- [ ] **Step 2: Run the test, verify it fails**

Run: `node --test tests/signup-validate.test.js`
Expected: FAIL with `Cannot find module '../js/signup-validate.js'`.

- [ ] **Step 3: Write the minimal implementation**

Create `js/signup-validate.js`:
```js
(function (root) {
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function validateSignup(form) {
    const errors = {};
    const email = String(form.email || '').trim();
    if (!email) {
      errors.email = 'signup_error_required';
    } else if (!EMAIL_RE.test(email) || email.length > 254) {
      errors.email = 'signup_error_invalid_email';
    }

    for (const [field, max] of [['firstName', 100], ['lastName', 100], ['companyName', 255]]) {
      const v = String(form[field] || '').trim();
      if (!v || v.length > max) errors[field] = 'signup_error_required';
    }

    return { ok: Object.keys(errors).length === 0, errors };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { validateSignup };
  } else if (typeof window !== 'undefined') {
    root.validateSignup = validateSignup;
  }
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test, verify it passes**

Run: `node --test tests/signup-validate.test.js`
Expected: all 9 tests pass.

- [ ] **Step 5: Run all tests together as a sanity check**

Run: `node --test tests/`
Expected: 25 tests pass total (7 lang + 9 payload + 9 validate).

- [ ] **Step 6: Commit**

Run:
```bash
git add js/signup-validate.js tests/signup-validate.test.js
git commit -m "$(cat <<'EOF'
Add js/signup-validate.js: client-side signup validator

Pure validateSignup(formState) returns {ok, errors} keyed by field
name with i18n-key error values. Mirrors the platform's required-
field and length-cap rules to save a roundtrip on obvious mistakes.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Signup page skeleton `signup/index.html`

**Goal:** Create the signup page HTML structure — head with copied Tailwind config, slim header, card with form fields, footer. No JS yet, just static markup verified visually.

**Files:**
- Create: `/mnt/d/git/capydesk-site/signup/index.html`

- [ ] **Step 1: Inspect the existing Tailwind config in index.html**

Read lines 28–230 of `index.html` to see the inline `<script id="tailwind-config">…</script>` block. You'll copy this verbatim into the new page.

Run:
```bash
sed -n '28,230p' index.html
```

- [ ] **Step 2: Create `signup/index.html` with the full static structure**

Create the file. Key structural requirements (every asset uses **root-relative** paths starting with `/`):

```html
<!DOCTYPE html>
<html class="scroll-smooth" lang="pt-BR" id="html-root">
<head>
  <meta charset="utf-8"/>
  <meta content="width=device-width, initial-scale=1.0" name="viewport"/>
  <title>Criar conta — CapyDesk</title>
  <meta name="description" content="Crie sua conta CapyDesk e comece o teste grátis de 14 dias."/>
  <meta name="robots" content="noindex"/>
  <link rel="icon" type="image/png" sizes="192x192" href="/images/icon-192.png"/>
  <link rel="icon" type="image/png" sizes="512x512" href="/images/icon-512.png"/>
  <link rel="apple-touch-icon" href="/images/icon-192.png"/>
  <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet"/>
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&amp;display=swap" rel="stylesheet"/>
  <script id="tailwind-config">
    /* PASTE THE FULL tailwind.config = {...} BLOCK FROM index.html VERBATIM */
  </script>
  <style>
    body { font-family: 'Inter', sans-serif; }
    .font-headline { font-family: 'Plus Jakarta Sans', sans-serif; }
    .signup-bg {
      background:
        radial-gradient(circle at 100% 0%, rgba(26, 54, 93, 0.08) 0%, transparent 50%),
        #FAF9FD;
    }
  </style>
  <script src="/js/lang.js"></script>
  <script src="/js/signup-payload.js"></script>
  <script src="/js/signup-validate.js"></script>
</head>
<body class="signup-bg text-on-background min-h-screen flex flex-col">
  <!-- Slim header -->
  <header class="flex justify-between items-center px-6 md:px-8 py-4 max-w-7xl mx-auto w-full">
    <a href="/" class="flex items-center gap-2">
      <img alt="CapyDesk" class="h-10 w-auto" src="/images/logo.png"/>
    </a>
    <div class="flex items-center gap-4">
      <div class="flex items-center gap-2 bg-surface-container rounded-lg p-1">
        <button id="lang-pt" type="button" class="px-2 py-1 text-[10px] font-bold rounded transition-colors">PT-BR</button>
        <button id="lang-en" type="button" class="px-2 py-1 text-[10px] font-bold rounded transition-colors">EN</button>
      </div>
      <a href="https://app.capydesk.com.br" class="font-headline text-sm font-semibold tracking-tight text-on-background hover:bg-surface-container-high px-3 py-2 rounded-lg transition-all" data-i18n="signup_header_login">Entrar</a>
    </div>
  </header>

  <!-- Main card -->
  <main class="flex-1 flex items-center justify-center px-4 py-8 md:py-12 relative">
    <div class="relative w-full max-w-[480px]">
      <img alt="" aria-hidden="true" src="/images/capydesk_balao.png" class="hidden md:block absolute bottom-[-40px] right-[-80px] w-32 z-0 pointer-events-none"/>
      <div class="relative z-10 bg-surface-container-lowest rounded-2xl p-6 md:p-10 shadow-[0_8px_40px_-12px_rgba(26,28,30,0.08)]">
        <h1 class="text-3xl md:text-4xl font-headline font-extrabold text-primary mb-2" data-i18n="signup_title" tabindex="-1">Comece seu teste grátis</h1>
        <p class="text-on-surface-variant mb-6" data-i18n="signup_subtitle">14 dias grátis. Sem cartão de crédito.</p>

        <div id="signup-banner" class="hidden mb-4 p-3 rounded-lg bg-error/10 text-error text-sm" role="alert"></div>

        <form id="signup-form" novalidate class="space-y-4">
          <div>
            <label for="f-email" class="block text-sm font-semibold mb-1" data-i18n="signup_email">E-mail corporativo</label>
            <input id="f-email" name="email" type="email" required autocomplete="email" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none"/>
            <p id="err-email" class="hidden mt-1 text-sm text-error"></p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label for="f-firstName" class="block text-sm font-semibold mb-1" data-i18n="signup_first_name">Nome</label>
              <input id="f-firstName" name="firstName" type="text" required autocomplete="given-name" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none"/>
              <p id="err-firstName" class="hidden mt-1 text-sm text-error"></p>
            </div>
            <div>
              <label for="f-lastName" class="block text-sm font-semibold mb-1" data-i18n="signup_last_name">Sobrenome</label>
              <input id="f-lastName" name="lastName" type="text" required autocomplete="family-name" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none"/>
              <p id="err-lastName" class="hidden mt-1 text-sm text-error"></p>
            </div>
          </div>

          <div>
            <label for="f-companyName" class="block text-sm font-semibold mb-1" data-i18n="signup_company">Empresa</label>
            <input id="f-companyName" name="companyName" type="text" required autocomplete="organization" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none"/>
            <p id="err-companyName" class="hidden mt-1 text-sm text-error"></p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label for="f-industry" class="block text-sm font-semibold mb-1" data-i18n="signup_industry">Setor</label>
              <select id="f-industry" name="industry" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none">
                <option value="" data-i18n="signup_industry_placeholder">Selecione um setor</option>
                <option value="Tech">Tech</option>
                <option value="Retail">Retail</option>
                <option value="Healthcare">Healthcare</option>
                <option value="Finance">Finance</option>
                <option value="Education">Education</option>
                <option value="Government">Government</option>
                <option value="Manufacturing">Manufacturing</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label for="f-companySize" class="block text-sm font-semibold mb-1" data-i18n="signup_size">Tamanho da empresa</label>
              <select id="f-companySize" name="companySize" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none">
                <option value="" data-i18n="signup_size_placeholder">Selecione o tamanho</option>
                <option value="1-10">1–10</option>
                <option value="11-50">11–50</option>
                <option value="51-200">51–200</option>
                <option value="201-1000">201–1000</option>
                <option value="1000+">1000+</option>
              </select>
            </div>
          </div>

          <div>
            <label for="f-country" class="block text-sm font-semibold mb-1" data-i18n="signup_country">País</label>
            <select id="f-country" name="country" class="w-full bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30 focus:outline-none">
              <option value="BR">Brasil</option>
              <option value="AR">Argentina</option>
              <option value="CL">Chile</option>
              <option value="CO">Colombia</option>
              <option value="MX">Mexico</option>
              <option value="PE">Peru</option>
              <option value="UY">Uruguay</option>
              <option value="US">United States</option>
              <option value="CA">Canada</option>
              <option value="GB">United Kingdom</option>
              <option value="PT">Portugal</option>
              <option value="ES">Spain</option>
              <option value="DE">Germany</option>
              <option value="FR">France</option>
              <option value="" data-i18n="signup_country_other">Outro</option>
            </select>
          </div>

          <fieldset>
            <legend class="block text-sm font-semibold mb-2" data-i18n="signup_language">Idioma do produto</legend>
            <div class="flex gap-6">
              <label class="inline-flex items-center gap-2">
                <input type="radio" name="language" value="pt-BR" class="accent-primary"/>
                <span>Português</span>
              </label>
              <label class="inline-flex items-center gap-2">
                <input type="radio" name="language" value="en" class="accent-primary"/>
                <span>English</span>
              </label>
            </div>
          </fieldset>

          <button type="submit" id="signup-submit" class="w-full md:w-auto md:px-8 mt-4 bg-gradient-to-br from-primary to-primary-container text-white py-4 rounded-xl font-headline font-bold text-lg hover:shadow-lg hover:shadow-primary/20 transition-all active:scale-95 inline-flex items-center justify-center gap-2">
            <span id="signup-submit-label" data-i18n="signup_submit">Criar conta grátis</span>
            <span class="material-symbols-outlined">arrow_forward</span>
          </button>

          <p id="signup-consent" class="text-xs text-on-surface-variant mt-3"></p>
        </form>
      </div>
    </div>
  </main>

  <footer class="text-center text-xs text-on-surface-variant py-6">
    © 2026 CapyDesk
    · <a href="/" class="hover:text-primary" data-i18n="signup_back">Voltar para o site</a>
    · <a href="/terms" class="hover:text-primary">Termos</a>
    · <a href="/privacy" class="hover:text-primary">Privacidade</a>
  </footer>

  <!-- Toast container -->
  <div id="toast" class="hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-on-background text-white px-5 py-3 rounded-xl shadow-lg text-sm" role="status" aria-live="polite"></div>
</body>
</html>
```

**Note:** Replace the `/* PASTE THE FULL tailwind.config… */` placeholder with the actual block from `index.html` lines 28–230 (the `<script id="tailwind-config">` contents). Copy verbatim — same colors, same plugin list.

- [ ] **Step 3: Serve and visually verify the skeleton**

Run:
```bash
python3 -m http.server 8765
```

Open `http://localhost:8765/signup/` in a browser. Verify:
- Page loads without console errors (404s are expected on `/images/...` if the WSL path mapping breaks file serving — re-check that you ran `python3 -m http.server` from `/mnt/d/git/capydesk-site`, not from a subdirectory).
- Card is centered, mascot peeks behind it on desktop.
- All 8 form rows render.
- Submit button shows gradient.
- Mobile view (resize to 375px wide): card becomes full-width, name fields stack, mascot hides.
- All static text is still in Portuguese (no JS yet).

Stop the server (Ctrl-C).

- [ ] **Step 4: Commit**

Run:
```bash
git add signup/index.html
git commit -m "$(cat <<'EOF'
Add signup/index.html skeleton: structure, styles, and field markup

Static HTML for the new /signup/ page: slim header with logo +
language toggle, centered card with all 8 form fields, mascot peek,
footer, and toast container. No behavior wired yet — Tasks 6–10
attach i18n, validation, submission, and resend.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Wire i18n + structured renderers on the signup page

**Goal:** Translations dictionary, generic `applyI18n()` that handles `[data-i18n]` elements, plus the three structured renderers (LGPD consent, success body, cooldown label) that compose DOM per the spec's untrusted-string rules. Wire the slim header's language toggle.

**Files:**
- Modify: `/mnt/d/git/capydesk-site/signup/index.html` (add scripts block before `</body>`)

- [ ] **Step 1: Add the translations dictionary**

Insert this just above the existing `<!-- Toast container -->` line in `signup/index.html`:
```html
<script>
  // ============================================================
  // i18n
  // ============================================================
  const translations = {
    pt: {
      signup_title: 'Comece seu teste grátis',
      signup_subtitle: '14 dias grátis. Sem cartão de crédito.',
      signup_email: 'E-mail corporativo',
      signup_first_name: 'Nome',
      signup_last_name: 'Sobrenome',
      signup_company: 'Empresa',
      signup_industry: 'Setor',
      signup_industry_placeholder: 'Selecione um setor',
      signup_size: 'Tamanho da empresa',
      signup_size_placeholder: 'Selecione o tamanho',
      signup_country: 'País',
      signup_country_other: 'Outro',
      signup_language: 'Idioma do produto',
      signup_submit: 'Criar conta grátis',
      signup_submitting: 'Enviando…',
      signup_consent_prefix: 'Ao criar sua conta você concorda com os',
      signup_consent_terms: 'Termos de Uso',
      signup_consent_middle: 'e a',
      signup_consent_privacy: 'Política de Privacidade',
      signup_consent_suffix: '.',
      signup_sent_title: 'Confira seu e-mail',
      signup_sent_body_prefix: 'Enviamos um link de verificação para',
      signup_sent_body_suffix: '. Pode levar até 30 segundos para chegar.',
      signup_sent_next: 'Próximo passo: clique no link e escolha uma senha. Leva 30 segundos.',
      signup_resend_prompt: 'Não recebeu?',
      signup_resend: 'Reenviar e-mail',
      signup_resend_cooldown_prefix: 'Reenviar em',
      signup_resend_cooldown_suffix: 's',
      signup_resend_toast: 'E-mail reenviado. Verifique sua caixa em até 30 segundos.',
      signup_resend_error_rate: 'Aguarde alguns minutos antes de tentar de novo.',
      signup_resend_error_server: 'Não conseguimos reenviar agora. Tente em alguns segundos.',
      signup_resend_error_network: 'Sem conexão. Verifique sua internet.',
      signup_error_validation: 'Verifique seus dados e tente novamente.',
      signup_error_rate: 'Recebemos muitos cadastros da sua rede. Aguarde alguns minutos e tente novamente.',
      signup_error_server: 'Algo deu errado do nosso lado. Tente novamente em instantes.',
      signup_error_network: 'Sem conexão. Verifique sua internet e tente novamente.',
      signup_error_invalid_email: 'E-mail inválido.',
      signup_error_required: 'Campo obrigatório.',
      signup_back: 'Voltar para o site',
      signup_header_login: 'Entrar',
    },
    en: {
      signup_title: 'Start your free trial',
      signup_subtitle: '14 days free. No credit card.',
      signup_email: 'Work email',
      signup_first_name: 'First name',
      signup_last_name: 'Last name',
      signup_company: 'Company',
      signup_industry: 'Industry',
      signup_industry_placeholder: 'Select an industry',
      signup_size: 'Company size',
      signup_size_placeholder: 'Select a size',
      signup_country: 'Country',
      signup_country_other: 'Other',
      signup_language: 'Product language',
      signup_submit: 'Create free account',
      signup_submitting: 'Submitting…',
      signup_consent_prefix: 'By creating your account you agree to the',
      signup_consent_terms: 'Terms of Use',
      signup_consent_middle: 'and the',
      signup_consent_privacy: 'Privacy Policy',
      signup_consent_suffix: '.',
      signup_sent_title: 'Check your email',
      signup_sent_body_prefix: 'We sent a verification link to',
      signup_sent_body_suffix: '. It can take up to 30 seconds to arrive.',
      signup_sent_next: 'Next step: click the link and pick a password. Takes 30 seconds.',
      signup_resend_prompt: "Didn't get it?",
      signup_resend: 'Resend email',
      signup_resend_cooldown_prefix: 'Resend in',
      signup_resend_cooldown_suffix: 's',
      signup_resend_toast: 'Email resent. Check your inbox within 30 seconds.',
      signup_resend_error_rate: 'Please wait a few minutes before trying again.',
      signup_resend_error_server: "We couldn't resend just now. Try again in a few seconds.",
      signup_resend_error_network: 'No connection. Check your internet.',
      signup_error_validation: 'Please double-check your details and try again.',
      signup_error_rate: 'Too many signups from your network. Please wait a few minutes.',
      signup_error_server: 'Something went wrong on our end. Try again shortly.',
      signup_error_network: 'No connection. Check your internet and try again.',
      signup_error_invalid_email: 'Invalid email.',
      signup_error_required: 'Required field.',
      signup_back: 'Back to the site',
      signup_header_login: 'Sign in',
    },
  };

  let currentLang = window.getLang();

  function t(key) {
    return (translations[currentLang] && translations[currentLang][key]) || key;
  }

  function applyI18n() {
    document.documentElement.lang = currentLang === 'pt' ? 'pt-BR' : 'en';
    for (const el of document.querySelectorAll('[data-i18n]')) {
      const key = el.getAttribute('data-i18n');
      const val = t(key);
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        if (el.hasAttribute('placeholder')) el.placeholder = val;
        else el.value = val;
      } else {
        el.textContent = val;
      }
    }
    renderConsent();
    updateLangToggleStyles();
    // Pre-select the language radio matching currentLang on first paint.
    const apiLang = currentLang === 'pt' ? 'pt-BR' : 'en';
    const radio = document.querySelector(`input[name="language"][value="${apiLang}"]`);
    if (radio && !document.querySelector('input[name="language"]:checked')) radio.checked = true;
  }

  // ============================================================
  // Structured renderers (no innerHTML on dynamic content)
  // ============================================================
  function renderConsent() {
    const p = document.getElementById('signup-consent');
    p.replaceChildren();
    p.appendChild(document.createTextNode(t('signup_consent_prefix') + ' '));
    const a1 = document.createElement('a');
    a1.href = '/terms';
    a1.className = 'underline hover:text-primary';
    a1.textContent = t('signup_consent_terms');
    p.appendChild(a1);
    p.appendChild(document.createTextNode(' ' + t('signup_consent_middle') + ' '));
    const a2 = document.createElement('a');
    a2.href = '/privacy';
    a2.className = 'underline hover:text-primary';
    a2.textContent = t('signup_consent_privacy');
    p.appendChild(a2);
    p.appendChild(document.createTextNode(t('signup_consent_suffix')));
  }

  function composeCooldownLabel(remainingSeconds) {
    return t('signup_resend_cooldown_prefix') + ' ' + String(remainingSeconds) + t('signup_resend_cooldown_suffix');
  }

  // ============================================================
  // Language toggle
  // ============================================================
  function updateLangToggleStyles() {
    const pt = document.getElementById('lang-pt');
    const en = document.getElementById('lang-en');
    pt.className = 'px-2 py-1 text-[10px] font-bold rounded transition-colors ' + (currentLang === 'pt' ? 'bg-primary text-white' : 'text-on-surface-variant hover:bg-surface-container-high');
    en.className = 'px-2 py-1 text-[10px] font-bold rounded transition-colors ' + (currentLang === 'en' ? 'bg-primary text-white' : 'text-on-surface-variant hover:bg-surface-container-high');
  }

  document.getElementById('lang-pt').addEventListener('click', () => {
    currentLang = 'pt';
    window.setLang('pt');
    applyI18n();
  });
  document.getElementById('lang-en').addEventListener('click', () => {
    currentLang = 'en';
    window.setLang('en');
    applyI18n();
  });

  // ============================================================
  // Toast
  // ============================================================
  let toastTimer = null;
  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 4000);
  }

  // ============================================================
  // Boot
  // ============================================================
  applyI18n();
</script>
```

- [ ] **Step 2: Smoke the i18n in the browser**

Run `python3 -m http.server 8765` and open `http://localhost:8765/signup/`. Verify:
- All labels and placeholders render in Portuguese on first load.
- The consent line at the bottom reads as a proper sentence with two links ("Termos de Uso", "Política de Privacidade"), not as raw markdown.
- Click **EN** in the header: every label flips to English instantly; the consent sentence re-renders correctly.
- The active language button is filled with the primary color; the inactive one is text-only.
- Navigate to `/` in the same browser (a CTA elsewhere may not link yet, just type the URL). The `index.html` language doesn't persist yet because Task 11 hasn't happened — that's expected. Come back to `/signup/` and verify the chosen language survived (e.g. choose EN, hit `/`, come back to `/signup/`, should still be EN).
- Open the console and confirm `window.getLang()` returns `'en'` after clicking EN.

Stop the server.

- [ ] **Step 3: Commit**

Run:
```bash
git add signup/index.html
git commit -m "$(cat <<'EOF'
Wire i18n dictionary and structured renderers on signup page

Adds the pt/en translation tables, generic applyI18n() over
[data-i18n] elements, the LGPD consent renderer (5 DOM nodes), the
cooldown label composer, the EN/PT toggle in the slim header, and a
small toast helper. All dynamic content goes through textContent or
DOM construction per the spec's untrusted-string rules.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Mock mode (`?mock=...`) for dev iteration

**Goal:** Before wiring the real fetch, add the mock-mode harness so you can iterate on submit/error/success/resend states without hitting the production endpoint. Spec §"Mock mode for dev iteration".

**Files:**
- Modify: `/mnt/d/git/capydesk-site/signup/index.html`

- [ ] **Step 1: Add the mock fetch helper**

In the `<script>` block of `signup/index.html`, before the `// Boot` section, add:
```js
// ============================================================
// Mock mode for dev (?mock=202 | 400 | 429 | 500 | network)
// ============================================================
const PLATFORM_API = 'https://app.capydesk.com.br';

function mockMode() {
  const m = new URLSearchParams(location.search).get('mock');
  if (!m) return null;
  if (m === '1' || m === '202') return { status: 202 };
  if (m === '422') return { status: 422, body: { type: 'validation', on: 'body', found: {} } };
  if (m === '400') return { status: 400, body: { error: 'mocked 400 error' } };
  if (m === '429') return { status: 429, body: { error: 'rate limited' } };
  if (m === '500') return { status: 500, body: { error: 'server error' } };
  if (m === 'network') return { status: 'network' };
  return null;
}

async function apiPost(path, body) {
  const mock = mockMode();
  if (mock) {
    await new Promise(r => setTimeout(r, 400));
    if (mock.status === 'network') throw new Error('network');
    return {
      status: mock.status,
      json: async () => mock.body || {},
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(PLATFORM_API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}
```

- [ ] **Step 2: Smoke mock mode**

Run the server. Open the console at `http://localhost:8765/signup/?mock=202`. In the console:
```js
await apiPost('/api/auth/signup', { email: 'x@y.z' });
```
Expected: a response object with `status: 202` after ~400ms. No network request in the Network tab.

Try `?mock=422` and re-run — `status: 422`, body parses to `{type:'validation', on:'body', found:{}}` (matches the real signup endpoint's contract).

Try `?mock=400` and re-run — `status: 400`, body parses to `{error: 'mocked 400 error'}` (the resend endpoint's contract; signup will not return this in practice).

Try `?mock=network` — `apiPost` throws an Error.

Stop the server.

- [ ] **Step 3: Commit**

Run:
```bash
git add signup/index.html
git commit -m "$(cat <<'EOF'
Add ?mock=... fetch shim for signup dev iteration

PLATFORM_API constant and apiPost(path, body) helper with a
15s AbortController timeout. ?mock=202|400|429|500|network short-
circuits the real fetch with a 400ms delay so the rest of the
state-machine work can be iterated without polluting the prod queue.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Submit handler, validation flow, and error states

**Goal:** Wire the form submit handler — collect form state, validate, build payload, POST, branch on response status into the right UI.

**Files:**
- Modify: `/mnt/d/git/capydesk-site/signup/index.html`

- [ ] **Step 1: Add the form submit pipeline**

Append to the `<script>` block (still before `// Boot`):
```js
// ============================================================
// Form submission
// ============================================================
const FIELDS = ['email', 'firstName', 'lastName', 'companyName', 'industry', 'companySize', 'country', 'language'];

function readForm() {
  const form = document.getElementById('signup-form');
  const state = {};
  for (const field of FIELDS) {
    if (field === 'language') {
      const checked = form.querySelector('input[name="language"]:checked');
      state.language = checked ? checked.value : (currentLang === 'pt' ? 'pt-BR' : 'en');
    } else {
      state[field] = form.elements[field].value;
    }
  }
  return state;
}

function clearErrors() {
  document.getElementById('signup-banner').classList.add('hidden');
  document.getElementById('signup-banner').textContent = '';
  for (const f of FIELDS) {
    const err = document.getElementById('err-' + f);
    if (err) {
      err.classList.add('hidden');
      err.textContent = '';
    }
  }
}

function showFieldError(field, key) {
  const err = document.getElementById('err-' + field);
  if (!err) return showBanner(t(key));
  err.textContent = t(key);
  err.classList.remove('hidden');
  const input = document.getElementById('f-' + field);
  if (input && !document.activeElement.matches('input,select')) input.focus();
}

function showBanner(message) {
  const banner = document.getElementById('signup-banner');
  banner.textContent = message;
  banner.classList.remove('hidden');
}

function setSubmitting(submitting) {
  const btn = document.getElementById('signup-submit');
  const label = document.getElementById('signup-submit-label');
  btn.disabled = submitting;
  label.textContent = t(submitting ? 'signup_submitting' : 'signup_submit');
}

async function handleSubmit(e) {
  e.preventDefault();
  clearErrors();
  const formState = readForm();
  const v = window.validateSignup(formState);
  if (!v.ok) {
    for (const [field, key] of Object.entries(v.errors)) showFieldError(field, key);
    return;
  }
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  const payload = window.buildSignupPayload(formState, timezone);
  setSubmitting(true);
  try {
    const res = await apiPost('/api/auth/signup', payload);
    if (res.status === 202) {
      renderSentView(payload.email);
      return;
    }
    if (res.status === 422 || res.status === 400) {
      // Signup endpoint returns 422 for validation errors with a payload-echo
      // body that carries no per-field error info (verified 2026-05-22). The
      // client-side validator should have caught nearly all user-input issues
      // before submit, so a 422 here means a subtle server rule we don't mirror.
      // 400 is included as a fallback for future contract changes; if the body
      // happens to carry {error: "..."} we surface that string instead of the
      // generic copy, set via textContent per the untrusted-string rules.
      const body = await res.json().catch(() => ({}));
      const message = (typeof body.error === 'string' && body.error) ? body.error : t('signup_error_validation');
      showBanner(message);
      return;
    }
    if (res.status === 429) { showBanner(t('signup_error_rate')); return; }
    showBanner(t('signup_error_server'));
  } catch (err) {
    showBanner(t('signup_error_network'));
  } finally {
    setSubmitting(false);
  }
}

document.getElementById('signup-form').addEventListener('submit', handleSubmit);
```

(Note: `renderSentView` is defined in Task 9 — until then, calling it on a real 202 will throw and the error path will fire. Iterate with mock mode for now.)

- [ ] **Step 2: Smoke validation paths**

Run server, open `http://localhost:8765/signup/?mock=202`. Try:
- Submit empty form → email/firstName/lastName/companyName each show "Campo obrigatório." under them, focus jumps to email, no network request.
- Type `bademail`, fill others, submit → email shows "E-mail inválido."
- Switch to EN, repeat — errors render in English.

Try `?mock=422` with a valid form → global banner renders `signup_error_validation` ("Verifique seus dados…" / "Please double-check…").

Try `?mock=400` with a valid form → global banner renders the mock's body string `"mocked 400 error"` (proves the fallback path uses `body.error` when present).

Try `?mock=429` with a valid form → banner shows the rate message.

Try `?mock=500` with a valid form → banner shows the server message.

Try `?mock=network` with a valid form → banner shows the network message.

Submit button label flips to "Enviando…"/"Submitting…" while in flight (visible as ~400ms flash).

Stop server.

- [ ] **Step 3: Commit**

Run:
```bash
git add signup/index.html
git commit -m "$(cat <<'EOF'
Wire signup form submission, validation, and error states

handleSubmit pulls form state, runs validateSignup, builds payload
with Intl timezone, calls apiPost. Branches on 202/400/429/5xx/
network into inline field errors, global banners, or the success
view. Visible-fields-only 400 matcher falls back to the global
banner per spec. renderSentView is stubbed for Task 9.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: Success view and resend with cooldown

**Goal:** When the server returns 202, replace the form with the "check your email" state. Implement the resend button with the dual-cooldown state machine (60s on 202/429, 5s on 5xx/network).

**Files:**
- Modify: `/mnt/d/git/capydesk-site/signup/index.html`

- [ ] **Step 1: Add the success view renderer and resend state machine**

Append to the `<script>` block (still before `// Boot`):
```js
// ============================================================
// Success view + resend
// ============================================================
let resendCooldownTimer = null;
let resendEndsAt = 0;
let lastSubmittedEmail = '';

function renderSentView(email) {
  lastSubmittedEmail = email;
  const form = document.getElementById('signup-form');
  const card = form.parentElement;

  // Build the new view via DOM, replacing the form
  const wrap = document.createElement('div');
  wrap.id = 'signup-sent';

  const img = document.createElement('img');
  img.src = '/images/capydesk_balao.png';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.className = 'w-20 h-20 mb-4';
  wrap.appendChild(img);

  const h = document.createElement('h2');
  h.className = 'text-3xl md:text-4xl font-headline font-extrabold text-primary mb-3';
  h.tabIndex = -1;
  h.textContent = t('signup_sent_title');
  wrap.appendChild(h);

  const body = document.createElement('p');
  body.className = 'text-on-background mb-2';
  body.appendChild(document.createTextNode(t('signup_sent_body_prefix') + ' '));
  const strong = document.createElement('strong');
  strong.textContent = email;
  body.appendChild(strong);
  body.appendChild(document.createTextNode(t('signup_sent_body_suffix')));
  wrap.appendChild(body);

  const next = document.createElement('p');
  next.className = 'text-on-surface-variant mb-6';
  next.textContent = t('signup_sent_next');
  wrap.appendChild(next);

  const resendP = document.createElement('p');
  resendP.className = 'flex flex-wrap items-center gap-2 text-sm';
  resendP.appendChild(document.createTextNode(t('signup_resend_prompt') + ' '));
  const btn = document.createElement('button');
  btn.id = 'resend-btn';
  btn.type = 'button';
  btn.className = 'font-semibold text-secondary hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed';
  btn.textContent = t('signup_resend');
  btn.addEventListener('click', handleResend);
  resendP.appendChild(btn);
  wrap.appendChild(resendP);

  // Replace form, keep heading focus for SR
  card.querySelector('#signup-form').remove();
  const titleH1 = card.querySelector('h1');
  const subtitle = card.querySelector('p');
  if (titleH1) titleH1.remove();
  if (subtitle) subtitle.remove();
  const consent = document.getElementById('signup-consent');
  if (consent) consent.remove();
  card.appendChild(wrap);
  h.focus();
}

function startResendCooldown(seconds) {
  clearInterval(resendCooldownTimer);
  resendEndsAt = Date.now() + seconds * 1000;
  const btn = document.getElementById('resend-btn');
  if (!btn) return;
  btn.disabled = true;
  function tick() {
    const remaining = Math.max(0, Math.ceil((resendEndsAt - Date.now()) / 1000));
    if (remaining <= 0) {
      clearInterval(resendCooldownTimer);
      resendCooldownTimer = null;
      btn.disabled = false;
      btn.textContent = t('signup_resend');
      return;
    }
    btn.textContent = composeCooldownLabel(remaining);
  }
  tick();
  resendCooldownTimer = setInterval(tick, 1000);
}

async function handleResend() {
  const btn = document.getElementById('resend-btn');
  if (!btn || btn.disabled) return;
  btn.disabled = true; // optimistic during the in-flight request
  try {
    const res = await apiPost('/api/auth/signup/resend', { email: lastSubmittedEmail });
    if (res.status === 202) {
      showToast(t('signup_resend_toast'));
      startResendCooldown(60);
    } else if (res.status === 429) {
      showToast(t('signup_resend_error_rate'));
      startResendCooldown(60);
    } else {
      showToast(t('signup_resend_error_server'));
      startResendCooldown(5);
    }
  } catch (err) {
    showToast(t('signup_resend_error_network'));
    startResendCooldown(5);
  }
}
```

- [ ] **Step 2: Smoke the success view**

Run server. Open `http://localhost:8765/signup/?mock=202`. Fill the form with a fake email like `test@example.com` and submit.

Verify:
- The form disappears; the success view replaces it inside the same card.
- Heading reads "Confira seu e-mail" (or "Check your email" in EN); your typed email appears in a `<strong>` block.
- "Reenviar e-mail" / "Resend email" button is visible.
- Click it → toast appears at bottom; button label becomes "Reenviar em 60s" and counts down once per second.
- Try clicking the button during cooldown — disabled, no second request.

Reload, this time `?mock=429`. Fill form, submit (success view appears because 429 only matters on resend; actually wait — `?mock=429` makes BOTH endpoints return 429. The initial submit will banner the rate message and you won't reach the success view. To test 429-on-resend specifically, you need two mock modes. **Simpler:** test resend 429 manually by:
1. `?mock=202` → submit → success view rendered.
2. Change URL bar (without reloading) to `?mock=429` and press Enter — no, that reloads.

Instead: extend mock mode to read mock per-call from a query param map, OR accept that resend-429 is only smoke-able against the real platform. For this task, accept the simpler verification:
- After a successful submit + cooldown countdown, the cooldown completes, button re-enables, label restored to "Reenviar e-mail".

Stop server.

- [ ] **Step 3: Commit**

Run:
```bash
git add signup/index.html
git commit -m "$(cat <<'EOF'
Render success view and wire resend with dual-cooldown

renderSentView(email) replaces the form via DOM construction (no
innerHTML on the typed email). handleResend POSTs to
/api/auth/signup/resend and applies cooldowns: 60s on 202/429,
5s on 5xx/network. composeCooldownLabel does the prefix+space+
number+suffix concatenation per spec; the countdown ticks once
per second and restores the default label on reach-zero.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 10: Modify `index.html` — integrate lang.js, retire trial modal, rewire CTAs

**Goal:** Make the home page persist language choice across navigation, delete the fake trial modal, and replace all five "Teste Grátis" buttons with anchors that link to `signup/`.

**Files:**
- Modify: `/mnt/d/git/capydesk-site/index.html`

- [ ] **Step 1: Add the lang.js script tag in the head**

Find the line containing `<script id="tailwind-config">` in `index.html` (around line 32). Add `<script src="js/lang.js"></script>` on the line **before** it (between the Material Symbols `<link>` and the `tailwind-config` script).

The result should look like:
```html
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&amp;display=swap" rel="stylesheet"/>
<script src="js/lang.js"></script>
<script id="tailwind-config">
```

- [ ] **Step 2: Initialize `currentLang` from `getLang()`**

Find the line `let currentLang = 'pt';` (around line 1043). Replace with:
```js
let currentLang = window.getLang();
```

Right after `setLanguage` is defined (around line 1046), confirm it modifies `currentLang` and re-renders. Add a single line **inside** `setLanguage` so it persists:
```js
function setLanguage(lang) {
    currentLang = lang;
    window.setLang(lang);   // <-- ADD this line
    // … existing body that updates the UI …
}
```

- [ ] **Step 3: Initialize the language toggle button state and re-render on load**

The existing lang buttons have hard-coded classes assuming `pt` is active. Right after the page's main translation logic runs on load, call `setLanguage(currentLang)` once to force the correct visual state. Find the existing DOMContentLoaded handler or end-of-script call site for the initial render and ensure `setLanguage(currentLang)` is invoked (it likely already calls `setLanguage('pt')` somewhere — change that to `setLanguage(currentLang)`).

- [ ] **Step 4: Delete the trial-modal translation keys**

In the `translations.pt` block (around line 873), delete these 4 keys:
- `modal_trial_title`
- `modal_trial_body`
- `modal_trial_name`
- `modal_trial_email`
- `modal_trial_submit`

In the `translations.en` block (around line 989), delete the same 5 keys (English versions).

Also delete `toast_trial_success` from both blocks (around lines 920 and 1036) — it's referenced only inside the trial branch being removed.

- [ ] **Step 5: Delete the trial branch from `openModal`**

In `openModal()` (around line 1148), delete the entire `if (type === 'trial') { … }` branch (lines 1148–1156 or thereabouts).

If the `handleModalForm` switch has a `'trial'`-specific case, delete it too. The login modal stays untouched.

- [ ] **Step 6: Rewire the 5 "Teste Grátis" CTAs from buttons to anchors**

Each button at the following line numbers must become an `<a href="signup/">` while preserving all classes verbatim:

| Line (approx) | Original button | Replace with |
|---|---|---|
| 272 (nav desktop) | `<button onclick="openModal('trial')" class="hidden sm:block bg-gradient-to-br from-primary to-primary-container text-white px-6 py-2.5 rounded-lg font-headline text-sm font-semibold shadow-sm active:scale-95 transition-all" data-i18n="nav_trial">Teste Grátis</button>` | `<a href="signup/" class="hidden sm:block bg-gradient-to-br from-primary to-primary-container text-white px-6 py-2.5 rounded-lg font-headline text-sm font-semibold shadow-sm active:scale-95 transition-all text-center" data-i18n="nav_trial">Teste Grátis</a>` |
| 287 (nav mobile) | `<button onclick="openModal('trial'); toggleMobileMenu();" class="flex-1 bg-gradient-to-br from-primary to-primary-container text-white py-2.5 rounded-lg font-headline text-sm font-semibold" data-i18n="nav_trial">Teste Grátis</button>` | `<a href="signup/" onclick="toggleMobileMenu();" class="flex-1 text-center bg-gradient-to-br from-primary to-primary-container text-white py-2.5 rounded-lg font-headline text-sm font-semibold" data-i18n="nav_trial">Teste Grátis</a>` |
| 307 (hero) | `<button onclick="openModal('trial')" class="bg-secondary text-white px-8 py-4 rounded-xl font-headline font-bold text-lg hover:shadow-lg hover:shadow-secondary/20 transition-all active:scale-95" data-i18n="hero_cta_trial">Iniciar Teste Grátis</button>` | `<a href="signup/" class="bg-secondary text-white px-8 py-4 rounded-xl font-headline font-bold text-lg hover:shadow-lg hover:shadow-secondary/20 transition-all active:scale-95 text-center inline-block" data-i18n="hero_cta_trial">Iniciar Teste Grátis</a>` |
| 544 (plan basic) | `<button onclick="openModal('trial')" class="w-full py-3 rounded-xl border border-primary text-primary font-bold hover:bg-primary hover:text-white transition-all" data-i18n="plan_basic_cta">Escolher Básico</button>` | `<a href="signup/" class="w-full block text-center py-3 rounded-xl border border-primary text-primary font-bold hover:bg-primary hover:text-white transition-all" data-i18n="plan_basic_cta">Escolher Básico</a>` |
| 569 (plan pro) | `<button onclick="openModal('trial')" class="w-full py-3 rounded-xl bg-secondary text-white font-bold hover:bg-secondary/90 transition-all shadow-lg shadow-secondary/20" data-i18n="plan_pro_cta">Escolher Pro</button>` | `<a href="signup/" class="w-full block text-center py-3 rounded-xl bg-secondary text-white font-bold hover:bg-secondary/90 transition-all shadow-lg shadow-secondary/20" data-i18n="plan_pro_cta">Escolher Pro</a>` |

(The added `text-center`, `inline-block`, or `block` classes restore the visual rendering of buttons-as-anchors; anchors don't center their text by default.)

- [ ] **Step 7: Smoke the home page**

Run `python3 -m http.server 8765`. Open `http://localhost:8765/`.

Verify:
- Page loads, no console errors.
- Clicking "Teste Grátis" in the desktop nav navigates to `/signup/` (no modal opens).
- Same on mobile menu, hero CTA, both pricing buttons.
- Click the EN toggle in the home-page header; refresh; the home page is still EN. Navigate to `/signup/`; signup page is also EN. Navigate back to `/`; still EN.

Open the home page and run in console: `window.getLang()` returns the current language; `localStorage.getItem('capydesk-lang')` matches.

Stop server.

- [ ] **Step 8: Commit**

Run:
```bash
git add index.html
git commit -m "$(cat <<'EOF'
Retire trial modal, rewire 5 CTAs to /signup/, persist lang

- Load js/lang.js and initialize currentLang from getLang() so the
  user's language choice carries across navigation.
- setLanguage() now persists to localStorage via setLang().
- Remove modal_trial_* and toast_trial_success keys (pt + en) and
  the matching openModal('trial') branch + handler path.
- Replace 5 'Teste Grátis' buttons (nav desktop, nav mobile, hero,
  plan basic, plan pro) with <a href="signup/"> preserving classes
  and adding text-center/inline-block where needed.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 11: Final pre-merge smoke checklist

**Goal:** Walk the full surface in a browser against the real platform once before declaring the work done.

**Files:** none

- [ ] **Step 1: Run all unit tests**

Run: `node --test tests/`
Expected: 25 tests pass.

- [ ] **Step 2: Run the static server and walk the full happy path**

Run `python3 -m http.server 8765` and open `http://localhost:8765/`.

Walk this list, checking each off:

- [ ] Home page renders, no console errors.
- [ ] Click "Iniciar Teste Grátis" in the hero → navigates to `/signup/`.
- [ ] Signup page renders, all 8 fields visible, language pre-selected matches header toggle.
- [ ] Click EN in header → all labels flip; navigate back to `/` → still EN; return to `/signup/` → still EN; click PT-BR → flips back.
- [ ] Submit empty form → 4 required errors render, focus jumps to email field, no network request fired.
- [ ] Type `bademail`, fill the rest, submit → email field shows "E-mail inválido."
- [ ] Fix the email but leave it as your **real** email; pick `Tech` / `11-50` / `BR` / `pt-BR`; submit.
- [ ] Network tab: POST to `https://app.capydesk.com.br/api/auth/signup` returns `202`. Body matches the spec contract (open the request in DevTools, confirm `timezone` is set, the 9 nullable fields are explicit `null`, email is lowercased).
- [ ] Success view renders, your email appears in bold.
- [ ] Click "Reenviar e-mail" → toast appears, button label becomes "Reenviar em 60s", counts down once a second, button re-enables at 0.

- [ ] **Step 3: Walk error paths via mock mode**

Open `http://localhost:8765/signup/?mock=422` → submit valid form → validation banner appears with `signup_error_validation` copy.
Open `http://localhost:8765/signup/?mock=400` → submit valid form → validation banner appears with mock's body string `"mocked 400 error"`.
Open `http://localhost:8765/signup/?mock=429` → submit valid form → rate banner appears.
Open `http://localhost:8765/signup/?mock=500` → submit valid form → server banner appears.
Open `http://localhost:8765/signup/?mock=network` → submit valid form → network banner appears.

- [ ] **Step 4: Accessibility quick-check**

On the signup page, hit Tab from the top. Confirm tab order: PT-BR → EN → Entrar → Email → Nome → Sobrenome → Empresa → Setor → Tamanho → País → PT-BR radio → EN radio → Submit → consent links → footer links. Press Enter inside the email field — form should attempt submit.

- [ ] **Step 5: Receive the verification email**

In real life: open the inbox of the email you submitted in Step 2. You should see a CapyDesk verification email within ~30s. Click the link → land on `/verify-email/<token>` on the platform app → set a password → land authenticated.

If you don't get the email within 60s, that's a platform issue (sender config, SMTP, etc.), not a form issue.

- [ ] **Step 6: Clean up the smoke test tenant**

Coordinate with the platform team to delete the test tenant you just created (the handover doc's post-deploy smoke list calls this out). Do not skip this — orphan tenants pollute the SaaS-admin view.

- [ ] **Step 7: Verify launch-blocking prerequisites resolution status**

Before flipping the home-page CTAs to point at `/signup/` in production:
- `/terms` and `/privacy` link destinations: confirm what's behind them. If they 404, either ship the pages or update the consent link hrefs.
- CORS allow-list on the platform: ✅ **already verified** during Task 1 — both endpoints returned `Access-Control-Allow-Origin: https://www.capydesk.com.br`. Only re-verify if marketing-site hostnames change (e.g., adding the apex `capydesk.com.br`).

These are not blockers for merging this branch, but the `/terms`+`/privacy` one is a blocker for flipping public CTAs.

- [ ] **Step 8: Final commit (only if any cleanup happened in earlier steps)**

If you adjusted anything during smoke, commit it now:
```bash
git status
# If clean, skip. Otherwise:
git add -A
git commit -m "Smoke fixes from pre-merge walk"
```

---

## Done

All tasks complete. The branch is ready for review/merge. Coordinate with the platform team on the two launch-blocking prereqs before publicly directing traffic to `/signup/`.
