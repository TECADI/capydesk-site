# Site v2 refresh: honest home + per-module pages — design spec

**Date:** 2026-12-04
**Repo:** `capydesk-site` (marketing site, GitHub Pages, served at `capydesk.com.br`)
**Status:** Builder check done; awaiting user approval before the implementation plan.

## Why

The site was built on 2026-03-20 against product **v0.18.1** and has had no content update since (May only added the signup page and legal pages). The product is now **v4.3.0** (2026-12-03), ~720 commits later. Two problems follow:

1. **The site promises things the product does not do** — omnichannel, Teams/Slack, AI ticket routing, push notifications, offline mode, depreciation, SOC2 Type II, 24/7 support — and carries fabricated social proof (placeholder partner logos, animated stats, "2.000 equipes", three invented testimonials).
2. **The site is silent on what the product became** — a full knowledge base with public help center and cited AI, asset custody/repair lifecycle, waiting states with approval links, a rebuilt rules engine, a public API with webhooks, and an enterprise security posture.

The goal is a site a prospect can trust line by line, that shows the product as it is today, with room to explain each module in depth.

## Goals

- Every claim on the site is true of v4.3.0 (features that are opt-in per company are marked "ativável por empresa").
- Remove all filler: partner-logo strip, stats section, testimonials, "2.000 equipes", SOC2/24/7 claims, dead footer links.
- Rewrite the home highlights around the six modules that exist today.
- One dedicated, linkable page per module with real detail and real screenshots.
- No plans or prices: a "Como começar" block offers trial, demo, and "planos e preços em breve".
- pt-BR / en parity on every page, language choice persisting across pages (existing `js/lang.js` behaviour).

## Non-goals

- No pricing, no plan tiers, no payment flow (the 2026-10-02 proposal — prices and tiers — is not approved).
- No visual-identity change: keep `DESIGN.md` (palette, typography, no-line rule, mascot). Layout is new; the look is the same family.
- No build step, bundler or framework. Still static HTML + Tailwind CDN on GitHub Pages.
- No changes to the signup flow (`/signup/`), `js/signup-*.js`, or their tests, beyond the shared header/footer.
- No blog, docs site, status page or customer case study.

## Anti-goals (would make this a failure even if it ships)

- Any feature claim not backed by the product changelog.
- Any invented number, logo, quote or certification.
- Screenshots containing real customer (TECADI) data — names, e-mails, ticket text, asset tags.
- Breaking the trial signup CTAs or the contact form.

## Constraints

- Hosting: GitHub Pages with `CNAME`; pages are plain `.html` files. Internal links use the `.html` form (commit `5494221`).
- Each page today owns its own `translations` dictionary and loads Tailwind from CDN plus `js/lang.js`. New pages follow that pattern.
- Contact form posts to Formspree (`mnjgyzpd`); keep it.
- "Entrar" links to `https://app.capydesk.com.br`; trial CTAs go to `/signup/`.
- Source of truth for capabilities: `/home/lcpj/git/capydesk/CHANGELOG.md` (v4.3.0) and `README.md`. Tiers: `docs/precificacao/2026-10-02-proposta-de-precos.md` (draft).

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | Single long page: highlights grid anchoring to in-page detail sections | Least work, one dictionary; long page, one SEO entry point, modules not individually linkable |
| **B (chosen)** | **Lean home + one page per module** | Better SEO and shareable per-module links; ~7 pages to keep in sync in two languages |
| C | Home + generated pages via a static generator | Solves duplication but adds a build step to a site that has none — rejected |

The user picked **B**. To contain the duplication cost of B without a build step, the shared nav and footer move to one script (see below).

## Information architecture

```
/index.html                               Home
/recursos/chamados-e-sla.html             Tickets & SLA
/recursos/base-de-conhecimento.html       Knowledge base + AI
/recursos/ativos.html                     Assets (custody, repair, QR)
/recursos/automacao.html                  Rules engine
/recursos/integracoes.html                API, webhooks, Power BI, Jira
/recursos/seguranca.html                  Security, SSO/SCIM, LGPD
/signup/index.html                        (existing, unchanged content)
/terms.html, /privacy.html                (existing, unchanged content)
```

