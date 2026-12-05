/**
 * Screenshot capture for the marketing site (`images/v2/`), from the product's
 * dev stack holding ONLY the fictitious company "Capivara Logística S.A."
 * (`tools/shots/seed-site-demo.ts` on top of the product's KB demo seeds).
 *
 * Lives in the site repo (`tools/shots/`). It is COPIED, with `shots.json`,
 * into a throwaway product worktree's `e2e/` and run there, so it uses that
 * folder's Playwright install (see `tools/shots/README.md`). NOT a test.
 *
 * Follows the product's `e2e/capture-kb-manual-shots.ts` conventions:
 *
 * ⚠ THE RUN MUST NOT CHANGE THE FIXTURE. Every non-GET request is intercepted:
 *   - READS that happen to be POSTs continue: the rule explainer and its
 *     match count (they evaluate and write nothing, `routes/rules.ts`), a
 *     report query, and the approval page's `view` (it reads the request and
 *     stamps its first view only — `routes/approval-public.ts`);
 *   - `POST /admin/api-keys` is FULFILLED locally with a FAKE key, as
 *     `capture-kb-api-shots.ts` does: the key in the picture authenticates
 *     nowhere and no key is created;
 *   - view/read/presence markers are answered locally (telemetry);
 *   - `POST /kb/answer` continues ONLY in the AI shot (`kb/ia`), which must
 *     reach the model;
 *   - everything else is ABORTED and listed at the end of the run.
 *
 * ⚠ ONE BROWSER PER LOCALE: Chromium's own UI locale follows only the
 * `LANGUAGE` environment variable of the process (product #769).
 *
 * The public help center is served by the BACKEND under `/public/kb`, picked
 * by Host (`capivara.kb.capydesk.local`, set up by the seed). The browser is
 * told to resolve that name to 127.0.0.1, and root-relative URLs are routed
 * to the `/public/kb` prefix the production proxy adds.
 *
 * Prereqs: the stack of tools/shots/README.md, both product demo seeds and
 * `seed-site-demo.ts` run. From the worktree's `e2e/`:
 *   bun run capture-site-shots.ts --out=/tmp/site-shots
 * Options:
 *   --only=home/dashboard,kb      only these shots (names or module prefixes)
 *   --locale=pt | en              one locale
 *   --skip-requires=kbAi          (default) skip shots that need kbAi
 *   --with-requires=kbAi          include them (`--only=kb/ia` does too)
 *   --shots=FILE  --links=FILE    shots.json / approval links of the seed
 * Then: python3 -I tools/shots/to_webp.py <out> images/v2 (site repo).
 */
import {chromium, type Browser, type BrowserContext, type Page, type Route} from '@playwright/test';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';

const TENANT = 'de300000-0000-4000-8000-00000000c0de';
const API = process.env.API ?? 'http://localhost:3000';
const WEB = process.env.WEB ?? 'http://localhost:5173';

// ── local-only interlock (same rule as seed-site-demo.ts) ─────────────────
// The capture logs in with the demo password and, in kb/ia, lets one POST reach
// the model: it must only ever talk to a local dev stack.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
for (const [label, base] of [['API', API], ['WEB', WEB]] as const) {
  let host = '';
  try { host = new URL(base).hostname; } catch { /* invalid URL: refused below */ }
  if (!LOCAL_HOSTS.has(host)) {
    console.error(`❌ capture-site-shots runs against a LOCAL stack only.\n   ${label} base: ${base}\n   API and WEB must both be localhost.`);
    process.exit(1);
  }
}
const PASSWORD = 'KbManual!2026';
const PUBLIC_HOST = 'capivara.kb.capydesk.local';
const PUBLIC_ORIGIN = `http://${PUBLIC_HOST}:3000`;

/** Invented for the picture, same shape as `capture-kb-api-shots.ts`'s: no hash of it exists anywhere. */
const FAKE_KEY = 'ck_DEMOcapivar' + 'a7Qm2Lp9Vt4Rk8Ws1Nb6Hy3Gc5Jd0Fa7Ue2Zo4Ti9Ys6Xw1Pq8Ml3Kn5Bv7Cr2Dh';
/** Fake Entra ids for the SSO screen: typed into the form, never saved. */
const FAKE_SSO = {
  tenantId: 'c0de0000-cafe-4a11-8000-00000000ca91',
  clientId: 'c0de0000-cafe-4a11-8000-0000000c11e7',
  secret: 'not-a-real-secret-demo-only',
  domain: 'demo.example',
};

