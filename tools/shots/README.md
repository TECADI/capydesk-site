# Screenshot environment (CapyDesk v3, fictitious data)

Every product image on the site is captured from a **local dev stack** of the
product, on a **fresh** database that holds only the fictitious company
"Capivara Logística S.A." (spec: `docs/superpowers/specs/2026-12-04-site-v2-refresh-design.md`,
section "Screenshots"). Nothing here is committed to the product repo.

- Product repo: `/home/lcpj/git/capydesk`, tag `v4.3.0`
- Throwaway worktree: `~/worktrees/capydesk-shots` (detached at `v4.3.0`)
- Compose project: `capydesk-shots` (its own volumes: `capydesk-shots_postgres_data`, `capydesk-shots_minio_data`)
- Tenant: `de300000-0000-4000-8000-00000000c0de` ("Demo", renamed "Capivara Logística S.A.")
- Login: `ana.admin@demo.example` / `KbManual!2026` (admin). Every person the
  seeds create uses the same password, e.g. agent `bruno.costa@demo.example`,
  requester `patricia.lacerda@demo.example`.

## Safety rules

- Never run `backend/scripts/seed-db.ts` (it seeds real people). Never use the TECADI tenant.
- Never set `SEED_SMTP_HOST`, `SEED_AZURE_CLIENT_SECRET`, `SEED_JIRA_API_TOKEN`.
  Outbound e-mail stays off: `email_configs.outbound_active = false` for the
  demo tenant, no SMTP relay configured, `WEBHOOK_DELIVERY_ENABLED=false`.
- Always pass `-p capydesk-shots -f docker-compose.dev.yml` to `docker compose`.
  A bare `docker compose up -d` starts the product's PRODUCTION stack.
  `down -v` only ever on `-p capydesk-shots`.
- Leave alone: `capydesk-postgres-test` (5433), `capydesk-minio-test`
  (9100/9101) and any container that is not in the `capydesk-shots` project.
- Check before trusting that nothing left the machine:
  `docker exec capydesk-postgres psql -U capydesk -d capydesk -c "select count(*) from email_activity_logs"` → `0`.

## 1. Preconditions

```bash
docker ps -a                                    # no capydesk-postgres / capydesk-minio
ss -ltn | grep -E ':(3000|5432|9000|9001|5173) ' # nothing listening
```

If anything is there, stop and ask; do not tear down someone else's stack.

## 2. Worktree and fresh stack

```bash
git -C ~/git/capydesk worktree add --detach ~/worktrees/capydesk-shots v4.3.0
cd ~/worktrees/capydesk-shots
cp backend/.env.example backend/.env
```

Local-only edits to `backend/.env` (the `.env.example` leaves S3 empty, and
attachments are S3-only — the dev MinIO from the compose file):

```
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET=capydesk
S3_ACCESS_KEY_ID=capydesk
S3_SECRET_ACCESS_KEY=capydesk_secret
```

Everything else stays at the `.env.example` defaults (dev JWT secret,
`WEBHOOK_DELIVERY_ENABLED=false`, no `SEED_*`, empty `OPENROUTER_API_KEY`).

```bash
docker compose -p capydesk-shots -f docker-compose.dev.yml up -d   # postgres :5432, MinIO :9000/:9001 (+ bucket)
cd backend && bun install && bun run db:migrate
setsid nohup bun run dev > /tmp/shots-backend.log 2>&1 < /dev/null &        # API :3000
cd ../frontend && bun install
setsid nohup bun run dev > /tmp/shots-frontend.log 2>&1 < /dev/null &       # web :5173
curl -s localhost:3000/health                                              # {"status":"ok","version":"4.3.0",…}
```

## 3. The product's demo seeds

From `backend/`, in this order:

```bash
bun run scripts/seed-kb-manual-demo.ts     # tenant "Demo", Ana/Bruno/Carla/Diego/Elisa, 3 groups, 28 KB articles (pt-BR + en-US)
bun run scripts/seed-kb-api-demo.ts        # 4 API keys (1 revoked), ticket #1 opened by the "Monitoramento" integration
```

**`seed-repair-demo.ts` is NOT run.** Despite its header it does not target the
demo tenant: it defaults to the TECADI tenant and login, and looks up three
real `@tecadi.com.br` users by e-mail (it expects a database seeded by
`seed-db.ts`). Its vendors also carry real-looking company domains. The
repair data the site needs (vendors, three repair orders, a loaner) is built
by `seed-site-demo.ts` instead, with invented names and `@demo.example`
addresses.