English uses the same URLs (language is a client-side toggle, as today); slugs stay Portuguese.

Nav: Recursos (dropdown/list of the six pages) · Como começar (`/index.html#comecar`) · Contato · Entrar · [Teste grátis].
Footer: Produto (six module links + Como começar) · Empresa (Contato) · Legal (Privacidade, Termos, Segurança → `/recursos/seguranca.html`). Links with no real destination (Documentação, Central de Ajuda, Status do Sistema, API docs) are removed.

## Home page

```
[Nav]
[Hero]  Headline: service desk, ativos e base de conhecimento numa plataforma só
        Sub: one sentence on who it's for (internal IT teams in Brazilian companies)
        CTAs: [Teste grátis → /signup/]  [Agendar demo → #contato]
        Visual: real v3 web dashboard screenshot (+ mascot)
[Destaques] 6 cards, each: icon, module name, one-line value, 2 proof bullets, "Saiba mais →" module page
[Faixa "Feito para o Brasil"] pt-BR/en · LGPD · SSO Microsoft Entra · app Android/iOS · API pública
[Mobile] short band: what the app does (agents and requesters, QR scan of assets), store screenshots
[Como começar] trial · demo · "planos e preços em breve" (see below)
[CTA + contact form] existing Formspree form, rewritten copy
[Footer]
```