const ACCOUNTS = {
  admin: 'ana.admin@demo.example',
  agent: 'bruno.costa@demo.example',
  requester: 'patricia.lacerda@demo.example',
} as const;
type Role = keyof typeof ACCOUNTS | 'public';

// ── arguments ────────────────────────────────────────────────────────────────
const arg = (name: string): string | undefined =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const list = (v: string | undefined) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean);
const OUT = resolve(arg('out') ?? process.env.SHOTS_OUT ?? '/tmp/capydesk-site-shots');
const SHOTS_FILE = resolve(arg('shots') ?? `${import.meta.dir}/shots.json`);
const LINKS_FILE = resolve(arg('links') ?? `${import.meta.dir}/../backend/.site-demo-approval-links.json`);
const ONLY = list(arg('only'));
const WITH_REQUIRES = new Set(list(arg('with-requires')));
const SKIP_REQUIRES = new Set(list(arg('skip-requires')));
const ONLY_LOCALE = arg('locale');

interface Shot {
  name: string;
  as: Role;
  route: string;
  setup: string;
  clip?: string;
  og?: boolean;
  requires?: string;
  sidebar?: 'collapsed' | 'expanded';
  /** Serve the app under this origin instead of WEB (see makeContext). */
  origin?: string;
  ogTop?: number;
}
const spec = JSON.parse(readFileSync(SHOTS_FILE, 'utf8')) as {
  defaults: {viewport: string; deviceScaleFactor: number};
  shots: Shot[];
};
const [VW, VH] = spec.defaults.viewport.split('x').map(Number) as [number, number];
const DSF = spec.defaults.deviceScaleFactor;

const named = (s: Shot) => ONLY.some(o => s.name === o || s.name.startsWith(`${o}/`));
const selected = spec.shots.filter(s => {
  if (ONLY.length > 0 && !named(s)) return false;
  if (s.requires && !(ONLY.length > 0 && named(s)) && !WITH_REQUIRES.has(s.requires)) {
    console.log(`⏭  ${s.name}: needs "${s.requires}" — skipped (run with --only=${s.name})`);
    return false;
  }
  if (s.requires && SKIP_REQUIRES.has(s.requires)) return false;
  return true;
});

// ── sessions and fixture (GET only) ──────────────────────────────────────────
interface Session {
  token: string;
  user: {id: string} & Record<string, unknown>;
}
async function login(email: string): Promise<Session> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: {'content-type': 'application/json', 'X-Tenant-ID': TENANT},
    body: JSON.stringify({email, password: PASSWORD}),
  });
  if (!res.ok) throw new Error(`login ${email} → ${res.status} — run the demo seeds first`);
  return (await res.json()) as Session;
}
async function getJson<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {headers: {Authorization: `Bearer ${token}`, 'X-Tenant-ID': TENANT}});
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return (await res.json()) as T;
}

interface TicketRow {id: string; ticketNumber: number; subject: string; status: string}
interface Fixture {
  waitingTicketId: string;
  automationTicketId: string;
  explainTicketNumber: number;
  custodyAssetId: string;
  repairId: string;
  nestedRuleId: string;
  approvalToken: string;
}