## 4. The site's own fixture: `seed-site-demo.ts`

```bash
cp /mnt/d/git/capydesk-site/tools/shots/seed-site-demo.ts ~/worktrees/capydesk-shots/backend/scripts/
cd ~/worktrees/capydesk-shots/backend
bun run scripts/seed-site-demo.ts            # build (refuses if already built)
bun run scripts/seed-site-demo.ts --reset    # remove what it built, then build again
bun run scripts/seed-site-demo.ts --remove   # remove what it built, and stop
```

Same conventions as the product's `seed-kb-manual-demo.ts`: refuses unless the
HTTP base and the database host are both local; refuses (before touching
anything) unless the tenant's outbound e-mail is off with no `smtp_host` and
`platform_settings` has no `email_smtp` row; HTTP API for domain data; owner SQL only for users
(no invitation mail), the tenant's System Bot (the SQL-built tenant has none,
and rule-written notes need an author), approval links (the API writes none
while e-mail is off), the webhook (the API accepts only public https URLs) and
cosmetic back-dating and four weeks of KB telemetry. `--reset`/`--remove` delete only rows it created (fixed
user ids, `CAP-` asset numbers, its own names for catalog, tags, SLA
calendars/policies, rules, vendors, webhook, and holidays matched by their
exact name + date or by its own calendars, its public-help-center category, host and
KB telemetry rows) and put the tenant name, portal title, catalog flag,
waiting states, rule scheduler and public-help-center flag back to what the KB seed leaves.

What it adds on top of step 3:

| | |
|---|---|
| People | 6 agents (8 with Bruno and Carla), 38 requesters (40 with Diego and Elisa) with department, job title and office; all `@demo.example` |
| Company | tenant and portal title "Capivara Logística S.A."; offices Matriz Campinas, CD Cajamar, CD Contagem, Filial Recife |
| Groups | + "Sistemas Corporativos" (ERP/WMS/TMS) next to Infraestrutura de TI and Atendimento |
| Catalog | 5 categories, 14 request types, each routed to a group with a default priority |
| SLA | calendars "Horário comercial — Matriz" (default, Mon–Fri 8–18) and "Turno estendido — CDs" (Mon–Sat 6–22); 18 holidays (national + one CD-only); 5 policies (urgent, per category, per group), pausing in the three waiting states |
| Rules | 5: nested AND/OR (WMS "parado" → Urgente), Diretoria → Alta, Acessos → tag, priority-changed-to-Urgente note (runs once, and is **suppressed** on a bulk edit made without "executar automações"), and a **time-based** rule (awaiting requester > 20 business hours since the last agent reply); the rule scheduler is enabled |
| Tickets | 149 (+ #1 from the API seed): closed 58, resolved 24, in progress 22, open 15, pending 6, awaiting requester 10, awaiting third party 9, awaiting approval 6 — each with a live approval link to Rodrigo Figueira; spread over the last ~8 weeks in business hours |
| Assets | 30 in 8 categories; 20 held by a person, 9 by a group, 1 in stock |
| Repairs | 3 vendors; order at the vendor and overdue with a loaner out, one requested (linked to its ticket), one closed (R$ 640,00) |
| Webhook | one subscription to `https://integracao.demo.example/webhooks/capydesk` (reserved name, never resolves; delivery is off anyway) |
| Assets, custody, repairs (dates) | back-dated: assets bought months ago, handed over days later and acknowledged by their holders through the API (two recent handovers and Patrícia's loaner left unconfirmed); repair #1 opened when its ticket went to the vendor, then the vendor's report (diagnosis) and quote (R$ 890,00) as two timeline edits; #3 a month ago |
| Public help center | switched on through the admin API on subdomain `capivara` → host `capivara.kb.capydesk.local` (dev `KB_PUBLIC_ROOT_DOMAIN`); its own category "Clientes e transportadoras" with 3 sections and 12 public articles (pt-BR + en-US); branded through the theme: brand colours and the company name as the header wordmark (custom-CSS slot — no logo image). The KB seed's articles are not touched |
| KB telemetry | four weeks of article views (`site-demo-` session ids) and internal searches by our people, 8 queries with no result — for the KB reports |
| Rule for the pictures | "Coletor ou etiquetadora parada → avisar o solicitante": nested ALL/ANY on subject/description only, actions with text values (e-mail to the requester, short internal note) — the editor and the explainer show no ids. Created after the tickets, so it never ran |
| Approval links | written to `backend/.site-demo-approval-links.json` (the DB keeps only hashes); the capture reads it |

Checks after a run:

```bash
docker exec capydesk-postgres psql -U capydesk -d capydesk -c \
  "select status, count(*) from tickets where tenant_id='de300000-0000-4000-8000-00000000c0de' group by 1"
docker exec capydesk-postgres psql -U capydesk -d capydesk -c "select count(*) from email_activity_logs"   # 0
```

## 5. KB AI (OpenRouter key) — done for `kb/ia`

`kb/ia.{pt,en}.webp` are captured and committed. To redo them:

1. The user adds the key themselves, typing this in the Claude Code prompt (the
   `!` runs it in their own shell; an agent never writes, commits or prints the
   key):

   ```
   ! echo 'OPENROUTER_API_KEY=…' >> ~/worktrees/capydesk-shots/backend/.env
   ```

2. Enable `kbAi` on the demo tenant's plan only, then restart the backend
   (`--hot` does not reload `.env`) and let the embedding backfill run.
3. **The product default answer model is retired.** v4.3.0's default
   `KB_AI_ANSWER_MODEL=google/gemini-2.5-flash` returns HTTP 404 from OpenRouter.
   The committed images were captured with an environment-only override on the
   backend process (`.env` not edited):
   `KB_AI_ANSWER_MODEL=google/gemini-3.5-flash setsid nohup bun run dev …`.
   Verify an answer with citations before capturing.
4. Capture with `--only=kb/ia` (section 6).
5. Remove the key after the capture (`sed -i '/^OPENROUTER_API_KEY=/d' backend/.env`,
   then check 0 `sk-or-` matches in `.env` and in the logs) and restart the
   backend without the override.

## 6. Capture

Files: `tools/shots/shots.json` (one entry per image: name, session, route,
named setup, optional clip, `og`, `requires`), `tools/shots/capture-site-shots.ts`
(Playwright, follows the product's `e2e/capture-kb-manual-shots.ts`), and
`tools/shots/to_webp.py`.

```bash
cp /mnt/d/git/capydesk-site/tools/shots/{shots.json,capture-site-shots.ts} ~/worktrees/capydesk-shots/e2e/
cd ~/worktrees/capydesk-shots/e2e && bun install            # once: the worktree's Playwright
bun run capture-site-shots.ts --out=/tmp/site-shots          # pt + en, every shot but kb/ia
bun run capture-site-shots.ts --out=/tmp/site-shots --only=kb/ia   # needs the key and model override (section 5)
cd /mnt/d/git/capydesk-site
python3 -I tools/shots/to_webp.py /tmp/site-shots images/v2  # WebP q82 ≤2400 px, <module>/og.png, mobile/
```

- Local only: the capture exits unless both `API` and `WEB` point at
  localhost / 127.0.0.1 / ::1 (the same interlock as `seed-site-demo.ts`).
- One browser per locale (`LANGUAGE`), 1440×900 @2x, light theme, São Paulo
  time zone, "What's new" and the feature tours pre-marked as seen.
- Read-only: every non-GET is aborted and listed at the end, except reads that
  are POSTs (rule explain/match count, report query, the approval page's
  `view`, which stamps the link's first view), `POST /admin/api-keys`
  (answered locally with a FAKE key) and `POST /kb/answer` in `kb/ia` only.
- `kb/ia` is flagged `"requires": "kbAi"`: skipped unless named in `--only`
  (or `--with-requires=kbAi`).
- The public help center: Chromium maps `capivara.kb.capydesk.local` to
  127.0.0.1 and the capture routes root-relative URLs to the backend's
  `/public/kb` prefix (what the production proxy does).
- `--only=` takes names or module prefixes; `--locale=pt|en`.
- `ativos/custodia` runs under `"origin": "https://app.capivara.demo.example"`:
  Playwright answers that host from the dev server, so the asset's QR and
  public URL point at the demo host instead of `localhost:5173`.
- `automacao/regra` uses a taller viewport (the whole rule, name to actions);
  its og crop starts at the conditions (`ogTop`).

## Teardown (when the site images are done)

```bash
# only the servers whose working directory is this worktree
for p in $(pgrep -f 'src/index.ts|vite|bun run dev'); do
  case "$(readlink /proc/$p/cwd)" in "$HOME"/worktrees/capydesk-shots/*) kill "$p";; esac
done
docker compose -p capydesk-shots -f ~/worktrees/capydesk-shots/docker-compose.dev.yml down -v
git -C ~/git/capydesk worktree remove --force ~/worktrees/capydesk-shots
```
