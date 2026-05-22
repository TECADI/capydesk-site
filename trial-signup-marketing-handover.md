# Handover — CapyDesk trial signup form for `capydesk.com`

> Audience: an engineering agent (human or LLM) extending the **CapyDesk
> institutional / marketing site** at `capydesk.com` to host the
> trial-signup form. The CapyDesk **platform** API is fully shipped
> (v1.22.0, deployed); only the form on the marketing site is missing.

---

## TL;DR

You're adding **one page** to the marketing site — a signup form. On
submit, it POSTs to the CapyDesk platform API (`https://<platform-host>/auth/signup`),
which queues a verification email. The user clicks the link in that
email and lands back on the **platform app** (not the marketing site)
to set their password and activate the workspace.

**You are NOT responsible for:**
- The email itself (template + delivery live on the platform)
- The `/verify-email/:token` page (lives on the platform app)
- Tenant provisioning (lives on the platform backend)
- Any post-signup UX (lives on the platform app)

**You ARE responsible for:**
- The form layout, validation, copy, and styling
- A "check your email" success state
- A "didn't get the email?" resend affordance
- A graceful error state if the API is unreachable

---

## The contract

### Endpoint

```
POST https://<platform-host>/auth/signup
Content-Type: application/json
Origin: https://capydesk.com
```

Replace `<platform-host>` with the production CapyDesk API host
(coordinate with the platform team — typically `app.capydesk.com` or
`api.capydesk.com`).

### Request payload (JSON)

| Field | Type | Required | Validation | Notes |
|---|---|---|---|---|
| `email` | string | **yes** | RFC 5322 email, max 254 chars | The prospect's address. Lowercased server-side. |
| `firstName` | string | **yes** | 1–100 chars | |
| `lastName` | string | **yes** | 1–100 chars | |
| `companyName` | string | **yes** | 1–255 chars | Slug auto-generated from this. |
| `industry` | string \| null | no | max 100 chars | Render as a dropdown (Tech / Retail / Healthcare / Finance / Education / Government / Manufacturing / Other) — free text but the platform UI assumes a finite list. |
| `companySize` | enum \| null | no | one of `'1-10'`, `'11-50'`, `'51-200'`, `'201-1000'`, `'1000+'` | Pure dropdown. |
| `website` | string \| null | no | http/https URL, max 500 chars | The platform UI hints "Include `https://` at the start" — do the same. |
| `phone` | string \| null | no | max 50 chars, free text | No E.164 enforcement. |
| `primaryContactEmail` | string \| null | no | RFC 5322 email, max 254 chars | Defaults to the admin's email if blank. Usually safe to omit from MVP form. |
| `country` | string \| null | no | ISO-2 (e.g. `'BR'`, `'US'`) | Render as a country dropdown. |
| `addressLine1` | string \| null | no | max 255 chars | Probably omit from MVP form. |
| `addressLine2` | string \| null | no | max 255 chars | Probably omit from MVP form. |
| `city` | string \| null | no | max 100 chars | Probably omit from MVP form. |
| `stateRegion` | string \| null | no | max 100 chars | Probably omit from MVP form. |
| `postalCode` | string \| null | no | max 20 chars | Probably omit from MVP form. |
| `taxId` | string \| null | no | max 100 chars | CNPJ / VAT / EIN — free text. Probably omit from MVP form. |
| `timezone` | string \| null | no | IANA name (e.g. `'America/Sao_Paulo'`) | Can default from the browser via `Intl.DateTimeFormat().resolvedOptions().timeZone`. |
| `language` | enum \| null | no | `'en'` or `'pt-BR'` | Used for the verification email locale. Default from `navigator.language`. |

**Recommended MVP form fields** (everything else can be filled in
later under Company Settings inside the app):

1. Email
2. First name
3. Last name
4. Company name
5. Industry (dropdown)
6. Company size (dropdown)
7. Country (dropdown)
8. Language (radio: English / Português)

That's 8 fields, a good balance between platform utility and form
abandonment. Address fields, phone, website, and tax ID are all
nullable — they can sit in Company Settings post-activation.

### **NO password field**

This is a deliberate security decision. The prospect sets their
password **after** clicking the verification link, on the
platform's `/verify-email/:token` page. Adding a password field to
the marketing form would re-introduce the pre-seed attack we
specifically avoided.

If the design wants to soften the friction, say something like:

> "Next step: check your email and pick a password. Takes 30 seconds."

### Response

The endpoint **always returns `202 Accepted`** with this body:

```json
{
  "message": "If the address is valid, a verification email has been sent."
}
```

That's the response shape for:

- Fresh email (provisioned)
- Email that already has a pending signup (token rotated, new email sent)
- Email that's already a verified user in another CapyDesk tenant (still creates a new pending row — CapyDesk allows the same email across tenants)
- Misconfigured platform (no plan flagged `is_default_trial` — no provisioning will happen, but the response is still 202 to preserve enumeration mitigation; the operator log carries the real error)