async function loadFixture(token: string): Promise<Fixture> {
  const tickets: TicketRow[] = [];
  for (let page = 1; page < 20; page++) {
    const r = await getJson<{tickets: TicketRow[]; total: number}>(token, `/tickets?limit=100&page=${page}`);
    tickets.push(...r.tickets);
    if (tickets.length >= r.total || r.tickets.length === 0) break;
  }
  const find = (subject: string, status?: string) => {
    const hit = tickets.find(t => t.subject === subject && (!status || t.status === status));
    if (!hit) throw new Error(`fixture: no ticket "${subject}"${status ? ` (${status})` : ''} — run seed-site-demo.ts`);
    return hit;
  };
  const assets = await getJson<{assets: Array<{id: string; companyAssetNumber: string}>}>(token, '/assets?limit=5&search=CAP-NB-0140');
  const repairs = await getJson<{repairs: Array<{id: string; repairNumber: number}>}>(token, '/repairs?limit=10');
  const rules = await getJson<{rules: Array<{id: string; name: string}>}>(token, '/admin/rules');
  // The rule whose conditions and actions are all plain text (no ids on screen).
  const rule = rules.rules.find(r => r.name === 'Coletor ou etiquetadora parada → avisar o solicitante');
  const asset = assets.assets.find(a => a.companyAssetNumber === 'CAP-NB-0140');
  const repair = repairs.repairs.find(r => r.repairNumber === 1);
  if (!rule || !asset || !repair) throw new Error('fixture: rule/asset/repair missing — run seed-site-demo.ts');
  // The seed writes the live approval links (the database keeps only hashes).
  // The one that expires last is the safest to photograph.
  let approvalToken = '';
  if (existsSync(LINKS_FILE)) {
    const links = JSON.parse(readFileSync(LINKS_FILE, 'utf8')) as Array<{link: string; expiresAt: string}>;
    const live = links.filter(l => new Date(l.expiresAt).getTime() > Date.now() + 3600_000);
    live.sort((a, b) => b.expiresAt.localeCompare(a.expiresAt));
    approvalToken = live[0]?.link.split('#t=')[1] ?? '';
  }
  return {
    waitingTicketId: find('Liberar VPN para trabalho remoto', 'awaiting_requester').id,
    automationTicketId: find('WMS parado no CD Cajamar — expedição sem coletor').id,
    explainTicketNumber: find('Coletor não conecta no Wi-Fi da rua C').ticketNumber,
    custodyAssetId: asset.id,
    repairId: repair.id,
    nestedRuleId: rule.id,
    approvalToken,
  };
}

// ── per-locale strings ───────────────────────────────────────────────────────
const LOCALES = [
  {code: 'pt', tag: 'pt-BR', language: 'pt_BR:pt', publicLocale: 'pt-br'},
  {code: 'en', tag: 'en-US', language: 'en_US:en', publicLocale: 'en'},
] as const;
type Code = (typeof LOCALES)[number]['code'];
const L = {
  pt: {
    search: 'vpn', history: 'Histórico', check: 'Conferir', termo: 'Termo de responsabilidade', publicUrl: 'URL Pública',
    topArticles: 'KB: Artigos Mais Vistos', viewAll: 'Ver todas as versões',
    compare: 'Comparar selecionadas', generate: 'Gerar Chave', keyName: 'ERP Financeiro', role: 'Papel da integração',
    agentRole: 'Agente', groups: 'Grupos', group: 'Sistemas Corporativos', edit: 'Editar', passwordSlug: 'como-redefinir-sua-senha',
    aiQuestion: 'Como conecto na VPN pelo Windows?', name: 'Nome', conditions: 'Condições', category: 'Categoria',
    addAction: 'Adicionar ação', trackSlug: 'como-rastrear-sua-entrega',
    sso: ['ID do Tenant Azure AD', 'ID do Cliente', 'Segredo do Cliente', 'Domínio de E-mail'],
  },
  en: {
    search: 'vpn', history: 'History', check: 'Check', termo: 'Handover document', publicUrl: 'Public URL',
    topArticles: 'KB: Top Articles', viewAll: 'See all versions',
    compare: 'Compare selected', generate: 'Generate Key', keyName: 'ERP Finance', role: 'Integration role',
    agentRole: 'Agent', groups: 'Groups', group: 'Sistemas Corporativos', edit: 'Edit', passwordSlug: 'how-to-reset-your-password',
    aiQuestion: 'How do I connect to the VPN on Windows?', name: 'Name', conditions: 'Conditions', category: 'Category',
    addAction: 'Add action', trackSlug: 'how-to-track-your-delivery',
    sso: ['Azure AD Tenant ID', 'Client ID', 'Client Secret', 'Email Domain'],
  },
} as const;

// ── browser context with the read-only guard ─────────────────────────────────
const blocked: string[] = [];
const TUTORIALS = [
  'release-notes-4.0.0', 'release-notes-4.3.0', 'ticket-waiting-status-v1', 'time-in-status-report-v1', 'waiting-states-settings-v1',
];

