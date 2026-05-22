# Trial signup form — design spec

**Date:** 2026-05-22
**Repo:** `capydesk-site` (the institutional / marketing site, served at `capydesk.com.br`)
**Status:** Design approved; awaiting written-spec review before implementation plan.

## Context

CapyDesk platform v1.22.0+ ships the self-service trial-signup contract. The platform owns the verification email, the `/verify-email/:token` page, tenant provisioning, and all post-signup UX. This marketing site owns the form the prospect fills in, the success state ("check your email"), the resend affordance, and graceful failure UX.

The full API contract — payload schema, validation rules, status codes, rate limits, CORS notes — lives in `trial-signup-marketing-handover.md` in this repo's root. This spec assumes that document as authoritative on the platform contract and only documents the marketing-site decisions on top of it.

The contract endpoint used here is `POST https://app.capydesk.com.br/api/auth/signup` (resend at `POST https://app.capydesk.com.br/api/auth/signup/resend`). **This deviates from the handover doc on two axes:** (1) the host (the doc says `<platform-host>` as a placeholder; the platform owner confirmed `app.capydesk.com.br`), and (2) the path prefix — the doc says `/auth/signup`, but the production HTTP router mounts the auth routes under `/api`. The platform owner confirmed both during brainstorming on 2026-05-22 and they supersede the handover doc. Implementation must use the `/api/`-prefixed paths verbatim.

**Verified via curl on 2026-05-22 (Task 1 smoke):**

| Endpoint | Verified status / shape |
|---|---|
| `POST /api/auth/signup` | Returns `422 Unprocessable Entity` (NOT 400) for validation errors. Body: `{"type":"validation","on":"body","found":{<payload-echo>}}` — echoes the submitted payload, no per-field error info, no human-readable message. |
| `POST /api/auth/signup/resend` | Returns `400 Bad Request` for validation errors per the handover doc. Body: `{"error":"<message>"}`. |
| CORS | `Access-Control-Allow-Origin: https://www.capydesk.com.br` is set on both endpoints — origin allow-list verified, no platform-team coordination needed. |

The signup endpoint's 422 shape means the "best-effort substring-match the message to a field" strategy is unworkable for that endpoint — there is no message. The form's client-side validator (see `js/signup-validate.js`) is therefore the primary defense; a 422 from the server indicates either a subtle server-side rule we don't check, an issue with an auto-sent field, or a payload-construction bug. UX is a generic "please double-check your details" banner for 422.

## Goals

- Replace the existing fake "Teste Grátis" modal with a real signup flow that hits the platform API.
- Honor LGPD with an inline consent notice (links to `/terms` and `/privacy`; pages do not yet exist — flagged below).
- Keep the look and feel of the existing brand (Modern Executive Editorial per `DESIGN.md`) while creating a focused conversion surface.
- Preserve bilingual (pt-BR / en) parity with the rest of the site, with the user's language choice carrying across page navigation.

## Non-goals