**Treat 202 as success.** Do not branch on response body. Do not try to
infer whether the email "exists" — the endpoint is intentionally
opaque to defeat enumeration probes.

### Other status codes

| Status | When | Your UX |
|---|---|---|
| `202` | Happy path (always) | "Check your email" success state |
| `400` | Malformed JSON, missing required field, invalid email format, invalid `country` length, invalid `companySize` value, invalid `language`, invalid `website` URL | Inline field-level error — re-display the form with the offending field highlighted. Body is `{"error": "<message>"}`. |
| `429` | Per-IP rate limit hit (5 signups / 15 min) | "We've received a lot of signups from your network. Please wait a few minutes and try again." Body: `{"error": "Too many signup attempts. Please try again later."}` |
| `5xx` | Platform outage | "Something went wrong on our end. We've been notified. Please try again in a few minutes." Optionally retry once after 2s before showing this. |

Network errors (no response at all) → same UX as 5xx.

### Timing

The endpoint normalizes its response to **at least 200ms**. Your client
form-submit handler should show a loading state for at least that
long; if you complete in 80ms it'll feel weird.

---

## Resend flow

### Endpoint

```
POST https://<platform-host>/auth/signup/resend
Content-Type: application/json
Origin: https://capydesk.com
```

### Request

Send **exactly one** of:

```json
{"email": "user@example.com"}
```

— or —

```json
{"token": "<the-verification-token-from-the-link>"}
```

The `{email}` branch is what you want on the marketing site's
"didn't get the email?" link. The `{token}` branch is used by the
in-app `VerifyEmailPage` and isn't relevant to you.

Sending both, or neither, returns `400`.

### Response

Same 202 envelope as `/auth/signup` regardless of whether the email
was found. Same rate-limiting (3 / 15 min per IP). Same 200ms timing.

### UX

After the user submits the initial form and lands on the "check
your email" state, show a footer link like:

> *Didn't get the email? Check your spam folder, or [send it again](#).*

The link should:

1. Repeat the user's email back to them (so they know it's not a typo)
2. POST to `/auth/signup/resend` with `{email: "<their-address>"}`
3. Show a confirmation toast: "Email resent. Please wait up to 30 seconds."
4. Disable itself for 60s after click (the platform rate limit is 3 per 15 min — be conservative on the UI side)

---

## CORS

The platform allows the origin `https://capydesk.com` on `/auth/signup*`
specifically (path-scoped — the rest of the API stays locked to the
app origin). The platform team must add your origin to the signup
allow-list. **Coordinate with them before deploying** — if your
marketing site lives on `https://www.capydesk.com` (with the `www.`
prefix) or `https://capydesk.com.br`, those need to be explicitly
allowed.

To request:

> "Please add `<my-origin>` to `SIGNUP_CORS_ORIGINS` in the production
> backend. The marketing-site signup form will POST from there to
> `/auth/signup` and `/auth/signup/resend`."

Don't waste time pre-flighting locally with a localhost origin —
the platform allows `http://localhost:5173` and `http://localhost:3000`
in dev, but production is strict.

---

## What the user sees AFTER they submit your form

Your responsibility ends at the 202. From the user's perspective:

1. **Marketing site (you):** form → "Check your email" success state.
2. **Email arrives** (sent by the platform — template lives in
   `backend/src/services/signup-verification-email.ts`, EN + PT-BR
   variants). The "from" address is the platform's `SIGNUP_SMTP_FROM`
   (default: `no-reply@capydesk.com`).
3. **Email link → platform app:** `/verify-email/<token>`. Reads the
   pending row, renders the prospect's name + email + company as
   read-only confirmation, shows password-set form.
4. **Submit password → platform backend:** atomically claims the
   pending row, creates tenant + admin user + trialing subscription
   in one transaction, returns JWT, logs the user in. Dashboard.

If you want to deep-link directly to anywhere from the marketing site
post-signup (e.g. "View pricing while you wait"), feel free — but
don't try to pre-render anything about the user's future tenant
state. None of that exists yet at the time of form submission.

---

## Reference: minimum-viable React form

A sketch — adapt to your stack and design system. Not production-ready.

