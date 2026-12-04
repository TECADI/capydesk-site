# Site v2 Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the March-2026 landing page with an honest lean home plus six per-module pages that describe CapyDesk v4.3.0, illustrated with real v3 screenshots of a fictitious company.

**Architecture:** Static HTML on GitHub Pages, Tailwind from CDN, no build step. Shared pieces become small UMD scripts under `js/` (Tailwind config, i18n applier, nav/footer renderer) that are unit-testable with `node --test`. Each page keeps its own pt/en dictionary in `js/i18n/<page>.js`. A site-wide audit test (links, i18n parity, forbidden claims) runs over every page listed in `sitemap.xml` plus `/signup/`. Screenshots are captured with Playwright from a throwaway worktree of the product running on a fresh dev database seeded with the product's fictional "Demo" tenant plus extra site-specific data.

**Tech Stack:** HTML, Tailwind CDN, vanilla JS (UMD, same shape as `js/lang.js`), `node:test`; product side: Bun backend, Vite frontend, Docker dev stack, Playwright (from the product's `e2e/`), Python Pillow for PNG→WebP.

**Spec:** `docs/superpowers/specs/2026-12-04-site-v2-refresh-design.md` — read it first; it holds the facts each module page must draw from and the forbidden-claims list.

## Global Constraints

- Every claim must be true of product v4.3.0; the source of truth is `/home/lcpj/git/capydesk/CHANGELOG.md`.
- Forbidden anywhere on the site (pt or en): plan/tier names (Grátis, Essencial, Profissional, Empresa, Básico, Pro, Enterprise as plan names), per-plan feature lists, prices, trial day counts ("14 dias", "14-day"), omnichannel, Microsoft Teams, Slack, e-mail-to-ticket, AI routing/prioritization, push notifications, offline mode, depreciation, software/license inventory, SOC2, ISO 27001, uptime guarantees, 24/7, customer counts, ratings/stars, customer logos or quotes, TodoOffice.
- The audit's forbidden-claims regexes: plan names are matched case-sensitively with word boundaries (`\bEssencial\b` etc.; "enterprise" in lowercase prose is fine); everything else case-insensitive. "teams"/"equipes" as ordinary words are fine — only "Microsoft Teams" / "Teams/Slack" are forbidden.
- SSO is "Microsoft Entra ID" only. KB AI is described as "ativável por empresa" and only in the knowledge-base context.
- Trial CTAs read "Teste grátis" / "Free trial" and link to `/signup/`. "Entrar" links to `https://app.capydesk.com.br`. Demo/contact CTAs link to `/index.html#contato`.
- Internal links use absolute `.html` paths (`/recursos/ativos.html`, `/index.html#comecar`, `/terms.html`); `/signup/` stays as is.
- Language persists via `js/lang.js` (`getLang()`, `setLang()`, `capydesk-lang-change` event) — do not change its API.
- Keep `DESIGN.md` look: palette, Plus Jakarta Sans / Inter, Material Symbols, no 1px section borders, mascot.
- Screenshots: v3 UI only, fictitious data only — no TECADI tenant, names, e-mails or content ever appears in an image. Never run the product's `seed-db.ts` (it seeds real TECADI users).
- Images: `images/v2/<module>/<name>.<lang>.webp` with `lang` ∈ {`pt`,`en`}; OG images additionally as `.png`.
- The OpenRouter key is typed by the user into the shots worktree's `backend/.env` themselves; never read, print, log or commit it. Remove it after capture.
- Nothing is committed to the product repo. The shots worktree is throwaway.
- Run the site's tests with `node --test tests/*.test.js`.

## Review Focus

1. **Visitor with English stored, landing on a module page** — nav, footer, body text, `<title>`, meta description and screenshots all render in English on first paint; no Portuguese leftovers. (Test in Task 1: `applyTranslations` swaps `src` via `data-i18n-src`; Task 2 audit checks every key exists in both languages.)
2. **Phone at 375 px** — the "Recursos" menu is reachable by tap (not hover-only) and closes after a link is chosen. (Task 1 test: `renderNav` emits the mobile list with all six module links.)
3. **Deep links from module pages to `/index.html#comecar` and `#contato`** land with the heading visible under the sticky nav. (Task 4 step: `scroll-margin-top` on anchored sections; checked in Task 11 browser pass.)
4. **A screenshot missing for one language** falls back to the pt image instead of a broken image. (Task 1 test: `applyTranslations` keeps the original `src` when the `en` key is missing.)
5. **Contact form and trial CTAs still work after the rewrite** — Formspree endpoint and field ids unchanged; every CTA resolves from `/recursos/` depth. (Task 2 audit resolves every internal `href`/`src`; Task 4 keeps `handleContactForm` and the form ids.)

---

## File map

```
js/tailwind-config.js        NEW  shared tailwind.config (copied from index.html's inline config)
js/page-i18n.js              NEW  applyTranslations(dict, lang, doc) — text, placeholder, alt, src, title, meta
js/site-chrome.js            NEW  renderNav(lang, path) / renderFooter(lang) + mount() in browser
js/i18n/home.js              NEW  pt/en dictionary for index.html
js/i18n/<module>.js          NEW  one per module page (chamados-e-sla, base-de-conhecimento, ativos, automacao, integracoes, seguranca)
index.html                   REWRITE lean home
recursos/*.html              NEW  six module pages
signup/index.html, terms.html, privacy.html   MODIFY  adopt shared chrome + tailwind config; drop "14 dias"
sitemap.xml, robots.txt      NEW
tests/page-i18n.test.js      NEW
tests/site-chrome.test.js    NEW
tests/site-audit.test.js     NEW  links, i18n parity, forbidden claims over sitemap pages + /signup/
tools/shots/README.md        NEW  how to rebuild the screenshots
tools/shots/seed-site-demo.ts      NEW  extra fictitious data on top of the product's "Demo" tenant (run inside the shots worktree)
tools/shots/capture-site-shots.ts  NEW  Playwright capture (run inside the shots worktree's e2e/)
tools/shots/shots.json       NEW  the shot list (name → route/state/viewport)
tools/shots/to_webp.py       NEW  PNG → WebP (Pillow), writes into images/v2/
images/v2/**                 NEW  captured images
images/screenshot_*, images/web_*   DELETE once unreferenced (Task 11)
```

---

### Task 1: Shared scripts — Tailwind config, i18n applier, nav/footer

**Files:**
- Create: `js/tailwind-config.js`, `js/page-i18n.js`, `js/site-chrome.js`
- Test: `tests/page-i18n.test.js`, `tests/site-chrome.test.js`

**Interfaces:**
- Produces:
  - `js/tailwind-config.js`: assigns `tailwind.config = {...}` (exact object from `index.html` lines 29–~90 today). Pages load it right after the Tailwind CDN script.
  - `js/page-i18n.js` (UMD like `js/lang.js`): `applyTranslations(dict: {pt:object,en:object}, lang: 'pt'|'en', doc: Document): void`. Handles `data-i18n` (innerHTML), `data-i18n-placeholder`, `data-i18n-alt`, `data-i18n-src` (sets `src`; on missing key keeps current `src`), `data-i18n-content` (sets `content` attr, for meta tags), sets `doc.title = dict[lang].page_title` and `doc.documentElement.lang` to `pt-BR`/`en`. Browser global: `window.initPage(dict)` — applies `getLang()`, listens to `capydesk-lang-change`.
  - Page dictionaries `js/i18n/<page>.js` (UMD): browser assigns `window.PAGE_I18N = {pt:{...}, en:{...}}`; Node `module.exports = {pt, en}` (the audit `require`s them). Every dictionary has `page_title` and `meta_description`.
  - `js/site-chrome.js` (UMD): `MODULES: Array<{slug, icon, key}>` (six entries, slugs exactly `chamados-e-sla`, `base-de-conhecimento`, `ativos`, `automacao`, `integracoes`, `seguranca`); `renderNav(lang, path): string`; `renderFooter(lang): string`; browser `mountChrome()` fills `#site-nav` / `#site-footer`, wires PT/EN buttons to `setLang`, mobile menu toggle, and re-renders on `capydesk-lang-change`.

- [ ] **Step 1: Write failing tests**

`tests/page-i18n.test.js` (fake doc: object with `querySelectorAll(sel)` returning stub elements `{getAttribute, innerHTML, placeholder, alt, src, setAttribute}` and `documentElement:{}`):
```js
test('applyTranslations sets text, alt, placeholder and title', ...)        // innerHTML === dict.en.k; doc.title === dict.en.page_title; documentElement.lang === 'en'
test('data-i18n-src swaps the image per language', ...)                     // src === '/images/v2/ativos/custody.en.webp'
test('missing en key keeps the original src (pt fallback)', ...)            // src unchanged
test('data-i18n-content updates meta content', ...)                         // setAttribute('content', ...)
```
`tests/site-chrome.test.js`:
```js
test('MODULES lists the six module slugs in order', ...)                   // deepEqual slugs
test('renderNav links every module page with absolute .html paths', ...)   // includes '/recursos/<slug>.html' ×6
test('renderNav marks the current module as active', ...)                  // path '/recursos/ativos.html' → that link has aria-current="page"
test('renderNav has trial, login and Como começar links', ...)             // '/signup/', 'https://app.capydesk.com.br', '/index.html#comecar'
test('renderNav emits a tap-operable mobile menu with all modules', ...)   // a <button aria-expanded> and the six links inside #mobile-menu
test('renderFooter has no href="#" and links privacy, terms, security', ...)
test('chrome strings exist in pt and en with the same keys', ...)
test('chrome copy contains no forbidden words', ...)                       // /14 dias|14-day|Preços|Pricing|SOC2|24\/7/i absent in both langs
```

- [ ] **Step 2: Run — expect FAIL** (`node --test tests/page-i18n.test.js tests/site-chrome.test.js` → "Cannot find module")

- [ ] **Step 3: Implement the three files.** Chrome markup reuses the current nav/footer classes from `index.html` (lines ~262–295, ~735–765) so the look is unchanged. "Recursos" is a disclosure button (click/tap toggles, `aria-expanded`), not hover-only. Footer columns: Produto (six modules + Como começar), Empresa (Contato), Legal (Privacidade `/privacy.html`, Termos `/terms.html`, Segurança `/recursos/seguranca.html`). Include `<noscript>` nothing — JS is required, as today.

- [ ] **Step 4: Run — expect PASS** (`node --test tests/*.test.js`; the three existing suites still pass)

- [ ] **Step 5: Commit** — `git commit -m "Add shared tailwind config, i18n applier and site chrome"`

---

### Task 2: Site audit test, sitemap, and legal/signup pages on the shared chrome

**Files:**
- Create: `tests/site-audit.test.js`, `sitemap.xml`, `robots.txt`
- Modify: `terms.html`, `privacy.html`, `signup/index.html`

**Interfaces:**
- Consumes: Task 1 scripts.
- Produces: `sitemap.xml` is the page registry — every later page task adds its `<loc>` and is then audited automatically. Base URL `https://www.capydesk.com.br` (matches the CORS origin verified in the signup spec; check `CNAME` and use its host if different).

- [ ] **Step 1: Write the failing audit** — `tests/site-audit.test.js` builds the page list from `sitemap.xml` `<loc>` entries (mapped to repo files; `/` → `index.html`) plus `signup/index.html`, and for each page:
```js
test(`${page}: no href="#"`)
test(`${page}: every internal href/src resolves to a repo file`)        // strip #fragment and ?query; resolve absolute from repo root, relative from the page's dir; ignore http(s):, mailto:, data:
test(`${page}: forbidden claims absent`)                                 // regex list from Global Constraints, run over the HTML AND the page's js/i18n/<page>.js if referenced; case-insensitive
test(`${page}: i18n keys complete`)                                      // only pages that load js/i18n/*.js: every data-i18n* key in the HTML exists in both pt and en; pt and en have identical key sets
```
Start `sitemap.xml` with `/terms.html` and `/privacy.html` only. `robots.txt`: allow all, `Disallow: /signup/`, `Sitemap:` line.

- [ ] **Step 2: Run — expect FAIL** on `signup/index.html` ("14 dias" in meta description and copy) and on any `href="#"`/forbidden words in terms/privacy/signup.

- [ ] **Step 3: Migrate the three pages:** replace inline nav/footer with `<header id="site-nav"></header>` / `<footer id="site-footer"></footer>` + `<script src="/js/site-chrome.js">`; replace the inline Tailwind config with `<script src="/js/tailwind-config.js">`; remove trial day counts from signup copy and meta in both languages (keep everything else in the signup flow untouched — its form, ids, scripts and tests). Each page's existing `setLanguage` keeps working; chrome re-renders on `capydesk-lang-change`.

- [ ] **Step 4: Run — expect PASS** (`node --test tests/*.test.js`), then open `/signup/`, `/terms.html` locally (`python3 -m http.server 8080` from repo root) in both languages and submit the signup form against `?mock=success` to confirm the flow still works.

- [ ] **Step 5: Commit** — `git commit -m "Add site audit, sitemap; move signup and legal pages to shared chrome"`

---

### Task 3: Screenshot environment and fictitious data

**Files:**
- Create: `tools/shots/README.md`, `tools/shots/seed-site-demo.ts`
- Outside this repo (throwaway, never committed): worktree `~/worktrees/capydesk-shots` of `/home/lcpj/git/capydesk` at tag `v4.3.0`.

**Interfaces:**
- Consumes: product scripts `backend/scripts/seed-kb-manual-demo.ts` (fictional tenant `de300000-0000-4000-8000-00000000c0de`, login `ana.admin@demo.example` / `KbManual!2026`), `seed-repair-demo.ts`, `seed-kb-api-demo.ts`.
- Produces: a running stack (backend :3000, frontend Vite default port) whose Demo tenant has, in addition to what those seeds create: ~8 agents, ~40 requesters, ~150 tickets across all statuses including the three waiting states and at least one pending approval link, SLA policies per group/category with business hours and a holiday calendar, ~30 assets with custody (user and group holders) and 2–3 repair orders, ≥4 ticket rules (one nested AND/OR, one time-based, one that did not fire for a visible reason), one outbound webhook, KB AI enabled for this tenant only. Names: invented Brazilian names, company "Capivara Logística S.A." as the portal display name, e-mails `@demo.example`.

- [ ] **Step 1: Safety preconditions** — `docker ps` shows no `capydesk-postgres`/`capydesk-minio` running and ports 3000/5432/9000/9001 free; if anything is running, stop and ask the user. Never run `docker compose down -v` on the default project; never run `seed-db.ts`.
- [ ] **Step 2: Create the worktree and fresh stack** — `git -C ~/git/capydesk worktree add ~/worktrees/capydesk-shots v4.3.0`; in it, `cp backend/.env.example backend/.env` (no `SEED_*` integration vars set); `docker compose -p capydesk-shots -f docker-compose.dev.yml up -d` (new project name ⇒ new empty volumes); `cd backend && bun install && bun run db:migrate && bun run dev`; frontend `bun install && bun run dev`.
- [ ] **Step 3: Run the product's demo seeds** in order: `seed-kb-manual-demo.ts`, `seed-repair-demo.ts`, `seed-kb-api-demo.ts` (read each header for its exact preconditions).
- [ ] **Step 4: Write `tools/shots/seed-site-demo.ts`** — same local-only interlock and conventions as `seed-kb-manual-demo.ts` (refuse unless BASE and DB host are local; HTTP API for domain data, SQL only for what the API cannot do or what would send mail; outbound e-mail stays off). Idempotent via a `--reset` flag that deletes only what it created. Copy it into the worktree's `backend/scripts/` to run.
- [ ] **Step 5: Ask the user to add the OpenRouter key** — tell them to run `! echo 'OPENROUTER_API_KEY=…' >> ~/worktrees/capydesk-shots/backend/.env` themselves; restart the backend; enable `kbAi` on the Demo tenant only; build KB embeddings per the product's KB AI docs (`docs/kb-phase2-deploy-runbook.html`).
- [ ] **Step 6: Verify** — log in as Ana Admin in the browser: ticket list shows ~150+ tickets with waiting states; an asset shows a custody holder; a KB AI question returns an answer with citations; `email_activity_logs` has no sent rows.
- [ ] **Step 7: Write `tools/shots/README.md`** (the steps above, condensed) and commit — `git commit -m "Add screenshot environment notes and site demo seed"`

---

### Task 4: Capture tooling and the image set

**Files:**
- Create: `tools/shots/shots.json`, `tools/shots/capture-site-shots.ts`, `tools/shots/to_webp.py`, `images/v2/**`

**Interfaces:**
- Consumes: Task 3 stack.
- Produces: the files below; page tasks reference them by these exact paths (`<lang>` = `pt`|`en`).

```
images/v2/home/dashboard.<lang>.webp          agent dashboard (also home/og.png, 1200×630 crop, pt)
images/v2/chamados/lista.<lang>.webp          ticket list with quick filters
images/v2/chamados/espera.<lang>.webp         ticket in "Aguardando solicitante", SLA paused
images/v2/chamados/aprovacao.<lang>.webp      public approval page
images/v2/chamados/sla.<lang>.webp            SLA policies by group/category
images/v2/chamados/busca.<lang>.webp          Ctrl K global search open
images/v2/kb/central.<lang>.webp              public help center
images/v2/kb/ia.<lang>.webp                   AI answer with citations
images/v2/kb/versoes.<lang>.webp              side-by-side version compare
images/v2/kb/analytics.<lang>.webp            KB analytics (top articles, searches without results)
images/v2/kb/sugestoes.<lang>.webp            suggested articles inside a ticket
images/v2/ativos/custodia.<lang>.webp         asset detail with custody holder
images/v2/ativos/termo.<lang>.webp            printable termo de responsabilidade
images/v2/ativos/reparo.<lang>.webp           repair order with vendor and timeline
images/v2/ativos/meus.<lang>.webp             "Meus equipamentos"
images/v2/automacao/regra.<lang>.webp         rule editor with nested conditions
images/v2/automacao/porque.<lang>.webp        "Por que não disparou?"
images/v2/automacao/timeline.<lang>.webp      per-ticket automation timeline
images/v2/integracoes/chaves.<lang>.webp      API keys (fake key shown, like capture-kb-api-shots.ts does)
images/v2/integracoes/webhooks.<lang>.webp    webhook configuration
images/v2/seguranca/sso.<lang>.webp           Entra SSO/SCIM settings (fake tenant/client ids)
images/v2/seguranca/acesso.<lang>.webp        KB "quem tem acesso" / access audit
images/v2/mobile/<name>.<lang>.webp           copied from the product's assets/store-screenshots/3.0.0/ios-6.5/{pt-BR,en-US}/ (painel-agente, lista-tickets, base-conhecimento, ativo-qr)
images/v2/<module>/og.png                     one 1200×630 per module, pt
```

- [ ] **Step 1: Write `shots.json`** — one entry per image above: `name`, `route`, `setup` (named state the capture script prepares, e.g. `openGlobalSearch`), `viewport` (`1440x900`, `deviceScaleFactor: 2`), optional `clip` selector.
- [ ] **Step 2: Write `capture-site-shots.ts`** following `e2e/capture-kb-manual-shots.ts` conventions: one browser per locale (`LANGUAGE` env), light theme, every non-GET request aborted and logged (except the AI ask, which must hit the backend), PNG out to a temp dir. Copy into the worktree's `e2e/` and run from there.
- [ ] **Step 3: Write `to_webp.py`** — `python3 -I tools/shots/to_webp.py <png_dir> images/v2` — quality 82, max width 2400 px, also writes the `og.png` crops.
- [ ] **Step 4: Run capture + conversion; verify** — every path above exists for both languages; open each image and confirm: v3 UI, only Demo/Capivara data, no "@tecadi", no real names, no real-looking secrets.
- [ ] **Step 5: Remove the OpenRouter key line** from the worktree `.env` (ask the user to do it with `! sed -i '/^OPENROUTER_API_KEY=/d' …` if they prefer) and stop the stack: `docker compose -p capydesk-shots -f docker-compose.dev.yml down` (keep volumes until the site ships, in case of re-shoots).
- [ ] **Step 6: Commit** — `git add tools/shots images/v2 && git commit -m "Capture v3 screenshots of the fictitious demo company"`

---

### Task 5: Home page

**Files:**
- Rewrite: `index.html`
- Create: `js/i18n/home.js`
- Modify: `sitemap.xml` (add `/`)

**Interfaces:**
- Consumes: Task 1 (`initPage`, chrome, tailwind config), Task 4 images.
- Produces: anchors `#comecar` and `#contato` used by every module page.

- [ ] **Step 1: Add `/` to `sitemap.xml`; run `node --test tests/site-audit.test.js` — expect FAIL** (current index has `href="#"`, forbidden claims, no `js/i18n/home.js`).
- [ ] **Step 2: Rewrite `index.html`** per the spec's Home section: hero (headline about service desk + assets + knowledge base in one platform; CTAs Teste grátis and Agendar demo → `#contato`; `home/dashboard` screenshot with mascot `images/capydesk_balao.png`), six highlight cards (copy direction in spec; each links to its module page), "Feito para o Brasil" band, mobile band (`images/v2/mobile/*`), "Como começar" (`id="comecar"`, three blocks exactly as the spec), CTA + contact form (`id="contato"`; keep field ids, `handleContactForm`, Formspree endpoint `https://formspree.io/f/mnjgyzpd`, toast). Anchored sections get `scroll-margin-top` ≥ the sticky nav height. Delete stats, logos strip, testimonials, pricing toggle, trial modal remnants and their JS. Unique title/meta description/OG (`images/v2/home/og.png`) via `data-i18n-content`.
- [ ] **Step 3: Run `node --test tests/*.test.js` — expect PASS.**
- [ ] **Step 4: Browser check** at 375 and 1440 px, pt and en: nav, cards, anchors, form submit (Formspree success toast — use a real test submission only if the user agrees; otherwise verify the request payload in devtools and block it).
- [ ] **Step 5: Commit** — `git commit -m "Rewrite home: honest highlights, Como começar, no filler"`

---

### Task 6: Module page template + Chamados e SLA

**Files:**
- Create: `recursos/chamados-e-sla.html`, `js/i18n/chamados-e-sla.js`
- Modify: `sitemap.xml`

**Interfaces:**
- Consumes: Tasks 1, 4, 5.
- Produces: the module page skeleton later tasks copy — sections in this order with these ids: `#topo` (header: eyebrow, H1, problem paragraph, CTA), `#tela` (hero screenshot), `#recursos` (3–4 alternating feature blocks: name, what it does, why it matters, image), `#mobile` (optional), `#inclui` ("Também inclui" compact list), `#cta` (Teste grátis / Falar com a gente → `/index.html#contato`). Dictionary keys prefixed by section (`topo_h1`, `rec1_title`, …).

- [ ] **Step 1: Add the URL to `sitemap.xml`; run the audit — expect FAIL** (file missing).
- [ ] **Step 2: Build the page** from the spec's "Chamados e SLA" facts. Feature blocks: estados de espera (`espera`), aprovação por link (`aprovacao`), SLA por grupo/categoria com horário e feriados (`sla`), busca global (`busca`). Hero image `chamados/lista`. "Também inclui": vínculos/subtarefas/mesclagem, presença ao vivo, ações em massa, fechamento/reabertura/atribuição automáticos, catálogo com 13 tipos de campo, CSAT, dossiê do chamado, 26 relatórios, relatórios agendados, painéis de TV. Waiting states and approval marked "ativável por empresa". Mobile block with `mobile/lista-tickets`.
- [ ] **Step 3: `node --test tests/*.test.js` — expect PASS**; browser check 375/1440, pt/en.
- [ ] **Step 4: Commit** — `git commit -m "Add Chamados e SLA module page"`

### Task 7: Base de conhecimento page

Same shape as Task 6 for `recursos/base-de-conhecimento.html` + `js/i18n/base-de-conhecimento.js`. Hero `kb/central`. Blocks: central de ajuda pública por empresa (`central`), IA que responde citando os artigos — "ativável por empresa" (`ia`), histórico e comparação de versões (`versoes`), o que falta na base: buscas sem resultado, artigos úteis, desatualizados (`analytics`). "Também inclui": seções em até 4 níveis com organizador, artigos privados por grupo e auditoria de acesso, sugestões dentro do chamado (`sugestoes` image optional), promover chamado a artigo, rascunho e tradução por IA, artigos em pt-BR e en. Mobile: `mobile/base-conhecimento`. Commit `"Add Base de conhecimento module page"`.

### Task 8: Ativos page

`recursos/ativos.html` + dictionary. Hero `ativos/custodia`. Blocks: custódia com termo de responsabilidade (`termo`), ordens de reparo com fornecedor e empréstimo (`reparo`), "Meus equipamentos" para o colaborador (`meus`), devolução no desligamento (text-only block). "Também inclui": etiquetas QR e página pública do QR, atribuir/devolver lendo a etiqueta no app, alerta de reparos atrasados, quatro relatórios de ativos e reparos. Mobile: `mobile/ativo-qr`. Commit `"Add Ativos module page"`.

### Task 9: Automação page

`recursos/automacao.html` + dictionary. Hero `automacao/regra`. Blocks: condições E/OU/NÃO com 60 critérios, regras por tempo e ações com espera com prévia de impacto — "ativável por empresa", "Por que não disparou?" (`porque`), linha do tempo de automação no chamado (`timeline`). "Também inclui": e-mail com variáveis, proteção contra loop e excesso de e-mails, macros. Section name in copy is "Regras de Chamados". No mobile block. Commit `"Add Automação module page"`.

### Task 10: Integrações e Segurança pages

Two pages, same shape, one commit each.
- `recursos/integracoes.html`: hero `integracoes/chaves`. Blocks: API pública (21 rotas, 11 escopos, contas de integração que não ocupam licença de agente, limites por chave), webhooks assinados com novas tentativas (até 12 em 24 h) (`webhooks`), Power BI e Query API com leitura incremental (text + Power BI wording only, no Microsoft logo), Jira. Commit `"Add Integrações module page"`.
- `recursos/seguranca.html`: hero `seguranca/sso`. Blocks: isolamento dos dados de cada empresa no próprio banco, SSO e SCIM com Microsoft Entra ID, LGPD (anonimização 30 dias após pedido de exclusão), acesso de suporte auditado com motivo obrigatório + 2FA para administradores da plataforma + trilha de auditoria (`acesso` image). "Também inclui": verificação do tipo real do arquivo, CSP/HSTS, segredos criptografados, backups criptografados, SMTP próprio. No certification claims. Commit `"Add Segurança module page"`.

Each: add URL to `sitemap.xml`, audit FAIL → build → `node --test tests/*.test.js` PASS → browser check → commit.

---

### Task 11: Cleanup and final verification

**Files:**
- Delete: `images/screenshot_*.png`, `images/web_*.png` (only after `grep -r` shows no references)
- Modify: `DESIGN.md` only if a new pattern was introduced (one paragraph on the module page skeleton)

- [ ] **Step 1:** `grep -rn "screenshot_0\|web_0" --include=*.html --include=*.js .` → no hits; delete the files.
- [ ] **Step 2:** `node --test tests/*.test.js` → all PASS.
- [ ] **Step 3: Browser pass** — every page in `sitemap.xml` + `/signup/`, at 375 and 1440 px, in pt and en: set `capydesk-lang` to `en`, open a module page directly (Review Focus 1); open the Recursos menu by tap at 375 px (2); click "Falar com a gente" from a module page and confirm `#contato` heading is visible below the nav (3); temporarily rename one `.en.webp` and confirm the pt image shows (4), then restore; click every CTA (5).
- [ ] **Step 4: Claim read-through** — read every page's pt copy against the spec's module facts; any sentence not traceable to a changelog version is rewritten or removed.
- [ ] **Step 5: Commit** — `git commit -m "Remove pre-v3 screenshots; final site v2 checks"`
- [ ] **Step 6:** Stop. Do not push or open a PR; report to the user and use superpowers:finishing-a-development-branch.