- Building the `/terms` and `/privacy` pages (placeholder links only).
- Adding a CAPTCHA — rate-limiting lives on the platform per the handover. If spam materializes, the joint plan is Cloudflare Turnstile coordinated with the platform team.
- Rewiring the "Agendar Demo" CTA (it remains an anchor to `#contact`).
- Any change to the platform side. This is purely a marketing-site change.
- Form-data localStorage backup (the platform's pending-signup row is the backup; the user can use Resend).

## Architecture

### Files

**New**
- `signup/index.html` — the dedicated signup page, served at `https://www.capydesk.com.br/signup/`. Self-contained: its own `<head>`, its own copy of the Tailwind config block from `index.html`, its own scoped JS for form state.

**Asset path discipline.** Because `signup/index.html` lives one directory deep, every reference to a shared asset (JS, image, CSS, link) MUST use a **root-relative** path starting with `/`. For example: `<script src="/js/lang.js"></script>`, `<img src="/images/capydesk_balao.png">`, `<a href="/">Voltar</a>`, `<a href="/terms">Termos</a>`. Bare relative paths like `js/lang.js` or `images/foo.png` would resolve to `/signup/js/lang.js` and `/signup/images/foo.png` and 404. The existing `index.html` at the repo root uses bare relative paths because it sits at the root; the new page must not blindly copy that pattern. When updating `index.html` to point CTAs at `signup/`, the bare relative `href="signup/"` is correct from the root page (resolves to `/signup/`).
- `js/lang.js` — small helper loaded as a **plain (non-module) script** (`<script src="/js/lang.js"></script>` from any page; root-relative). It assigns two functions to `window`:
  - `window.getLang()` — returns `'pt'` or `'en'` (the existing site's page-language tokens). Reads `localStorage['capydesk-lang']`; falls back to `navigator.language.startsWith('pt') ? 'pt' : 'en'`.
  - `window.setLang(lang)` — writes the value to localStorage and dispatches a `capydesk-lang-change` `CustomEvent` on `window` for page-local code to re-render on.
  The page-language token (`'pt'` / `'en'`) is intentionally distinct from the **API locale** value the signup form sends. See "Language: page token vs API locale" below for the explicit mapping. No ES module syntax — the existing site has inline `onclick=` handlers calling `setLanguage(...)` globals, which would break under module scripts.

**Modified**
- `index.html`:
  - Load `/js/lang.js` (root-relative) near the top of the inline script block.
  - On page load, initialize language from `getLang()` instead of hard-coded `'pt'`.
  - Modify the existing `setLanguage()` to call `setLang()` so the choice persists.
  - **Retire the trial modal:** remove the `modal_trial_*` translation keys in both `pt` and `en` dictionaries, remove the `if (type === 'trial')` branch in the modal renderer, remove the `handleModalForm` trial path. The login modal stays.
  - **Rewire every "Teste Grátis" CTA** — 5 buttons in total (nav desktop line 272, nav mobile line 287, hero line 307, plan basic line 544, plan pro line 569) — from `<button onclick="openModal('trial')">…</button>` to `<a href="signup/">…</a>`. Preserve all existing classes verbatim so the visual output is byte-equivalent. The `nav_trial`, `hero_cta_trial`, `plan_basic_cta`, `plan_pro_cta` translation keys all stay.

### Form fields

Eight visible inputs, in submission order:

| # | Field | Type | Required | Default | Validation |
|---|---|---|---|---|---|
| 1 | `email` | `input[type=email]` | yes | empty | non-empty, `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, ≤254 chars |
| 2 | `firstName` | text | yes | empty | non-empty trimmed, ≤100 chars |
| 3 | `lastName` | text | yes | empty | non-empty trimmed, ≤100 chars |
| 4 | `companyName` | text | yes | empty | non-empty trimmed, ≤255 chars |
| 5 | `industry` | `<select>` | no | "" (placeholder "Selecione…") | one of the 8 enum values or null |
| 6 | `companySize` | `<select>` | no | "" (placeholder) | one of `1-10` / `11-50` / `51-200` / `201-1000` / `1000+` or null |
| 7 | `country` | `<select>` | no | `'BR'` | one of the 14 ISO-2 codes or null (for "Outro") |
| 8 | `language` | radio pair | no | from `getLang()`, mapped via the table below | `'pt-BR'` or `'en'` |

**Language: page token vs API locale.** The site's existing page-language tokens are `'pt'` and `'en'` (see `index.html` `currentLang`). The platform's signup-payload `language` enum is `'pt-BR'` and `'en'`. The signup form maps as follows when initializing the radio default from `window.getLang()` and when serializing the chosen radio value into the payload:

| page token (`getLang()`) | radio default value sent to API |
|---|---|
| `'pt'` | `'pt-BR'` |
| `'en'` | `'en'` |

The radio input `value=` attributes are `'pt-BR'` and `'en'` directly (the API values), so submission can read the value attribute without a second mapping step. The radio labels render the human-readable bilingual strings (Português / English).

**Hidden / auto-sent:** `timezone` from `Intl.DateTimeFormat().resolvedOptions().timeZone`. All other optional fields per the contract (`website`, `phone`, `primaryContactEmail`, `addressLine1`, `addressLine2`, `city`, `stateRegion`, `postalCode`, `taxId`) are sent as explicit `null`.

**Industry options** (8 per handover): Tech, Retail, Healthcare, Finance, Education, Government, Manufacturing, Other. Labels translated; submitted values are the English strings.

**Country options** (14 ISO-2 codes + "Outro"): BR, AR, CL, CO, MX, PE, UY, US, CA, GB, PT, ES, DE, FR — plus "Outro / Other" which submits `null`. Default selection: `BR`.

**Empty-to-null coercion:** any empty optional string is coerced to `null` before submission (so the placeholder option on `industry` is not transmitted as `""`).

### State machine

```
idle  ──submit──►  submitting  ──202──►  sent ◄────────────┐
                       │                   │               │
                       │                   └──resend─►  resending
                       │                                   │
                       │                                   ├──202──► success toast,
                       │                                   │         button cooldown 60s,
                       │                                   │         return to `sent`
                       │                                   │
                       │                                   ├──429──► error toast (rate),
                       │                                   │         button cooldown 60s,
                       │                                   │         return to `sent`
                       │                                   │
                       │                                   ├──5xx──► error toast (server),
                       │                                   │         button cooldown 5s,
                       │                                   │         return to `sent`
                       │                                   │
                       │                                   └──network─► error toast (network),
                       │                                                button cooldown 5s,
                       │                                                return to `sent`
                       │
                       ├──422──► error_validation (banner: please double-check your details)
                       ├──400──► error_validation (banner: same as 422 — fallback for resend or contract changes)
                       ├──429──► error_rate       (banner above form)
                       ├──5xx──► error_server     (banner above form with "Tentar novamente")
                       └──network─► error_network (same banner as 5xx)
```

**Cooldown rationale.** The 60s cooldown after `202` or `429` is intentional: 202 means "we just sent the email — no point spamming", and 429 means "the platform already throttled us — back off." The 5s cooldown after `5xx`/network errors is short because the user should be allowed to retry quickly when the failure is on our side and unrelated to abuse. **The cooldown timer is decoupled from response success** — every resend attempt sets some cooldown; the duration depends on the outcome.

### Submit handler behavior

1. Client-side validation runs first. On failure: inline error under the offending field, focus the first one, no POST.
2. Disable the submit button, swap label to "Enviando…" with a spinning Material Symbols `progress_activity` icon.
3. Build the payload from form state, applying the empty-to-null coercion and adding `timezone` + nulled optional fields.
4. `fetch(PLATFORM_API + '/api/auth/signup', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload) })`, wrapped in an `AbortController` with a 15-second timeout.
5. Branch on `res.status`:
   - `202` → transition to `sent`.
   - `422` → validation banner above the form (`signup_error_validation`). The server returns `{type:'validation', on:'body', found:{<echo>}}` with no per-field info, so we cannot attach inline errors. The client-side validator should catch nearly all real user input problems before submit; a 422 means something subtle (e.g., a server-side rule we don't mirror) — surface a generic prompt to double-check details. Do **not** render the `found` echo back to the user.
   - `400` → same validation banner. The signup endpoint does not return 400 today; this branch exists as a safety net for the resend endpoint (which does return 400 with `{error}` per the handover) and for any future contract change. If the body has a `{error: <string>}` shape, the renderer MAY prefer that string over the generic copy, set via `textContent` per the untrusted-string rules.
   - `429` → rate banner (`signup_error_rate`).
   - any other 4xx/5xx → server banner (`signup_error_server`).
   - thrown exception → network banner (`signup_error_network`).
6. No artificial delay. The platform already normalizes to ≥200ms.

### Untrusted-string handling (XSS / correctness)

All dynamic strings that originate outside the spec-controlled translation dictionaries MUST be inserted via `textContent` or DOM-node construction, never via `innerHTML` or template-literal HTML interpolation.

**Translation dictionaries are plain text.** No string in the `pt` or `en` translation dictionary contains markdown, HTML tags, or template placeholders to be parsed. Rich text (bold spans, link anchors) is composed by the page-local renderer via explicit DOM `createElement` calls. The renderer takes plain-text fragments from the dictionary and structural elements (anchors, strong tags) it builds itself, then assembles them with `appendChild`.

**Concrete composition rules:**

- **Success body** — render as a `<p>` containing, in order:
  1. A `Text` node with `signup_sent_body_prefix` + a single space.
  2. A `<strong>` whose `textContent` is the user's submitted email (read back from form state, never from a URL parameter or platform response).
  3. A `Text` node with `signup_sent_body_suffix`.

- **LGPD consent** — render as a `<p>` containing, in order:
  1. `Text(signup_consent_prefix + " ")`.
  2. `<a href="/terms">` whose `textContent` is `signup_consent_terms`.
  3. `Text(" " + signup_consent_middle + " ")`.
  4. `<a href="/privacy">` whose `textContent` is `signup_consent_privacy`.
  5. `Text(signup_consent_suffix)`.

- **Resend cooldown label** — the button label during cooldown is composed by plain string concatenation, not template parsing. Dictionary values do not contain leading/trailing whitespace; the renderer inserts whitespace explicitly. The button's `textContent` is set to exactly: `signup_resend_cooldown_prefix + " " + String(remainingSeconds) + signup_resend_cooldown_suffix`. Note the space sits between prefix and number only — the suffix is concatenated tight against the number so the rendered output is `Reenviar em 60s` / `Resend in 60s` (not `60 s`). The numeric value is the only dynamic piece; everything else is plain text from the dictionary. No `{}` placeholder parsing is performed anywhere.

- **Platform 400 error message** — set the target node's `textContent` to the raw string. Never `innerHTML`-assign. The handover doc does not constrain the message to plain text.

- **Field labels, placeholders, button labels** — direct `textContent` or `placeholder=` assignment from the dictionary. Plain text only.

This applies to every dynamic value the platform returns or the user types — assume the next contract change is hostile.

### Success view

Replaces the form in-place (no navigation). Contents:

- Mascot illustration (`/images/capydesk_balao.png` — root-relative per asset path discipline above; sized smaller than the home hero).
- Heading: "Confira seu e-mail" / "Check your email" (`signup_sent_title`).
- Body composed per the rules in "Untrusted-string handling": prefix text + `<strong>` with the user's email + suffix text. Rendered as: "Enviamos um link de verificação para **\<typed-email\>**. Pode levar até 30 segundos para chegar." where the bold span is a real `<strong>` DOM node.
- Microcopy: "Próximo passo: clique no link e escolha uma senha. Leva 30 segundos."
- Resend area: a `<p>` containing the prompt text (`signup_resend_prompt`) followed by a `<button>` whose default label is `signup_resend`. Clicking the button POSTs `{email: form.email}` to `/api/auth/signup/resend`. On `202` it shows the success toast and starts the 60s cooldown; on `429` it shows the rate toast and starts the 60s cooldown (same as 202: don't pile on); on `5xx`/network it shows the matching error toast and starts a 5s cooldown so the user can retry quickly when the failure is on our side. During cooldown the button is disabled and its `textContent` is the composed cooldown label (see Untrusted-string handling). When cooldown reaches 0 the button is re-enabled and its label restored to `signup_resend`. The 60s client cooldown after 202/429 is intentionally more conservative than the platform's 3-per-15-min cap.
- Footer link: "Voltar para o site" → `/`.

First heading receives focus on transition to `sent` so screen readers announce the state change.

## Visual design

Focused-conversion layout per Section 5 of `DESIGN.md`. Brand cues present (color, typography, mascot peek) but stripped of nav distractions.

```
┌──────────────────────────────────────────────────────────────┐
│  [logo]                              [PT-BR | EN]  Entrar →  │  slim header, 64px
├──────────────────────────────────────────────────────────────┤
│  surface (#FAF9FD) background, subtle radial gradient        │
│  top-right pulling toward primary-container                  │
│                                                              │
│              ┌──────────────────────────────────┐            │
│              │  Comece seu teste grátis         │ card,      │
│              │  14 dias grátis. Sem cartão.     │ 480px      │
│              │                                  │ max-w      │
│              │  [Email]                         │            │
│              │  [Nome]      [Sobrenome]         │            │
│              │  [Empresa]                       │            │
│              │  [Setor ▾]   [Tamanho ▾]         │            │
│              │  [País ▾]                        │            │
│              │  Idioma: (•) PT-BR  ( ) EN       │            │
│              │  [  Criar conta grátis     →  ]  │            │
│              │  Ao criar você concorda com os   │            │
│              │  Termos e Política de Privacidade│            │
│              └──────────────────────────────────┘            │
│              capivara peeking from bottom-right of card      │
├──────────────────────────────────────────────────────────────┤
│  © 2026 CapyDesk · Termos · Privacidade · Contato            │  1-line footer
└──────────────────────────────────────────────────────────────┘
```

Concrete styling:
- **Card:** `bg-surface-container-lowest` on `surface` background (tonal layering, no border), `rounded-2xl`, `p-8 md:p-10`, ambient shadow `shadow-[0_8px_40px_-12px_rgba(26,28,30,0.08)]`.
- **Inputs:** `bg-surface-container-low border-none rounded-xl p-4 focus:ring-2 focus:ring-secondary/30` — matches the modal style being retired so visual vocabulary is consistent.
- **Submit button:** gradient `from-primary to-primary-container`, `rounded-xl`, Plus Jakarta Sans, `text-lg`, full-width on mobile / auto on desktop. Matches the home hero CTA.
- **Mascot:** `/images/capydesk_balao.png` (root-relative) positioned `absolute bottom-[-40px] right-[-30px]` relative to the card, `z-0` so it sits behind the card's edges (Contextual Guide pattern from DESIGN.md §5).
- **Mobile:** card becomes full-width with `p-6`; name fields stack; mascot moves to a small badge above the heading.
- **No dark-mode toggle** on signup — matches the home page (which doesn't expose one to users either, even though the CSS supports it).

## i18n strings

| Key | pt-BR | en |
|---|---|---|
| `signup_title` | Comece seu teste grátis | Start your free trial |
| `signup_subtitle` | 14 dias grátis. Sem cartão de crédito. | 14 days free. No credit card. |
| `signup_email` | E-mail corporativo | Work email |
| `signup_first_name` | Nome | First name |
| `signup_last_name` | Sobrenome | Last name |
| `signup_company` | Empresa | Company |
| `signup_industry` | Setor | Industry |
| `signup_industry_placeholder` | Selecione um setor | Select an industry |
| `signup_size` | Tamanho da empresa | Company size |
| `signup_size_placeholder` | Selecione o tamanho | Select a size |
| `signup_country` | País | Country |
| `signup_country_other` | Outro | Other |
| `signup_language` | Idioma do produto | Product language |
| `signup_submit` | Criar conta grátis | Create free account |
| `signup_submitting` | Enviando… | Submitting… |
| `signup_consent_prefix` | Ao criar sua conta você concorda com os | By creating your account you agree to the |
| `signup_consent_terms` | Termos de Uso | Terms of Use |
| `signup_consent_middle` | e a | and the |
| `signup_consent_privacy` | Política de Privacidade | Privacy Policy |
| `signup_consent_suffix` | . | . |
| `signup_sent_title` | Confira seu e-mail | Check your email |
| `signup_sent_body_prefix` | Enviamos um link de verificação para | We sent a verification link to |
| `signup_sent_body_suffix` | . Pode levar até 30 segundos para chegar. | . It can take up to 30 seconds to arrive. |
| `signup_sent_next` | Próximo passo: clique no link e escolha uma senha. Leva 30 segundos. | Next step: click the link and pick a password. Takes 30 seconds. |
| `signup_resend_prompt` | Não recebeu? | Didn't get it? |
| `signup_resend` | Reenviar e-mail | Resend email |
| `signup_resend_cooldown_prefix` | Reenviar em | Resend in |
| `signup_resend_cooldown_suffix` | s | s |
| `signup_resend_toast` | E-mail reenviado. Verifique sua caixa em até 30 segundos. | Email resent. Check your inbox within 30 seconds. |
| `signup_resend_error_rate` | Aguarde alguns minutos antes de tentar de novo. | Please wait a few minutes before trying again. |
| `signup_resend_error_server` | Não conseguimos reenviar agora. Tente em alguns segundos. | We couldn't resend just now. Try again in a few seconds. |
| `signup_resend_error_network` | Sem conexão. Verifique sua internet. | No connection. Check your internet. |
| `signup_error_validation` | Verifique seus dados e tente novamente. | Please double-check your details and try again. |
| `signup_error_rate` | Recebemos muitos cadastros da sua rede. Aguarde alguns minutos e tente novamente. | Too many signups from your network. Please wait a few minutes. |
| `signup_error_server` | Algo deu errado do nosso lado. Tente novamente em instantes. | Something went wrong on our end. Try again shortly. |
| `signup_error_network` | Sem conexão. Verifique sua internet e tente novamente. | No connection. Check your internet and try again. |
| `signup_error_invalid_email` | E-mail inválido. | Invalid email. |
| `signup_error_required` | Campo obrigatório. | Required field. |
| `signup_back` | Voltar para o site | Back to the site |
| `signup_header_login` | Entrar | Sign in |

Industry option labels (8) and country option labels (14 + "Outro") are also bilingual; their submitted values are stable identifiers (English strings for industry, ISO-2 codes for country; "Outro" submits `null`).

## Testing approach

The implementation plan will turn these into actual steps; this section captures intent.

**Local manual smoke (pre-merge):**
- Serve the directory with `python -m http.server` and open `http://localhost:8000/signup/`.
- Verify visual layout matches the design on desktop and mobile widths.
- Verify language toggle persists across navigation between `/` and `/signup/`.
- Verify validation: empty required fields, malformed email.
- Fill the form with a real test email; submit. Confirm a 202 in the network tab and the success view rendering.
- Trigger the resend link; confirm toast + 60s countdown disable.
- Verify resend cooldown doesn't fire a second request while disabled.

**Mock mode for dev iteration:**
- Add a `?mock=1` URL param that short-circuits `fetch` and returns a fake `{status: 202}` after 400ms. Lets us iterate on UI without polluting the real signup queue. Strictly a dev affordance — never linked from the UI.

**Browser matrix:** Chrome, Safari, Firefox, mobile Safari, mobile Chrome. Static + standard ES2020 — no exotic features.

**Accessibility:**
- Every input has a real `<label for=…>`.
- Tab order matches visual order.
- Enter submits.
- Error banners are `role="alert"`.
- Success heading is `tabindex="-1"` and receives `.focus()` on transition.

**CORS pre-flight (deploy gate):** confirm with the platform team that `https://www.capydesk.com.br` (and `https://capydesk.com.br` if both hostnames serve the marketing site) are on `SIGNUP_CORS_ORIGINS`. The handover document calls this out explicitly. A 403 from the browser on submit means CORS is wrong, not a bug in this code.

**Post-deploy smoke:**
- Submit a real email through the prod form.
- Receive the verification email within 30s.
- Click the link → land on `/verify-email/:token` on the platform app.
- Set a password → land authenticated.
- Coordinate with platform team to delete the smoke-test tenant.

## Launch-blocking prerequisites

These items are not implemented by this work but **must be resolved before the new `/signup/` page is exposed to public traffic**. The implementer should not flip the production CTAs to point at `/signup/` until each item is checked off.

1. **`/terms` and `/privacy` destinations.** The inline LGPD consent notice in this design links to `/terms` and `/privacy`. Those pages do not exist in this repo as of 2026-05-22. Before public launch, ONE of the following must be true:
   - (a) Real Terms-of-Use and Privacy-Policy pages live at `/terms/` and `/privacy/` on this same domain, OR
   - (b) The consent-text `<a>` `href` attributes are redirected to an existing canonical legal page (e.g. a Notion/Confluence external URL legal has approved), with the spec updated to reflect the actual hrefs used.

   Shipping the page with hrefs that 404 is explicitly not acceptable — it makes the LGPD notice dishonest. The implementation may set the hrefs to a temporary placeholder (e.g. `mailto:legal@capydesk.com.br`) for staging, but the launch checklist must require resolving this before traffic.

2. **CORS allow-list.** ✅ **VERIFIED 2026-05-22** via curl: both endpoints return `Access-Control-Allow-Origin: https://www.capydesk.com.br`. If the marketing site ever serves from the apex `https://capydesk.com.br` (no `www.`) in addition to the `www.` host, re-verify that hostname is also on the allow-list.

3. **Endpoint smoke.** ✅ **VERIFIED 2026-05-22** via curl. `POST /api/auth/signup` returns `422` for invalid payloads (NOT 404 — path is real). `POST /api/auth/signup/resend` returns `400` for invalid payloads (NOT 404). The `/api/` prefix is correct.

## Known follow-ups (not blocking this work)

1. The "Agendar Demo" CTA on the home page still anchors to `#contact`. Out of scope.
2. If signup spam emerges, the joint plan with the platform team is Cloudflare Turnstile — coordinate at both layers, not just the form.