```tsx
import {useState} from 'react';

const PLATFORM_API = 'https://app.capydesk.com'; // confirm with platform team
const COUNTRIES = [['BR','Brazil'],['US','United States'],['GB','United Kingdom'] /* etc */];
const SIZES = ['1-10','11-50','51-200','201-1000','1000+'];

export function SignupForm() {
  const [form, setForm] = useState({
    email: '', firstName: '', lastName: '', companyName: '',
    industry: '', companySize: '', country: 'BR',
    language: navigator.language.startsWith('pt') ? 'pt-BR' : 'en',
  });
  const [state, setState] = useState({status: 'idle', error: ''});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({status: 'submitting', error: ''});
    try {
      const res = await fetch(`${PLATFORM_API}/auth/signup`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ...form,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          // Send null for optional fields not in the form:
          website: null, phone: null, primaryContactEmail: null,
          addressLine1: null, addressLine2: null, city: null,
          stateRegion: null, postalCode: null, taxId: null,
        }),
      });
      if (res.status === 202) {
        setState({status: 'sent', error: ''});
      } else if (res.status === 429) {
        setState({status: 'error', error: 'Too many signups from your network. Please wait a few minutes.'});
      } else if (res.status === 400) {
        const body = await res.json();
        setState({status: 'error', error: body.error ?? 'Please check your input.'});
      } else {
        setState({status: 'error', error: 'Something went wrong. Please try again shortly.'});
      }
    } catch {
      setState({status: 'error', error: 'Network error. Please check your connection.'});
    }
  }

  async function resend() {
    await fetch(`${PLATFORM_API}/auth/signup/resend`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: form.email}),
    });
    // Don't branch on response — 202 always; show toast either way.
  }

  if (state.status === 'sent') {
    return (
      <div>
        <h2>Check your email</h2>
        <p>We sent a verification link to <strong>{form.email}</strong>.</p>
        <p>Didn't get it? <button onClick={resend}>Send it again</button></p>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      {/* email, firstName, lastName, companyName, industry, companySize,
          country, language — controlled inputs against `form` */}
      {state.error && <p className="error">{state.error}</p>}
      <button type="submit" disabled={state.status === 'submitting'}>
        {state.status === 'submitting' ? 'Submitting…' : 'Start free trial'}
      </button>
    </form>
  );
}
```

---

## Testing your integration

### Local dev against staging

If the platform team gives you a staging environment, hit it directly
from your local dev server. CORS for `http://localhost:*` is typically
permissive in non-prod.

### Local dev against your own platform dev

If you're running both sides locally:

```bash
# Platform side (from the CapyDesk repo root):
cd backend && bun run dev   # port 3000
cd frontend && bun run dev  # port 5173

# Your marketing-site dev server:
npm run dev   # whatever port your stack uses
```

Then in your marketing form, set `PLATFORM_API = 'http://localhost:3000'`.
The backend dev CORS is permissive enough for this.

### Smoke checklist before shipping

- [ ] Form validates email format client-side before POST (saves a roundtrip)
- [ ] Required fields enforced client-side
- [ ] On success (202), success state shows the user's email back to them
- [ ] On 429, the error message mentions waiting
- [ ] Resend button is wired and rate-limited client-side to 1 click per 60s
- [ ] Language field defaults from `navigator.language`
- [ ] Timezone is sent (via `Intl.DateTimeFormat().resolvedOptions().timeZone`)
- [ ] Form is keyboard-accessible (tab order, Enter submits, focus management)
- [ ] Loading state shown during the request (≥200ms feels natural per the platform's normalization)
- [ ] Privacy / terms checkboxes if your legal team requires them — pure marketing concern, not part of the API contract

### Smoke checklist after deploy

- [ ] Submit your own real email through the prod form
- [ ] Receive the verification email within 30s
- [ ] Click the link → land on `/verify-email/<token>` on the platform app
- [ ] Set a password → land authenticated in the dashboard
- [ ] Delete the smoke-test tenant via SaaS-admin (coordinate with the platform team for this)

---

## Things you might be tempted to do — don't

1. **Don't add a password field to the form.** See the security note above. The whole point of the deferred-password design is closing the pre-seed attack.
2. **Don't try to validate "is this email already taken".** The endpoint is intentionally opaque. CapyDesk allows the same email in multiple tenants by design.
3. **Don't store the form data in localStorage as a backup.** The pending signup IS the backup — the user can hit Resend if their inbox doesn't pick up the first email.
4. **Don't try to detect provisioning success after form submit** (e.g. polling `/auth/signup/pending/:token`). You don't have the token — the user does, via the email. Just show "check your email" and trust the platform.
5. **Don't add a CAPTCHA without coordinating with the platform team.** Rate-limiting is already done by IP on the platform side. If spam appears, the joint plan is Cloudflare Turnstile — wire it in at the platform layer too, not just the form.

---

## Contacts

- Platform engineering: Luiz Poleza (`luiz.poleza@tecadi.com.br`) — owner of the CapyDesk platform repo and v1.22.0 release.
- Platform API host: confirm with the platform team — typically `https://app.capydesk.com` or `https://api.capydesk.com` in prod.
- Issues / questions: file in the CapyDesk repo (`github.com/TECADI/capydesk`).

---

## Related artifacts in the platform repo

- `trial-signup-dossier.html` — full feature dossier with screenshots of the platform side of the flow. Useful for understanding what the user sees after your form.
- `trial-signup-deploy-todo.html` — what the platform operator must configure before public signups work end-to-end. Read this so you understand the "user clicked the link but the page errored" failure mode (it's an operator config issue, not your bug).
- `CHANGELOG.md` v1.22.0 — full breakdown of what shipped on the platform side.
- `conductor/tracks/proposed/self_service_signup_20260513/plan.md` — the design spec for the whole epic.

---

*Generated 2026-05-19 for CapyDesk v1.22.0. If the platform API
contract changes after this date, the breaking change will land in a
new major (v2.0.0) — the v1.x contract documented above is stable.*
