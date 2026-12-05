const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Page registry: sitemap.xml <loc> entries, plus signup (noindex, so not in the sitemap).
function sitemapPages() {
  const xml = read('sitemap.xml');
  const pages = [];
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    let p = new URL(m[1]).pathname;
    if (p.endsWith('/')) p += 'index.html';
    pages.push(p.replace(/^\//, ''));
  }
  return pages;
}
const PAGES = [...new Set([...sitemapPages(), 'signup/index.html'])];

// [label, regex]. Plan names are case-sensitive with word boundaries; the rest are case-insensitive.
const FORBIDDEN = [
  ['plan name', /\b(Grátis|Essencial|Profissional|Empresa|Básico|Pro|Enterprise)\b/],
  ['price', /(R\$|US\$|\$)\s*\d/i],
  ['trial day count', /\b\d+[\s-]*(dias|days?)\b[^.<]{0,30}(gr[aá]tis|free|teste|trial)|(gr[aá]tis|free|trial|teste)[^.<]{0,30}\b\d+[\s-]*(dias|days?)\b|\b14[\s-]*(dias|days?)\b/i],
  ['omnichannel', /omni-?channel|omnicanal/i],
  ['Microsoft Teams / Slack', /microsoft\s+teams|teams\s*\/\s*slack|\bslack\b/i],
  ['e-mail-to-ticket', /e-?mail[\s-]to[\s-]ticket|e-?mail\s+(para|em)\s+chamado/i],
  ['AI routing/prioritization', /\b(ai|ia|intelig[eê]ncia artificial)\b[^.<]{0,40}(rout|rote|priori)/i],
  ['push notifications', /push\s+notification|notifica[cç][õo]es?\s+push/i],
  ['offline mode', /offline/i],
  ['depreciation', /deprecia|depreciation/i],
  ['software/license inventory', /invent[aá]rio\s+de\s+(software|licen)|(software|license)\s+inventory/i],
  ['SOC2', /soc\s?2/i],
  ['ISO 27001', /iso\s?\/?\s?(iec\s?)?27001/i],
  ['uptime guarantee', /uptime|99[.,]\d+\s?%/i],
  ['24/7', /24\s?\/\s?7|24x7/i],
  ['customer counts', /\b\d[\d.,]*\+?\s+(clientes|customers|empresas|companies)\b/i],
  ['ratings/stars', /\b\d([.,]\d)?\s*(\/\s*5|estrelas|stars)\b|[★⭐]/i],
  ['customer logos/quotes', /nossos clientes|our customers|confiado por|trusted by/i],
  ['TodoOffice', /todo\s?office/i],
];

// terms.html is contract wording. Only these exact phrases are scrubbed before the
// forbidden-claims check (trial length in the trial clause; disclaimers of a formal
// uptime guarantee). Any other trial count or uptime claim on the page still fails.
// signup: "Empresa" is the company-name field label (and its i18n value), not a plan name.
// Only that exact label text is removed before the plan-name check; other uses still fail.
const SCRUB = {
  'terms.html': [/teste gratuito de 14 dias/g, /14-day free trial/g, /garantia formal de uptime/g, /formal uptime guarantee/g],
  'signup/index.html': [/(?<=data-i18n="signup_company">)Empresa(?=<)/g, /(?<=signup_company:\s*')Empresa(?=')/g],
};

function forbiddenHits(page, text) {
  for (const re of SCRUB[page] || []) text = text.replace(re, '[SCRUBBED]');
  return FORBIDDEN.filter(([, re]) => re.test(text)).map(([l]) => l);
}

function stripFragmentQuery(u) { return u.split('#')[0].split('?')[0]; }

function internalRefs(html) {
  const refs = [];
  for (const m of html.matchAll(/(?<![\w-])(?:href|src)\s*=\s*"([^"]*)"/gi)) {
    const v = m[1].trim();
    if (!v || /^(https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(v)) continue;
    const clean = stripFragmentQuery(v);
    if (clean) refs.push(clean);
  }
  return refs;
}

function resolveRef(page, ref) {
  if (ref.startsWith('/')) return path.join(ROOT, ref);
  return path.join(ROOT, path.dirname(page), ref);
}

function existsAsFile(p) {
  if (fs.existsSync(p) && fs.statSync(p).isFile()) return true;
  return fs.existsSync(path.join(p, 'index.html')); // directory URLs like /signup/
}

function i18nFiles(html) {
  return [...html.matchAll(/<script[^>]+src="\/?(js\/i18n\/[^"]+\.js)"/g)].map((m) => m[1]);
}

function i18nKeysInHtml(html) {
  const keys = new Set();
  for (const m of html.matchAll(/\bdata-i18n(?:-[a-z]+)?\s*=\s*"([^"]+)"/g)) keys.add(m[1]);
  return keys;
}

test('terms.html scrubs stay narrow: extra trial counts and uptime claims still flagged', () => {
  const real = read('terms.html');
  assert.deepEqual(forbiddenHits('terms.html', real), []);
  assert.ok(forbiddenHits('terms.html', real + '<p>Oferecemos 30 dias de teste.</p>').includes('trial day count'));
  assert.ok(forbiddenHits('terms.html', real + '<p>Garantimos 99,9% uptime.</p>').includes('uptime guarantee'));
  assert.ok(forbiddenHits('terms.html', '<p>Teste de 30 days free</p>').includes('trial day count'));
});

test('sitemap lists terms and privacy', () => {
  assert.ok(PAGES.includes('terms.html'));
  assert.ok(PAGES.includes('privacy.html'));
});

for (const page of PAGES) {
  test(`${page}: file exists`, () => {
    assert.ok(fs.existsSync(path.join(ROOT, page)), page);
  });

  test(`${page}: no href="#"`, () => {
    assert.equal(/href\s*=\s*"#"/i.test(read(page)), false);
  });

  test(`${page}: every internal href/src resolves to a repo file`, () => {
    const missing = internalRefs(read(page)).filter((r) => !existsAsFile(resolveRef(page, r)));
    // Chrome-rendered links (nav/footer) are not in the HTML; only static refs are checked.
    assert.deepEqual(missing, []);
  });

  test(`${page}: forbidden claims absent`, () => {
    let text = read(page);
    for (const f of i18nFiles(text)) text += '\n' + read(f);
    assert.deepEqual(forbiddenHits(page, text), []);
  });

  test(`${page}: i18n keys complete`, () => {
    const html = read(page);
    const files = i18nFiles(html);
    if (files.length === 0) return; // vacuous: page does not load a js/i18n dictionary
    const keys = i18nKeysInHtml(html);
    for (const f of files) {
      const dict = require(path.join(ROOT, f));
      const ptKeys = Object.keys(dict.pt).sort();
      const enKeys = Object.keys(dict.en).sort();
      assert.deepEqual(ptKeys, enKeys, `${f}: pt/en key sets differ`);
      for (const k of keys) {
        assert.ok(k in dict.pt, `${f}: missing pt key ${k}`);
        assert.ok(k in dict.en, `${f}: missing en key ${k}`);
      }
      assert.ok(dict.pt.page_title && dict.pt.meta_description, `${f}: pt page_title/meta_description`);
      assert.ok(dict.en.page_title && dict.en.meta_description, `${f}: en page_title/meta_description`);
    }
  });

  test(`${page}: dictionary image paths and og:image resolve to repo files`, () => {
    const html = read(page);
    const missing = [];
    for (const f of i18nFiles(html)) {
      const dict = require(path.join(ROOT, f));
      for (const lang of ['pt', 'en']) {
        for (const [k, v] of Object.entries(dict[lang])) {
          if (typeof v === 'string' && /^\/images\/.*\.(webp|png|jpe?g|svg)$/.test(v) && !existsAsFile(path.join(ROOT, v))) {
            missing.push(`${f} ${lang}.${k}: ${v}`);
          }
        }
      }
    }
    for (const m of html.matchAll(/<meta[^>]+property="og:image"[^>]+content="https:\/\/www\.capydesk\.com\.br(\/[^"]+)"/g)) {
      if (!existsAsFile(path.join(ROOT, m[1]))) missing.push(`og:image ${m[1]}`);
    }
    assert.deepEqual(missing, []);
  });
}