async function makeContext(
  browser: Browser, session: Session | null, tag: string, opts: {collapsed: boolean; allowAi: boolean; appOrigin?: string}
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: {width: VW, height: VH}, deviceScaleFactor: DSF, locale: tag, timezoneId: 'America/Sao_Paulo', colorScheme: 'light',
  });
  ctx.setDefaultNavigationTimeout(120_000);
  ctx.setDefaultTimeout(30_000);
  if (session) {
    await ctx.addInitScript(
      ([t, u, tn, lng, collapsed, tutorials]) => {
        const user = {...(u as Record<string, unknown>), theme: 'light', preferredLanguage: lng};
        localStorage.setItem('capydesk_token', t as string);
        localStorage.setItem('capydesk_user', JSON.stringify(user));
        localStorage.setItem('capydesk_theme', 'light');
        localStorage.setItem('capydesk_tenant', tn as string);
        localStorage.setItem('preferredLanguage', lng as string);
        localStorage.setItem('capydesk_sidebar_collapsed', collapsed ? 'true' : 'false');
        // "What's new in 4.3.0" and the feature tours: seen.
        for (const k of tutorials as string[]) localStorage.setItem(`tutorial:${k}:${(u as {id: string}).id}`, 'dismissed');
      },
      [session.token, session.user, TENANT, tag === 'en-US' ? 'en' : 'pt-BR', opts.collapsed, TUTORIALS]
    );
  }
  // A demo origin for the app (`origin` in shots.json): the browser never
  // reaches that host. Every request to it is fetched by Playwright from the
  // dev server (WEB) and answered with that response, so the page's
  // `window.location.origin` — and what the asset QR encodes — is the demo
  // host. Registered FIRST so the read-only guard below runs before it (the
  // guard falls back to this handler for what it lets through). Vite's HMR
  // socket is mocked (left open, never connected).
  const pass = (route: Route) => (opts.appOrigin ? route.fallback() : route.continue());
  if (opts.appOrigin) {
    const app = opts.appOrigin;
    await ctx.route(`${app}/**`, async route => {
      const target = WEB + route.request().url().slice(app.length);
      const response = await route.fetch({url: target, maxRedirects: 0});
      await route.fulfill({response});
    });
    await ctx.routeWebSocket(/.*/, () => {});
  }
  // The public help center: root-relative URLs → the backend's /public/kb.
  await ctx.route(`${PUBLIC_ORIGIN}/**`, async route => {
    const req = route.request();
    if (req.method() !== 'GET' && req.method() !== 'HEAD') {
      blocked.push(`${req.method()} ${PUBLIC_HOST}${new URL(req.url()).pathname}`);
      await route.abort();
      return;
    }
    const url = new URL(req.url());
    if (!url.pathname.startsWith('/public/kb')) url.pathname = `/public/kb${url.pathname === '/' ? '' : url.pathname}`;
    await route.continue({url: url.toString()});
  });
  await ctx.route('**/api/**', async route => {
    const req = route.request();
    const m = req.method();
    if (m === 'GET' || m === 'OPTIONS' || m === 'HEAD') {
      await pass(route);
      return;
    }
    const path = new URL(req.url()).pathname.replace(/^\/api/, '');
    if (
      m === 'POST' &&
      (/^\/admin\/rules\/[^/]+\/(explain|match-count)$/.test(path) ||
        /^\/reports\/[^/]+\/query$/.test(path) ||
        path === '/public/approvals/view' ||
        (opts.allowAi && path === '/kb/answer'))
    ) {
      await pass(route);
      return;
    }
    if (m === 'POST' && path === '/admin/api-keys') {
      const sent = JSON.parse(req.postData() ?? '{}') as {name?: string; scopes?: string[]; integration?: {role: 'agent' | 'admin'}};
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '00000000-0000-4000-8000-00000000fa6e', prefix: FAKE_KEY.slice(3, 15), plaintext: FAKE_KEY,
          name: sent.name ?? '', scopes: sent.scopes ?? [], expiresAt: null, createdAt: new Date().toISOString(),
          integration: sent.integration ? {userId: '00000000-0000-4000-8000-00000000fa6f', role: sent.integration.role, isActive: true} : null,
        }),
      });
      return;
    }
    if (m === 'POST' && (/^\/tickets\/[^/]+\/(view|read|presence)$/.test(path) || /^\/kb\/articles\/[^/]+\/view$/.test(path))) {
      await route.fulfill({status: 200, contentType: 'application/json', body: '{}'});
      return;
    }
    blocked.push(`${m} ${path}`);
    await route.abort();
  });
  return ctx;
}