Highlight cards (copy direction, final wording is the builder's):

1. **Chamados e SLA** — SLA que pausa quando a espera não é sua; aprovação por link sem login.
2. **Base de conhecimento** — central de ajuda pública por empresa; IA que responde citando os artigos.
3. **Ativos** — termo de responsabilidade, ordens de reparo, empréstimo e devolução no desligamento.
4. **Automação** — regras E/OU, gatilhos por tempo e "por que não disparou?".
5. **Integrações e BI** — API pública, webhooks assinados, modelo Power BI, Jira.
6. **Segurança e LGPD** — isolamento por empresa no banco, SSO/SCIM Entra, anonimização LGPD, auditoria.

## Module page template

```
[Nav]
[Header]  eyebrow (module) · H1 (outcome) · one paragraph on the problem it solves · [Teste grátis]
[Hero screenshot]
[3–4 feature blocks, alternating text/image]  each: name · what it does · why it matters
[Mobile block] only if the module has app functionality
["Também inclui"] compact list of smaller capabilities
[CTA band: Teste grátis / Falar com a gente]
[Footer]
```

### Content per module (facts the copy must draw from; cite-able versions in the product changelog)

**Chamados e SLA** — waiting states Aguardando solicitante / terceiros / Em aprovação pausing SLA, auto-return on requester reply (4.0, off by default per company); one-time approval link by e-mail, 7-day validity, no login (4.0); SLA policies by group/category/subcategory (2.60), business hours per group with multi-block days and holiday calendar with CSV import (1.1, 1.8); auto-close, auto-reopen, auto-assign (1.12–1.29); linking, sub-tasks, merge (0.23–0.25); live presence (0.26); bulk actions; global search Ctrl K across tickets/KB/catalog/assets (3.16); service catalog with 13 custom-field types; CSAT; ticket dossier export (1.4); 26 reports, scheduled report e-mails, TV dashboards.

**Base de conhecimento** — editor with autosave, revisions and side-by-side compare/restore (2.0, 3.14); sections up to 4 levels, drag-and-drop organizer (2.7, 3.8); private articles and group ownership, "quem tem acesso" audit (2.36, 3.12); public help center per company at `<empresa>.kb.capydesk.com.br` with own theme and dark mode (2.21+); suggested articles inside tickets, promote ticket to article (2.20); "Foi útil?", top articles, searches without results, stale-article flags (2.21, 3.13); pt-BR/en translation pairs (2.23). **AI (ativável por empresa):** answers with mandatory citations, knowledge-gap detection, draft article from ticket, translate to draft; company may bring its own key (2.22–2.23). AI is pitched as KB-only.

**Ativos** — inventory with QR labels and public QR page; custody by user or group with acknowledgement and printable termo de responsabilidade (2.37); repair orders with vendor, loaner, documents and timeline, overdue digest (2.38–2.41); "Meus equipamentos" for employees (2.37); offboarding: return everything a user holds (2.39); assign/return by scanning the label in the app (3.6); four asset/repair reports (2.39).

**Automação** — "Regras de Chamados" with nested AND/OR/NOT and 60 condition subjects (2.65–2.72); time-based rules and delayed actions with an impact preview (2.75, off by default); e-mail action with placeholders (2.76); "Por que não disparou?" explainer and per-ticket automation timeline (2.70, 2.73); loop and e-mail-flood protection (2.68). Do not use the old name "Automação" for a rule type.

**Integrações e BI** — public REST API: 21 routes, 11 scopes, per-key integration accounts that do not consume agent seats, per-key rate limits (4.1–4.3); signed outbound webhooks for ticket.created / ticket.updated / comment.created with retries (up to 12 in 24 h) (4.2); read-only Query API with incremental reads and a ready Power BI template (1.16+, 4.2); Jira transfer and sync. Do not mention TodoOffice.

**Segurança e LGPD** — per-company data isolation enforced in the database (Postgres row-level security) (2.13); SSO and SCIM provisioning with Microsoft Entra ID (only Entra — no SAML/Google/Okta claim); LGPD anonymization 30 days after a deletion request (3.5); file-type checking by content (2.33); CSP/HSTS, encrypted secrets; audited support access requiring a stated reason, 2FA for platform administrators, audit log (3.20–3.21); encrypted backups; own SMTP option (1.23). **No** SOC2, ISO, uptime SLA or "24/7" claims. No end-user 2FA claim.

### Claims that must not appear anywhere

Plan/tier names or per-plan feature lists; trial day counts; Omnichannel; Teams/Slack; e-mail-to-ticket; AI routing/prioritization; push notifications; offline mode; depreciation; software/license inventory; SOC2/ISO; uptime guarantees; 24/7 support; customer counts; ratings; any customer logo or quote.

## "Como começar" section (replaces the plans/pricing section)

Decided with the user on 2026-12-04: the four-tier proposal (`docs/precificacao/2026-10-02-proposta-de-precos.md`) is **not** published. Its tiers are unapproved and the product cannot enforce them today (plan flags are stored but not read; no flags exist for public KB, custody, TV, scheduled reports; the production trial is the `Trial` plan, 5 agents, read-only on expiry).

The home gets a "Como começar" block (anchor `#comecar`) instead:

```
[Teste grátis]  create your workspace in minutes, invite your team, no card
                (copy must not state a day count or plan name; trial length is not confirmed)
[Demonstração]  talk to us / schedule a walkthrough → #contato
[Planos e preços] "Planos e preços em breve — fale com a gente para condições de lançamento." → #contato
```

- No tier names, no per-tier feature lists, no quotas, no prices anywhere on the site.
- Module pages have **no** "Disponibilidade" block. Features that are opt-in per company (waiting states, time-based rules, KB AI) may say "ativável por empresa" but never name a plan.
- CTA wording site-wide: "Teste grátis" (no "14 dias").
- When plans are approved later, a plans section is added to the home; it is out of scope here.

## Shared chrome

New `js/site-chrome.js` renders the nav and footer into placeholder elements (`<header id="site-nav">`, `<footer id="site-footer">`) on every page, with its own pt/en strings, reusing `js/lang.js` for the current language and exposing a hook so each page's own `setLanguage` re-renders chrome text. The signup and legal pages switch to it so all nine pages share one nav/footer. Mobile menu behaviour moves into it.

Per-page content strings stay in each page's own `translations` object (existing pattern). The old fake-trial modal remnants, cookie banner behaviour and back-to-top button are kept only if still used; dead code from removed sections (stats counters, testimonials, billing toggle) is deleted.

## Screenshots

All web and app imagery must be **v3** (post-2026-09-21) and contain **only fictitious data**.

- Capture source: the product's local dev stack (`/home/lcpj/git/capydesk`, `docker compose -f docker-compose.dev.yml up -d` + `bun run dev` backend + frontend dev server), on a **fresh** database seeded with a fictitious company. Never reuse a database seeded before v3.17.2 (it carried real integration secrets); keep SMTP/SSO/Jira seed integrations OFF (no `SEED_SMTP_HOST` etc.).
- Fictitious dataset: a made-up company (e.g. "Capivara Logística S.A."), ~8 agents, ~40 requesters, ~150 tickets across statuses/categories with plausible Brazilian IT text, SLA policies, ~30 assets with custody and 2–3 repair orders, ~20 KB articles in a few sections (pt and en), a handful of rules, one API key. Existing product seed scripts (`backend/scripts/seed-*.ts`, `docs/kb/*/` seeding) may be reused or adapted; the dataset script lives in the product repo's scratch or in this repo under `tools/` — builder's call, but nothing is committed to the product repo without asking.
- Capture with Playwright at a fixed viewport (1440×900 desktop, @2x), light theme, both pt-BR and en UI. One hero shot per module plus 2–3 feature shots each; one dashboard shot for the home hero and OG image.
- KB AI screenshots (decided with the user): real answers-with-citations, gap detection and AI draft, captured on the dev stack. The user supplies an OpenRouter key at capture time; it goes only into the dev backend's local env (never committed, never in this repo, never echoed in logs or transcripts) and is removed after capture. Enable `kbAi` only on the fictitious tenant. Expected spend: cents. Never mock or hand-write AI output.
- Mobile imagery: reuse `assets/store-screenshots/3.0.0/` (pt-BR and en-US) from the product repo.
- Output to `images/v2/<module>/<name>.<lang>.webp` (with PNG fallback only for the OG image). Old `images/screenshot_*` and `images/web_*` files are deleted once unreferenced.
- Pages swap the image `src` by language like they swap text.

## Copy and i18n

- Tone: direct, concrete, Brazilian-Portuguese first; English is a faithful translation, not a rewrite.
- Every module page and the home get unique `<title>`, meta description, OG tags (OG image per module = its hero shot) and `<link rel="alternate" hreflang>` is not used (same URL both languages).
- `sitemap.xml` and `robots.txt` added listing all pages.

## Verification

- Existing `node --test tests/` suite still passes (lang, signup payload, signup validate).
- Every page renders in both languages with no missing keys (a small test or script that diffs pt/en key sets per page and checks every `data-i18n` key exists).
- Link check: no `href="#"`, every internal link resolves to a file in the repo.
- Claim audit: grep the built pages for the forbidden-claims list above.
- Manual pass at 375 px and 1440 px in a browser for each page.

## Left to the builder

- Exact copy wording within the facts above.
- Icon choices, image crops, section ordering inside the module template.
- Whether the "Recursos" nav item is a dropdown or a mega-menu.
- How the fictitious dataset is generated (adapting existing seed scripts vs. API calls against the dev backend).

## Calls made by Claude (not explicitly decided by the user — check these)

- Shared nav/footer via `js/site-chrome.js`, also adopted by signup and legal pages.
- Module page slugs in Portuguese under `/recursos/`; English via the same URLs.
- Footer links without a real destination (Documentação, Central de Ajuda, Status, API docs) are removed rather than pointed somewhere.
- "Segurança" footer link → the security module page.
- Trial CTAs drop the "14 dias" (trial length in production not confirmed).
- Mobile imagery reuses the product's v3 store screenshots.
- Fictitious company and dataset shape (≈8 agents, 40 requesters, 150 tickets, 30 assets, 20 KB articles).
- `sitemap.xml` + `robots.txt` added.
