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
  // chrome (renderNav + renderFooter): "Empresa" is the pt footer column heading (Company), not a plan.
  chrome: [/(?<=tracking-widest">)Empresa(?=<\/span>)/g],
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

// Intrinsic size from the file header (PNG IHDR, WebP VP8/VP8L/VP8X, JPEG SOFn).
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
    if (chunk === 'VP8X') return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length - 9;) {
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

test('every <img width/height> matches the real size of its local /images/ file (pt src and translated src)', () => {
  const bad = [];
  let checked = 0;
  for (const page of PAGES) {
    const html = read(page);
    const dicts = i18nFiles(html).map((f) => require(path.join(ROOT, f)));
    for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
      const attr = (n) => (tag.match(new RegExp(`\\s${n}="([^"]*)"`)) || [])[1];
      const w = attr('width');
      const h = attr('height');
      if (!w || !h) continue;
      const srcs = [attr('src')];
      const key = attr('data-i18n-src');
      for (const d of dicts) for (const lang of ['pt', 'en']) if (key && d[lang][key]) srcs.push(d[lang][key]);
      for (const src of new Set(srcs)) {
        if (!src || !src.startsWith('/images/')) continue;
        const size = imageSize(path.join(ROOT, src));
        assert.ok(size, `${page}: cannot read size of ${src}`);
        checked++;
        if (size.w !== Number(w) || size.h !== Number(h)) bad.push(`${page}: ${src} declared ${w}x${h}, file is ${size.w}x${size.h}`);
      }
    }
  }
  assert.ok(checked > 20, `only ${checked} images checked`);
  assert.deepEqual(bad, []);
});

// Same-site #fragment links must land on an element with that id in the target page.
// terms.html's two `/#pricing` links are the ONLY exemption: legal text pending user
// decision (the pricing section no longer exists; terms.html body is not edited here).
const FRAGMENT_EXEMPT = { 'terms.html': new Set(['/#pricing']) };

function pageForRef(page, ref) {
  if (ref === '') return page; // bare #fragment
  let rel = ref.startsWith('/') ? ref.slice(1) : path.posix.join(path.posix.dirname(page), ref);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  return rel;
}

function brokenFragments(page, html) {
  const bad = [];
  for (const m of html.matchAll(/(?<![\w-])href\s*=\s*"([^"]*#[^"]*)"/gi)) {
    const href = m[1].trim();
    if (/^(https?:|mailto:|tel:|javascript:|\/\/)/i.test(href)) continue;
    if ((FRAGMENT_EXEMPT[page] || new Set()).has(href)) continue;
    const [ref, frag] = [href.slice(0, href.indexOf('#')).split('?')[0], href.slice(href.indexOf('#') + 1)];
    if (!frag) continue;
    const target = pageForRef(page, ref);
    const file = path.join(ROOT, target);
    if (!fs.existsSync(file)) { bad.push(`${page}: ${href} (no page ${target})`); continue; }
    const ids = new Set([...read(target).matchAll(/\sid\s*=\s*"([^"]+)"/g)].map((x) => x[1]));
    if (!ids.has(decodeURIComponent(frag))) bad.push(`${page}: ${href} (no id="${frag}" in ${target})`);
  }
  return bad;
}

test('same-site #fragment links (static HTML) point at an existing id', () => {
  const bad = PAGES.flatMap((page) => brokenFragments(page, read(page)));
  assert.deepEqual(bad, []);
});

test('fragment check is live: a missing id is caught, and only the exact terms.html exemption applies', () => {
  assert.deepEqual(brokenFragments('index.html', '<a href="#contato">'), []);
  assert.equal(brokenFragments('index.html', '<a href="#nao-existe">').length, 1);
  assert.equal(brokenFragments('recursos/ativos.html', '<a href="/index.html#pricing">').length, 1);
  assert.equal(brokenFragments('privacy.html', '<a href="/#pricing">').length, 1);
  assert.deepEqual(brokenFragments('terms.html', '<a href="/#pricing">'), []);
  assert.equal(brokenFragments('terms.html', '<a href="/index.html#pricing">').length, 1);
});

test('site-chrome nav/footer #fragment links point at an existing id (pt and en, every page)', () => {
  const { renderNav, renderFooter } = require(path.join(ROOT, 'js/site-chrome.js'));
  const bad = [];
  let checked = 0;
  for (const lang of ['pt', 'en']) {
    for (const page of PAGES) {
      const html = renderNav(lang, '/' + page) + renderFooter(lang);
      checked += (html.match(/href="[^"]*#/g) || []).length;
      bad.push(...brokenFragments(page, html).map((b) => `${lang} ${b}`));
    }
  }
  assert.ok(checked > 0, 'no chrome fragment links found');
  assert.deepEqual(bad, []);
});

test('site-chrome nav/footer output is free of forbidden claims (pt and en)', () => {
  const { renderNav, renderFooter } = require(path.join(ROOT, 'js/site-chrome.js'));
  for (const lang of ['pt', 'en']) {
    const html = renderNav(lang, '/index.html') + renderFooter(lang);
    assert.deepEqual(forbiddenHits('chrome', html), [], lang);
  }
  // The footer-heading scrub is narrow: "Empresa" anywhere else in the chrome still fails.
  assert.ok(forbiddenHits('chrome', '<a href="/signup/">Plano Empresa</a>').includes('plan name'));
});

test('every file under images/v2 is referenced by a page or a dictionary (no orphans)', () => {
  const corpus = PAGES.map((p) => read(p)).join('\n') +
    fs.readdirSync(path.join(ROOT, 'js/i18n')).map((f) => read('js/i18n/' + f)).join('\n');
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const orphans = walk(path.join(ROOT, 'images/v2'))
    .map((f) => '/' + path.relative(ROOT, f).split(path.sep).join('/'))
    .filter((rel) => !corpus.includes(rel));
  assert.deepEqual(orphans, []);
});

// Copy rulings from the final review (v4.3.0 behaviour and product labels).
test('opt-in features carry the qualifier, and block notes use the one pill style', () => {
  const PILL = 'inline-block bg-tertiary-fixed text-on-tertiary-fixed text-xs font-semibold px-3 py-1 rounded-full mb-4';
  const OPT = { pt: /ativ[aá]vel por empresa|ativada para a sua empresa/i, en: /enabled (per|for your) company/i };
  const home = require(path.join(ROOT, 'js/i18n/home.js'));
  const integ = require(path.join(ROOT, 'js/i18n/integracoes.js'));
  for (const lang of ['pt', 'en']) {
    for (const k of ['card1_b2', 'card5_b2']) assert.match(home[lang][k], OPT[lang], `home ${lang}.${k}`);
    for (const k of ['meta_description', 'og_description', 'topo_p']) assert.match(integ[lang][k], OPT[lang], `integracoes ${lang}.${k}`);
  }
  // Every page with an opt-in block note: rendered as the rec_badge pill, never another note style.
  for (const [page, before] of [['recursos/chamados-e-sla.html', 'rec1_title'], ['recursos/base-de-conhecimento.html', 'rec2_title'],
    ['recursos/automacao.html', 'rec2_title'], ['recursos/integracoes.html', 'rec4_title']]) {
    const html = read(page);
    assert.ok(html.includes(`<span class="${PILL}" data-i18n="rec_badge">Ativável por empresa</span>\n`), page);
    const i = html.indexOf(`data-i18n="${before}"`);
    assert.ok(html.lastIndexOf('data-i18n="rec_badge"', i) > html.lastIndexOf('<article', i), `${page}: badge in the ${before} block`);
    for (const m of html.matchAll(/<(\w+)[^>]*>\s*Ativável por empresa\s*</g)) assert.ok(m[0].includes(PILL), `${page}: unstyled note ${m[0]}`);
  }
});

test('product labels and contact copy follow the v4.3.0 UI and the review rulings', () => {
  const all = PAGES.map((p) => read(p)).join('\n') +
    fs.readdirSync(path.join(ROOT, 'js/i18n')).map((f) => read('js/i18n/' + f)).join('\n');
  assert.equal(/Regras de Chamados/i.test(all), false, 'UI section is "Regras de Tickets"');
  const auto = require(path.join(ROOT, 'js/i18n/automacao.js'));
  assert.match(auto.pt.topo_h1, /Regras de Tickets/);
  assert.match(auto.en.topo_h1, /Ticket Rules/);
  for (const k of ['rec1_what', 'rec3_what']) assert.equal(/\bticket\b/i.test(auto.pt[k]), false, `automacao pt.${k} prose says chamado`);
  const seg = require(path.join(ROOT, 'js/i18n/seguranca.js'));
  assert.equal(/auditad|audited/i.test(seg.pt.rec2_title + seg.en.rec2_title), false);
  const home = require(path.join(ROOT, 'js/i18n/home.js'));
  assert.equal(/e-?mail/i.test(home.pt.toast_contact_error + home.en.toast_contact_error), false, 'no address to e-mail exists');
});

test('back-to-top is out of the tab order while hidden', () => {
  const html = read('index.html');
  assert.match(html, /<button[^>]*id="back-to-top"[^>]*tabindex="-1"/);
  assert.match(html, /\.back-to-top \{[^}]*visibility: hidden/);
  assert.match(html, /\.back-to-top\.visible \{[^}]*visibility: visible/);
  assert.match(html, /backToTop\.tabIndex = shown \? 0 : -1/);
});

test('SEO: robots does not hide signup (its noindex must be seen); canonical on every sitemap page; og:site_name on index and modules', () => {
  assert.equal(/Disallow:\s*\/signup/i.test(read('robots.txt')), false);
  for (const page of sitemapPages()) {
    const html = read(page);
    const url = 'https://www.capydesk.com.br/' + (page === 'index.html' ? '' : page);
    assert.ok(html.includes(`<link rel="canonical" href="${url}"/>`), `${page}: canonical`);
    if (page === 'index.html' || page.startsWith('recursos/')) {
      assert.ok(html.includes('<meta property="og:site_name" content="CapyDesk"/>'), `${page}: og:site_name`);
    }
  }
  assert.match(read('signup/index.html'), /<meta name="robots" content="noindex"\/>/);
});