async function settle(page: Page, ms = 700): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => {});
  // Lists render MUI skeletons while they load: never photograph one.
  await page
    .waitForFunction(() => !document.querySelector('.MuiSkeleton-root, .MuiDataGrid-overlay'), null, {timeout: 30_000})
    .catch(() => console.log('     ⚠ still loading (skeleton visible) after 30 s'));
  await page.waitForTimeout(ms);
}
async function parkPointer(page: Page): Promise<void> {
  const vp = page.viewportSize() ?? {width: VW, height: VH};
  await page.mouse.move(vp.width - 5, vp.height - 5);
  await page.waitForTimeout(300);
}
/** Scrolls whatever scrolls under the main content area. */
async function wheel(page: Page, dy: number, x = 760, y = 600): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, dy);
  await page.waitForTimeout(700);
}

type Clip = {x: number; y: number; width: number; height: number};
interface Ctx {page: Page; ctx: BrowserContext; fx: Fixture; t: (typeof L)[Code]; code: Code; url: (route: string) => string}
type SetupResult = void | {page?: Page; clip?: Clip; fullPage?: boolean};

/** Bottom (CSS px) of the lowest card in the main area, plus a margin. */
async function contentBottom(page: Page, margin = 24): Promise<number> {
  const b = await page.evaluate(() =>
    Math.max(...Array.from(document.querySelectorAll('main .MuiPaper-root, main .MuiCard-root')).map(e => e.getBoundingClientRect().bottom + window.scrollY))
  );
  return Math.ceil(b + margin);
}

