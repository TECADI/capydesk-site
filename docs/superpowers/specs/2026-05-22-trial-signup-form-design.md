# Trial signup form — design spec

**Date:** 2026-05-22
**Repo:** `capydesk-site` (the institutional / marketing site, served at `capydesk.com.br`)
**Status:** Design approved; awaiting written-spec review before implementation plan.

## Context

CapyDesk platform v1.22.0+ ships the self-service trial-signup contract. The platform owns the verification email, the `/verify-email/:token` page, tenant provisioning, and all post-signup UX. This marketing site owns the form the prospect fills in, the success state ("check your email"), the resend affordance, and graceful failure UX.

The full API contract — payload schema, validation rules, status codes, rate limits, CORS notes — lives in `trial-signup-marketing-handover.md` in this repo's root. This spec assumes that document as authoritative on the platform contract and only documents the marketing-site decisions on top of it.

The contract endpoint used here is `POST https://app.capydesk.com.br/api/auth/signup` (resend at `/api/auth/signup/resend`). This URL was confirmed during brainstorming and supersedes the placeholder host in the handover doc.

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
- `js/lang.js` — ~15-line helper exporting `getLang()` (read `localStorage['capydesk-lang']`, fall back to `navigator.language.startsWith('pt') ? 'pt' : 'en'`) and `setLang(lang)` (write the value and dispatch a `capydesk-lang-change` event for page-local code to re-render on).

**Modified**
- `index.html`:
  - Load `js/lang.js` near the top of the inline script block.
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
| 7 | `country` | `<select>` | no | `'BR'` | one of the 15 ISO-2 codes or null (for "Outro") |
| 8 | `language` | radio pair | no | from `getLang()` | `'pt-BR'` or `'en'` |

**Hidden / auto-sent:** `timezone` from `Intl.DateTimeFormat().resolvedOptions().timeZone`. All other optional fields per the contract (`website`, `phone`, `primaryContactEmail`, `addressLine1`, `addressLine2`, `city`, `stateRegion`, `postalCode`, `taxId`) are sent as explicit `null`.

**Industry options** (8 per handover): Tech, Retail, Healthcare, Finance, Education, Government, Manufacturing, Other. Labels translated; submitted values are the English strings.

**Country options** (15 + Outro): BR, AR, CL, CO, MX, PE, UY, US, CA, GB, PT, ES, DE, FR — plus "Outro / Other" which submits `null`. Default: `BR`.

**Empty-to-null coercion:** any empty optional string is coerced to `null` before submission (so the placeholder option on `industry` is not transmitted as `""`).

### State machine

```
idle  ──submit──►  submitting  ──202──►  sent
                       │                   │
                       │                   └──resend──► submitting  → toast on return, button disabled 60s
                       │
                       ├──400──► error_field   (re-render form, message under offending field)
                       ├──429──► error_rate    (banner above form)
                       ├──5xx──► error_server  (banner above form with "Tentar novamente")
                       └──network─► error_network (same banner as 5xx)
```

### Submit handler behavior

1. Client-side validation runs first. On failure: inline error under the offending field, focus the first one, no POST.
2. Disable the submit button, swap label to "Enviando…" with a spinning Material Symbols `progress_activity` icon.
3. Build the payload from form state, applying the empty-to-null coercion and adding `timezone` + nulled optional fields.
4. `fetch(PLATFORM_API + '/api/auth/signup', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload) })`, wrapped in an `AbortController` with a 15-second timeout.
5. Branch on `res.status`:
   - `202` → transition to `sent`.
   - `400` → parse `{error}`. Best-effort substring match against known field names ("email", "firstName", "lastName", "companyName", "industry", "companySize", "country", "language", "website") to attach the message under that field. If no field name appears in the message, show as a global banner. The platform's exact 400 message format is not contractually documented; treat the message as opaque human-readable text.
   - `429` → rate banner.
   - any other 4xx/5xx → server banner.
   - thrown exception → network banner.
6. No artificial delay. The platform already normalizes to ≥200ms.

### Success view

Replaces the form in-place (no navigation). Contents:

- Mascot illustration (`images/capydesk_balao.png`, sized smaller than the home hero).
- Heading: "Confira seu e-mail" / "Check your email".
- Body: "Enviamos um link de verificação para **{email}**. Pode levar até 30 segundos para chegar."
- Microcopy: "Próximo passo: clique no link e escolha uma senha. Leva 30 segundos."
- Resend link: "Não recebeu? **Reenviar e-mail**" — POSTs `{email: form.email}` to `/api/auth/signup/resend`, shows a toast "E-mail reenviado. Verifique sua caixa em até 30 segundos.", disables itself for 60 seconds with a visible countdown ("Reenviar em 45s"). The 60s client cooldown is intentionally more conservative than the platform's 3-per-15-min cap.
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
- **Mascot:** `images/capydesk_balao.png` positioned `absolute bottom-[-40px] right-[-30px]` relative to the card, `z-0` so it sits behind the card's edges (Contextual Guide pattern from DESIGN.md §5).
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
| `signup_consent` | Ao criar sua conta você concorda com os [Termos](/terms) e a [Política de Privacidade](/privacy). | By creating your account you agree to the [Terms](/terms) and [Privacy Policy](/privacy). |
| `signup_sent_title` | Confira seu e-mail | Check your email |
| `signup_sent_body` | Enviamos um link de verificação para **{email}**. Pode levar até 30 segundos para chegar. | We sent a verification link to **{email}**. It can take up to 30 seconds to arrive. |
| `signup_sent_next` | Próximo passo: clique no link e escolha uma senha. Leva 30 segundos. | Next step: click the link and pick a password. Takes 30 seconds. |
| `signup_resend` | Reenviar e-mail | Resend email |
| `signup_resend_cooldown` | Reenviar em {n}s | Resend in {n}s |
| `signup_resend_toast` | E-mail reenviado. Verifique sua caixa em até 30 segundos. | Email resent. Check your inbox within 30 seconds. |
| `signup_error_rate` | Recebemos muitos cadastros da sua rede. Aguarde alguns minutos e tente novamente. | Too many signups from your network. Please wait a few minutes. |
| `signup_error_server` | Algo deu errado do nosso lado. Tente novamente em instantes. | Something went wrong on our end. Try again shortly. |
| `signup_error_network` | Sem conexão. Verifique sua internet e tente novamente. | No connection. Check your internet and try again. |
| `signup_error_invalid_email` | E-mail inválido. | Invalid email. |
| `signup_error_required` | Campo obrigatório. | Required field. |
| `signup_back` | Voltar para o site | Back to the site |
| `signup_header_login` | Entrar | Sign in |

Industry option labels (8) and country option labels (15) are also bilingual; their submitted values are stable identifiers (English strings for industry, ISO-2 codes for country).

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

## Known follow-ups (not blocking this work)

1. `/terms` and `/privacy` pages do not yet exist. The inline consent notice links to them anyway. Before this ships to prod, either the pages need to exist or the links need to be temporarily redirected to a placeholder. Tracked separately.
2. The "Agendar Demo" CTA on the home page still anchors to `#contact`. Out of scope.
3. If the marketing site needs to live on both `capydesk.com.br` and `www.capydesk.com.br`, both origins must be on the platform's `SIGNUP_CORS_ORIGINS`. Confirm hostname strategy with infra before launch.
4. If signup spam emerges, the joint plan with the platform team is Cloudflare Turnstile — coordinate at both layers, not just the form.