test('every <meta> tag is well-formed (no stray attributes from an early-closed quote)', () => {
  const ALLOWED = new Set(['name', 'property', 'content', 'charset', 'http-equiv', 'data-i18n-content']);
  for (const page of PAGES) {
    const html = read(page);
    for (const m of html.matchAll(/<meta\b([^>]*)>/g)) {
      const attrs = m[1].replace(/\/\s*$/, '');
      const rest = attrs.replace(/([\w-]+)="[^"]*"/g, (_, n) => { assert.ok(ALLOWED.has(n), `${page}: unexpected meta attribute ${n}`); return ''; });
      assert.equal(rest.trim(), '', `${page}: malformed <meta> near: ${m[0].slice(0, 80)}`);
    }
  }
});

// Nav and footer are rendered at runtime by js/site-chrome.js, so the static-HTML
// check above never sees them. Render them here, in both languages and from every
// page path, and resolve each internal href/src the same way.
test('site-chrome nav/footer links resolve to repo files (pt and en, every page)', () => {
  const { renderNav, renderFooter } = require(path.join(ROOT, 'js/site-chrome.js'));
  const missing = [];
  let checked = 0;
  for (const lang of ['pt', 'en']) {
    for (const page of PAGES) {
      const html = renderNav(lang, '/' + page) + renderFooter(lang);
      assert.equal(/href\s*=\s*"#"/i.test(html), false, `${lang} ${page}: chrome has href="#"`);
      for (const ref of internalRefs(html)) {
        checked++;
        if (!existsAsFile(resolveRef(page, ref))) missing.push(`${lang} ${page}: ${ref}`);
      }
    }
  }
  assert.ok(checked > 0, 'no chrome links found');
  assert.deepEqual(missing, []);
});