// ── the screens ──────────────────────────────────────────────────────────────
const SETUPS: Record<string, (c: Ctx, shot: Shot) => Promise<SetupResult>> = {
  async dashboard({page}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1500);
  },
  async ticketList({page}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1500);
  },
  async ticketWaiting({page, url}, s) {
    await page.goto(url(s.route));
    await settle(page, 1500);
  },
  async approvalPage({page, url, fx}, s) {
    if (!fx.approvalToken) throw new Error(`no live approval link in ${LINKS_FILE} — re-run seed-site-demo.ts --reset`);
    await page.goto(url(s.route));
    await settle(page, 1500);
  },
  async slaPolicies({page}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1200);
  },
  async globalSearch({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1200);
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(600);
    await page.keyboard.type(t.search, {delay: 90});
    await settle(page, 1500);
  },
  async helpCenter({page, url}, s) {
    await page.goto(url(s.route));
    await settle(page, 1200);
    // The reader's "skip to content" link draws a thin focus strip at the
    // top-left edge; hidden for the picture (CSSOM, so the page's CSP allows it).
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('.skip-link').forEach(e => (e.style.display = 'none')));
    // The reader is a single centred column: stop under the footer.
    const bottom = await page.evaluate(() => document.querySelector('footer')?.getBoundingClientRect().bottom ?? 0);
    return bottom > 0 ? {clip: {x: 0, y: 0, width: VW, height: Math.min(VH, Math.ceil(bottom + 8))}} : {};
  },
  async kbAiAnswer({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1000);
    const box = page.getByRole('textbox').first();
    await box.fill(t.aiQuestion);
    await page.getByTestId('kb-ai-answer-card').waitFor({timeout: 120_000});
    await settle(page, 2000);
  },
  async kbVersionCompare({page, t}) {
    await page.goto(`${WEB}/kb/articles/by-slug/${t.passwordSlug}`);
    await settle(page, 1000);
    await page.getByText(t.viewAll, {exact: false}).first().click();
    await settle(page, 900);
    for (const v of ['#7', '#9']) {
      const box = page.getByRole('checkbox', {name: new RegExp(`${v}\\b`)}).first();
      if (await box.isVisible().catch(() => false)) await box.check();
      else console.log(`  ⚠ no compare checkbox for ${v}`);
    }
    await page.getByRole('button', {name: t.compare}).click();
    await settle(page, 1200);
  },
  async kbAnalytics({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 900);
    await page.getByRole('tab', {name: 'Admin', exact: true}).click();
    await page.waitForTimeout(500);
    await page.getByText(t.topArticles, {exact: false}).first().click();
    await settle(page, 1800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
  },
  async assetCustody({page, url, t}, s) {
    // Served under the demo origin (`origin` in shots.json): the QR and the
    // public URL below it point at https://app.capivara.demo.example/a/…
    // Clipped at the bottom of the QR card (the "Informações" card under it
    // only lists internal ids).
    await page.goto(url(s.route));
    await settle(page, 1500);
    const bottom = await page.getByText(t.publicUrl, {exact: true}).first().evaluate(el => {
      const card = el.closest('.MuiPaper-root, .MuiCard-root') ?? el;
      return card.getBoundingClientRect().bottom;
    });
    return {clip: {x: 0, y: 0, width: VW, height: Math.min(VH, Math.ceil(bottom + 10))}};
  },
  async assetTerm({page, ctx, url, t}, s) {
    await page.goto(url(s.route));
    await settle(page, 1200);
    const popupP = ctx.waitForEvent('page');
    await page.getByRole('button', {name: t.termo}).click();
    const popup = await popupP;
    await popup.setViewportSize({width: VW, height: VH});
    await settle(popup, 1200);
    const bottom = await popup.evaluate(() =>
      Math.max(...Array.from(document.body.querySelectorAll('*')).map(e => e.getBoundingClientRect().bottom))
    );
    return {page: popup, clip: {x: 0, y: 0, width: VW, height: Math.min(VH, Math.ceil(bottom + 40))}};
  },
  async repairOrder({page, url, t}, s) {
    // The order's timeline (History tab): opened, sent to the vendor, loaner,
    // the vendor's report and quote. Clipped to the cards' height.
    await page.goto(url(s.route));
    await settle(page, 1200);
    await page.getByRole('tab', {name: t.history, exact: true}).click();
    await settle(page, 1200);
    return {clip: {x: 0, y: 0, width: VW, height: Math.min(VH, await contentBottom(page))}};
  },
  async myEquipment({page}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1200);
  },
  async ruleEditor({page, url, t}, s) {
    // The whole rule, name to actions: taller than 900 px.
    await page.goto(url(s.route));
    await settle(page, 1500);
    const add = await page.getByRole('button', {name: t.addAction}).last().boundingBox();
    const scrollY = await page.evaluate(() => window.scrollY);
    // A taller viewport for this one shot (the sidebar is 100vh, so a
    // full-page capture would end it half-way): up to "Add action" + margin.
    const height = add ? Math.ceil(add.y + scrollY + add.height + 14) : VH;
    await page.setViewportSize({width: VW, height});
    await settle(page, 800);
    return {};
  },
  async ruleExplain({page, url, fx, t}, s) {
    await page.goto(url(s.route));
    await settle(page, 1500);
    await page.getByTestId('rule-explain-open').click();
    await page.waitForTimeout(600);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton').or(dialog.getByRole('textbox')).first().fill(String(fx.explainTicketNumber));
    await dialog.getByRole('button', {name: t.check}).click();
    await settle(page, 1500);
  },
  async automationTimeline({page, url, t}, s) {
    await page.goto(url(s.route));
    await settle(page, 1500);
    await page.getByRole('tab', {name: t.history, exact: true}).click();
    await settle(page, 1200);
    // Keep the tabs in view and the whole timeline below them.
    const box = await page.getByRole('tab', {name: t.history, exact: true}).boundingBox();
    await wheel(page, box ? Math.max(0, box.y - 80) : 250, 500, 600);
  },
  async apiKeyCreated({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1000);
    await page.getByRole('button', {name: t.generate}).first().click();
    await settle(page, 500);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', {name: new RegExp(`^${t.name}`)}).first().fill(t.keyName);
    for (const scope of ['tickets:write', 'comments:write']) {
      await dialog.getByRole('checkbox', {name: scope, exact: true}).check();
    }
    await dialog.getByRole('combobox', {name: new RegExp(t.role)}).click();
    await page.getByRole('option', {name: t.agentRole, exact: true}).click();
    await page.waitForTimeout(300);
    await dialog.getByRole('combobox', {name: new RegExp(t.groups)}).click();
    await page.getByRole('option', {name: t.group, exact: true}).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await dialog.getByRole('button', {name: t.generate, exact: true}).click();
    await settle(page, 800);
  },
  async webhooks({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1200);
    // The subscription's configuration: its edit dialog, closed unsaved.
    await page.getByRole('button', {name: t.edit, exact: true}).first().click();
    await settle(page, 800);
  },
  async ssoSettings({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1200);
    // Typed, never saved: fake ids in the form (the stack has no SSO config).
    const values = [FAKE_SSO.tenantId, FAKE_SSO.clientId, FAKE_SSO.secret, FAKE_SSO.domain];
    for (const [i, label] of t.sso.entries()) {
      await page.getByLabel(label, {exact: true}).fill(values[i] as string);
    }
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(400);
  },
  async kbAccessAudit({page, t}, s) {
    await page.goto(WEB + s.route);
    await settle(page, 1500);
    // The internal IT category: where group-private articles show the difference.
    await page.getByRole('combobox', {name: t.category}).click();
    await page.getByRole('option', {name: 'Tecnologia da Informação'}).click();
    await settle(page, 1200);
  },
};

// ── main ─────────────────────────────────────────────────────────────────────
const sessions: Record<keyof typeof ACCOUNTS, Session> = {
  admin: await login(ACCOUNTS.admin),
  agent: await login(ACCOUNTS.agent),
  requester: await login(ACCOUNTS.requester),
};
const fixture = await loadFixture(sessions.admin.token);
console.log(`🔎 fixture: ${JSON.stringify({...fixture, approvalToken: fixture.approvalToken ? '(found)' : '(none)'})}`);

/** `clip` values that name a clip the setup computes (not CSS selectors). */
const NAMED_CLIPS = new Set(['termContent', 'contentHeight', 'wholeRule', 'qrCard', 'readerColumn']);
const failures: string[] = [];
for (const loc of LOCALES.filter(l => !ONLY_LOCALE || l.code === ONLY_LOCALE)) {
  console.log(`\n🌐 ${loc.code} (LANGUAGE=${loc.language})`);
  const browser = await chromium.launch({
    env: {...process.env, LANGUAGE: loc.language} as Record<string, string>,
    args: [`--host-resolver-rules=MAP ${PUBLIC_HOST} 127.0.0.1`],
  });
  for (const shot of selected) {
    const out = `${OUT}/${shot.name}.${loc.code}.png`;
    mkdirSync(dirname(out), {recursive: true});
    const session = shot.as === 'public' ? null : sessions[shot.as];
    const ctx = await makeContext(browser, session, loc.tag, {
      collapsed: shot.sidebar === 'collapsed', allowAi: shot.requires === 'kbAi', appOrigin: shot.origin,
    });
    const page = await ctx.newPage();
    page.on('console', m => {
      if (m.type() === 'error') console.log(`     ⚠ console: ${m.text().slice(0, 160)}`);
    });
    page.on('response', r => {
      if (r.status() >= 400) console.log(`     ⚠ ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
    });
    const vars: Record<string, string> = {
      ...Object.fromEntries(Object.entries(fixture).map(([k, v]) => [k, String(v)])),
      publicLocale: loc.publicLocale, passwordSlug: L[loc.code].passwordSlug, trackSlug: L[loc.code].trackSlug,
    };
    const url = (route: string) => {
      const r = route.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
      return r.startsWith('http') ? r : (shot.origin ?? WEB) + r;
    };
    try {
      const setup = SETUPS[shot.setup];
      if (!setup) throw new Error(`unknown setup "${shot.setup}"`);
      const res = (await setup({page, ctx, fx: fixture, t: L[loc.code], code: loc.code, url}, shot)) || {};
      const target = res.page ?? page;
      await parkPointer(target);
      if (shot.clip && !res.clip && !NAMED_CLIPS.has(shot.clip)) {
        await target.locator(shot.clip).first().screenshot({path: out});
      } else {
        await target.screenshot({path: out, fullPage: res.fullPage === true, ...(res.clip ? {clip: res.clip} : {})});
      }
      console.log(`  📸 ${shot.name}.${loc.code}.png${res.clip ? ` (clip ${res.clip.width}×${res.clip.height})` : ''}`);
    } catch (err) {
      const msg = `${shot.name}.${loc.code}: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`;
      failures.push(msg);
      console.log(`  ❌ ${msg}`);
      await page.screenshot({path: `${OUT}/${shot.name}.${loc.code}.FAILED.png`}).catch(() => {});
    }
    await ctx.close();
  }
  await browser.close();
}

console.log(
  blocked.length === 0
    ? '\n🛡 no write was attempted'
    : `\n🛡 ${blocked.length} write(s) BLOCKED by the read-only guard:\n   ${blocked.join('\n   ')}`
);
if (failures.length > 0) {
  console.log(`\n❌ ${failures.length} shot(s) failed:\n   ${failures.join('\n   ')}`);
  process.exit(1);
}
console.log(`\n✅ screenshots written to ${OUT}`);
