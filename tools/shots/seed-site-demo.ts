/**
 * Site screenshot fixture — "Capivara Logística S.A." on top of the product's
 * FICTIONAL "Demo" tenant.
 *
 * Lives in the marketing-site repo (`tools/shots/`); it is COPIED into a
 * throwaway product worktree's `backend/scripts/` to run, and is never
 * committed to the product repo. See `tools/shots/README.md`.
 *
 * Extends what the product's own demo seeds build (run them first, in this
 * order): `seed-kb-manual-demo.ts` (tenant, Ana/Bruno/Carla/Diego/Elisa,
 * three groups, the KB) and `seed-kb-api-demo.ts` (API keys + ticket #1).
 * Adds: 6 agents (8 in all), 38 requesters (40), a service catalog, tags, two
 * SLA calendars with holidays and five SLA policies, five automation rules
 * (one nested AND/OR, one time-based, one suppressed by a bulk edit), 149
 * tickets in every status including the three waiting states, live approval
 * links, 30 assets with user and group custody, three vendors, three repair
 * orders (one with a loaner), one outbound webhook, the public help center
 * (on the dev root domain, with its own category of 12 public articles), four weeks of KB reading/search telemetry, and
 * renames the tenant and its portal to "Capivara Logística S.A.". Everyone is
 * invented; every address is `@demo.example`. The live approval links are
 * written to `backend/.site-demo-approval-links.json` for the capture script.
 *
 * ⚠ LOCAL ONLY, same interlock as `seed-kb-manual-demo.ts`: refuses unless
 * BOTH the HTTP base and the database host are local. It never sends e-mail.
 * Before building it REFUSES unless (a) the demo tenant's
 * `email_configs.outbound_active` is false and its `smtp_host` is empty, and
 * (b) `platform_settings` has no `email_smtp` row (no platform relay at all).
 * People are created in SQL (no invitation, no welcome mail), and at the end
 * the run prints the tenant's `email_activity_logs` count before and after.
 *
 * HTTP API for domain data, as an admin, agent or requester would. Owner SQL
 * only for what the API cannot do or what would send mail:
 *   1. users (no invitation mail) and the tenant's System Bot — the SQL-built
 *      demo tenant has none, and every rule-written note needs an author;
 *   2. the approval LINKS: `PUT /tickets/:id {status:'awaiting_approval',
 *      approverEmail}` writes no link while outbound e-mail is off (by
 *      design, `services/approval-requests.ts`), so the row is inserted the way
 *      the service inserts it (sha-256 of a random token, status-change count,
 *      7-day expiry);
 *   3. the webhook subscription: the API accepts only public https URLs, and
 *      this one must point nowhere — `https://integracao.demo.example/...`
 *      (RFC 2606 reserved name, never resolves). Delivery is also off on the
 *      dev backend (`WEBHOOK_DELIVERY_ENABLED=false`);
 *   4. cosmetic back-dating, like the KB seed: every ticket is worked through
 *      the API "now", each step recorded against a planned offset; then every
 *      timestamp of that ticket (history, comments, SLA, pauses, automation
 *      log, tags, time entries) is mapped onto the planned timeline, and the
 *      SLA deadlines are recomputed with the product's own
 *      `calculateDeadline` on the back-dated start. Assets, custody
 *      (acknowledged through the API by each holder first) and repair orders
 *      are moved onto a plausible past the same way;
 *   5. KB telemetry (article views, searches): four weeks of history, which
 *      the API — it records "now" and de-duplicates — cannot produce.
 *
 * Usage (backend on BASE, dev database via DB_* env, from backend/):
 *   bun run scripts/seed-site-demo.ts            # build (refuses if already built)
 *   bun run scripts/seed-site-demo.ts --reset    # remove what this script built, then build
 *   bun run scripts/seed-site-demo.ts --remove   # remove what this script built, and stop
 *
 * Login: ana.admin@demo.example / KbManual!2026 — and every user this script
 * creates has the same password.
 */

import postgres from 'postgres';
import {createHash, randomBytes} from 'node:crypto';
import {buildOwnerConnectionString} from '../src/db/owner-connection';
import {calculateDeadline} from '../src/services/sla-calculation';
import {newWebhookSecret} from '../src/services/webhooks/subscriptions';

export {};

const BASE = process.env.BASE ?? 'http://localhost:3000';
const WEB = process.env.WEB ?? 'http://localhost:5173';
/** The demo tenant of `seed-kb-manual-demo.ts`. Not a real tenant anywhere. */
const TENANT = 'de300000-0000-4000-8000-00000000c0de';
const PASSWORD = 'KbManual!2026';
const COMPANY = 'Capivara Logística S.A.';
const WEBHOOK_URL = 'https://integracao.demo.example/webhooks/capydesk';
/**
 * The public help center's subdomain. The host is `<slug>.<KB_PUBLIC_ROOT_DOMAIN>`
 * — on a dev backend `capivara.kb.capydesk.local`, a name that only resolves
 * where a browser is told to map it to 127.0.0.1 (the capture script does).
 */
const PUBLIC_SUBDOMAIN = 'capivara';
const PUBLIC_HOST = `${PUBLIC_SUBDOMAIN}.${process.env.KB_PUBLIC_ROOT_DOMAIN || 'kb.capydesk.local'}`;
/**
 * The public help center's own content: one category of customer-facing
 * articles (pt-BR + en-US, audience "public"). The KB seed's articles are
 * all internal or tenant-only and stay untouched.
 */
const PUBLIC_CATEGORY = {slug: 'clientes', title: 'Clientes e transportadoras', icon: 'local_shipping', description: 'Entregas, coletas, notas fiscais e ocorrências.'};
type PubBlock = {p: string} | {ul: string[]};
interface PubText {title: string; slug: string; excerpt: string; blocks: PubBlock[]}
const PUBLIC_SECTIONS: Array<{slug: string; title: string; description: string; articles: Array<{pt: PubText; en: PubText}>}> = [
  {slug: 'entregas', title: 'Entregas e rastreamento', description: 'Onde está a sua carga e quando ela chega.', articles: [
    {
      pt: {title: 'Como rastrear sua entrega', slug: 'como-rastrear-sua-entrega', excerpt: 'Acompanhe a carga pelo número do pedido ou da nota fiscal.', blocks: [
        {p: 'Você pode acompanhar a entrega a qualquer momento pelo portal do cliente, com o número do pedido ou da nota fiscal.'},
        {ul: ['Abra o portal do cliente e escolha "Rastrear carga".', 'Informe o número do pedido ou a chave da nota fiscal.', 'Veja cada etapa: separação, expedição, em trânsito e entregue.']},
        {p: 'Se o status não mudar em 24 horas úteis, abra uma ocorrência e nossa equipe verifica com a transportadora.'},
      ]},
      en: {title: 'How to track your delivery', slug: 'how-to-track-your-delivery', excerpt: 'Follow your shipment by order or invoice number.', blocks: [
        {p: 'You can follow a delivery at any time in the customer portal, using the order number or the invoice number.'},
        {ul: ['Open the customer portal and choose "Track shipment".', 'Enter the order number or the invoice key.', 'See every step: picking, dispatch, in transit and delivered.']},
        {p: 'If the status does not change within 24 business hours, report an issue and our team checks with the carrier.'},
      ]},
    },
    {
      pt: {title: 'Prazos de entrega por região', slug: 'prazos-de-entrega-por-regiao', excerpt: 'Quantos dias úteis cada região leva a partir da expedição.', blocks: [
        {p: 'Os prazos contam em dias úteis a partir da expedição no centro de distribuição.'},
        {ul: ['Capitais do Sudeste: 1 a 2 dias úteis.', 'Interior do Sudeste e Sul: 2 a 4 dias úteis.', 'Centro-Oeste e Nordeste: 3 a 6 dias úteis.', 'Norte: 5 a 9 dias úteis.']},
      ]},
      en: {title: 'Delivery times by region', slug: 'delivery-times-by-region', excerpt: 'How many business days each region takes after dispatch.', blocks: [
        {p: 'Delivery times are counted in business days from dispatch at the distribution center.'},
        {ul: ['Southeast state capitals: 1 to 2 business days.', 'Southeast countryside and South: 2 to 4 business days.', 'Center-West and Northeast: 3 to 6 business days.', 'North: 5 to 9 business days.']},
      ]},
    },
  ]},
  {slug: 'coletas', title: 'Coletas e agendamento', description: 'Agende coletas e entregas nos nossos CDs.', articles: [
    {
      pt: {title: 'Agendar uma coleta', slug: 'agendar-uma-coleta', excerpt: 'Peça a coleta com 24 horas de antecedência.', blocks: [
        {p: 'Coletas são agendadas com pelo menos 24 horas de antecedência, de segunda a sábado.'},
        {ul: ['Informe o endereço, o volume e o peso aproximado.', 'Escolha a janela de horário.', 'Deixe a nota fiscal pronta para o motorista.']},
      ]},
      en: {title: 'Schedule a pickup', slug: 'schedule-a-pickup', excerpt: 'Request a pickup 24 hours in advance.', blocks: [
        {p: 'Pickups are scheduled at least 24 hours in advance, Monday to Saturday.'},
        {ul: ['Give the address, the volume and the approximate weight.', 'Choose a time window.', 'Have the invoice ready for the driver.']},
      ]},
    },
    {
      pt: {title: 'Janelas de recebimento nos CDs', slug: 'janelas-de-recebimento-nos-cds', excerpt: 'Horários de doca para fornecedores e transportadoras.', blocks: [
        {p: 'Cada CD recebe cargas em janelas agendadas. Chegar fora da janela pode levar a carga para o fim da fila.'},
        {ul: ['CD Cajamar: segunda a sábado, das 6h às 22h.', 'CD Contagem: segunda a sábado, das 6h às 22h.', 'Matriz Campinas: segunda a sexta, das 8h às 17h.']},
      ]},
      en: {title: 'Receiving windows at our DCs', slug: 'receiving-windows-at-our-dcs', excerpt: 'Dock hours for suppliers and carriers.', blocks: [
        {p: 'Each distribution center receives loads in scheduled windows. Arriving outside your window may send the load to the end of the queue.'},
        {ul: ['Cajamar DC: Monday to Saturday, 6 am to 10 pm.', 'Contagem DC: Monday to Saturday, 6 am to 10 pm.', 'Campinas head office: Monday to Friday, 8 am to 5 pm.']},
      ]},
    },
  ]},
  {slug: 'notas-e-ocorrencias', title: 'Notas fiscais e ocorrências', description: 'Segunda via, avarias e extravios.', articles: [
    {
      pt: {title: 'Segunda via de nota fiscal', slug: 'segunda-via-de-nota-fiscal', excerpt: 'Baixe o XML ou o DANFE de qualquer entrega.', blocks: [
        {p: 'O XML e o DANFE de cada entrega ficam disponíveis no portal do cliente por cinco anos.'},
        {ul: ['Abra "Notas fiscais" no portal do cliente.', 'Filtre por período ou pelo número do pedido.', 'Baixe o XML ou o PDF do DANFE.']},
      ]},
      en: {title: 'Get a copy of an invoice', slug: 'get-a-copy-of-an-invoice', excerpt: 'Download the XML or the PDF of any delivery invoice.', blocks: [
        {p: 'The XML and the PDF invoice of every delivery stay available in the customer portal for five years.'},
        {ul: ['Open "Invoices" in the customer portal.', 'Filter by period or by order number.', 'Download the XML or the PDF.']},
      ]},
    },
    {
      pt: {title: 'Registrar avaria ou extravio', slug: 'registrar-avaria-ou-extravio', excerpt: 'O que fazer quando a carga chega danificada ou incompleta.', blocks: [
        {p: 'Registre a ocorrência em até 7 dias corridos após o recebimento.'},
        {ul: ['Anote a avaria no comprovante de entrega, na frente do motorista.', 'Tire fotos da embalagem e do produto.', 'Abra a ocorrência informando a nota fiscal e anexando as fotos.']},
        {p: 'Nossa equipe responde em até 2 dias úteis com o próximo passo.'},
      ]},
      en: {title: 'Report damaged or missing goods', slug: 'report-damaged-or-missing-goods', excerpt: 'What to do when a load arrives damaged or incomplete.', blocks: [
        {p: 'Report the issue within 7 calendar days of receiving the goods.'},
        {ul: ['Note the damage on the proof of delivery, in front of the driver.', 'Take photos of the packaging and the product.', 'Report the issue with the invoice number and the photos.']},
        {p: 'Our team answers within 2 business days with the next step.'},
      ]},
    },
  ]},
];
/** Every KB view row this script writes carries a session id with this prefix. */
const VIEW_SESSION_PREFIX = 'site-demo-';
/**
 * Where the live approval links are written (JSON), for the capture script:
 * the database keeps only their hashes. Local fixture tokens, in the
 * throwaway worktree, never committed.
 */
const LINKS_FILE = process.env.SITE_DEMO_LINKS_FILE ?? `${import.meta.dir}/../.site-demo-approval-links.json`;

const KNOWN = new Set(['--reset', '--remove']);
const unknownArgs = process.argv.slice(2).filter(a => !KNOWN.has(a));
if (unknownArgs.length > 0) {
  console.error(`Unknown argument(s): ${unknownArgs.join(', ')}`);
  console.error('Usage: seed-site-demo.ts [--reset | --remove]');
  process.exit(1);
}
const RESET = process.argv.includes('--reset');
const REMOVE = process.argv.includes('--remove');

// ── local-only interlock ────────────────────────────────────────────────────
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const dbUrl = new URL(buildOwnerConnectionString());
const baseHost = new URL(BASE).hostname;
if (!LOCAL_HOSTS.has(dbUrl.hostname) || !LOCAL_HOSTS.has(baseHost)) {
  console.error(
    '❌ seed-site-demo is a LOCAL fixture.\n' +
      `   HTTP base : ${BASE}\n` +
      `   Database  : ${dbUrl.hostname}:${dbUrl.port || '5432'}${dbUrl.pathname}\n` +
      '   Both must be localhost.'
  );
  process.exit(1);
}

const sql = postgres(buildOwnerConnectionString(), {max: 1, onnotice: () => {}});

// ── deterministic randomness ────────────────────────────────────────────────
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261204);
const between = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;

// ── ids this script owns (fixed, so --remove can find them) ─────────────────
const P = 'de300000-0000-4000-8000-';
const id12 = (prefix: string, n: number) => `${P}${prefix}${String(n).padStart(12 - prefix.length, '0')}`;
const SYSTEM_BOT = id12('5100', 1);

// ── people (all invented) ───────────────────────────────────────────────────
interface Person {
  key: string;
  id: string;
  first: string;
  last: string;
  email: string;
  role: 'admin' | 'agent' | 'end_user';
  dept?: string;
  title?: string;
  office?: string;
  /** Created by the KB seed, not by this script. */
  existing?: boolean;
}
const ascii = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const mk = (
  key: string, n: number, prefix: string, first: string, last: string, role: Person['role'],
  dept?: string, title?: string, office?: string
): Person => ({
  key, id: id12(prefix, n), first, last, role, dept, title, office,
  email: `${ascii(first.split(' ')[0] as string)}.${ascii(last.split(' ').at(-1) as string)}@demo.example`,
});

const OFFICES = {
  matriz: 'Matriz — Campinas (SP)',
  cajamar: 'CD Cajamar (SP)',
  contagem: 'CD Contagem (MG)',
  recife: 'Filial Recife (PE)',
} as const;

const EXISTING: Person[] = [
  {key: 'ana', id: `${P}0000000000a1`, first: 'Ana', last: 'Admin', email: 'ana.admin@demo.example', role: 'admin', existing: true},
  {key: 'bruno', id: `${P}0000000000a2`, first: 'Bruno', last: 'Costa', email: 'bruno.costa@demo.example', role: 'agent', existing: true},
  {key: 'carla', id: `${P}0000000000a3`, first: 'Carla', last: 'Mendes', email: 'carla.mendes@demo.example', role: 'agent', existing: true},
];
const AGENTS: Person[] = [
  mk('fernanda', 1, '5200', 'Fernanda', 'Ribeiro', 'agent', 'Tecnologia da Informação', 'Analista de Suporte N1', OFFICES.matriz),
  mk('gustavo', 2, '5200', 'Gustavo', 'Nogueira', 'agent', 'Tecnologia da Informação', 'Analista de Suporte N1', OFFICES.cajamar),
  mk('helena', 3, '5200', 'Helena', 'Duarte', 'agent', 'Tecnologia da Informação', 'Analista de Infraestrutura', OFFICES.matriz),
  mk('igor', 4, '5200', 'Igor', 'Matsumoto', 'agent', 'Tecnologia da Informação', 'Técnico de Campo', OFFICES.contagem),
  mk('juliana', 5, '5200', 'Juliana', 'Freitas', 'agent', 'Tecnologia da Informação', 'Analista de Sistemas (ERP)', OFFICES.matriz),
  mk('lucas', 6, '5200', 'Lucas', 'Barbosa', 'agent', 'Tecnologia da Informação', 'Analista de Sistemas (WMS/TMS)', OFFICES.cajamar),
];
const R = (n: number, first: string, last: string, dept: string, title: string, office: keyof typeof OFFICES) =>
  mk(`r${n}`, n, '5300', first, last, 'end_user', dept, title, OFFICES[office]);
const REQUESTERS: Person[] = [
  R(1, 'Rodrigo', 'Figueira', 'Diretoria', 'Diretor de Operações', 'matriz'),
  R(2, 'Patrícia', 'Lacerda', 'Financeiro', 'Coordenadora Financeira', 'matriz'),
  R(3, 'Marcelo', 'Tavares', 'Operações', 'Supervisor de Armazém', 'cajamar'),
  R(4, 'Vanessa', 'Moura', 'Faturamento', 'Analista de Faturamento', 'matriz'),
  R(5, 'Thiago', 'Peixoto', 'Transporte', 'Analista de Transportes', 'contagem'),
  R(6, 'Camila', 'Rezende', 'Comercial', 'Executiva de Contas', 'matriz'),
  R(7, 'André', 'Sampaio', 'Expedição', 'Líder de Expedição', 'cajamar'),
  R(8, 'Larissa', 'Quintela', 'Recursos Humanos', 'Analista de RH', 'matriz'),
  R(9, 'Renato', 'Valadares', 'Fiscal', 'Analista Fiscal', 'matriz'),
  R(10, 'Beatriz', 'Antunes', 'Compras', 'Compradora', 'matriz'),
  R(11, 'Felipe', 'Guimarães', 'Operações', 'Conferente', 'contagem'),
  R(12, 'Daniela', 'Cordeiro', 'SAC', 'Analista de SAC', 'recife'),
  R(13, 'Eduardo', 'Brandão', 'Transporte', 'Coordenador de Frota', 'cajamar'),
  R(14, 'Gabriela', 'Siqueira', 'Jurídico', 'Advogada', 'matriz'),
  R(15, 'Henrique', 'Lobato', 'Operações', 'Operador de Empilhadeira', 'cajamar'),
  R(16, 'Isabela', 'Fontes', 'Marketing', 'Analista de Marketing', 'matriz'),
  R(17, 'João Pedro', 'Arantes', 'Expedição', 'Auxiliar de Expedição', 'contagem'),
  R(18, 'Karina', 'Bittencourt', 'Controladoria', 'Controller', 'matriz'),
  R(19, 'Leonardo', 'Pires', 'Operações', 'Gerente do CD', 'contagem'),
  R(20, 'Mariana', 'Teles', 'Comercial', 'Coordenadora Comercial', 'recife'),
  R(21, 'Nelson', 'Carvalhal', 'Manutenção', 'Técnico de Manutenção', 'cajamar'),
  R(22, 'Olívia', 'Prates', 'Qualidade', 'Analista de Qualidade', 'cajamar'),
  R(23, 'Paulo Henrique', 'Viana', 'Transporte', 'Programador de Cargas', 'recife'),
  R(24, 'Raquel', 'Monteiro', 'Recursos Humanos', 'Coordenadora de DP', 'matriz'),
  R(25, 'Sérgio', 'Lins', 'Diretoria', 'Diretor Financeiro', 'matriz'),
  R(26, 'Tatiane', 'Dornelles', 'Faturamento', 'Assistente de Faturamento', 'contagem'),
  R(27, 'Vinícius', 'Amaral', 'Operações', 'Analista de Inventário', 'cajamar'),
  R(28, 'Yasmin', 'Coutinho', 'SAC', 'Atendente', 'recife'),
  R(29, 'Alexandre', 'Furtado', 'Segurança Patrimonial', 'Coordenador de Segurança', 'cajamar'),
  R(30, 'Bianca', 'Morais', 'Financeiro', 'Analista de Contas a Pagar', 'matriz'),
  R(31, 'Caio', 'Medeiros', 'Operações', 'Supervisor de Recebimento', 'contagem'),
  R(32, 'Débora', 'Salgado', 'Compras', 'Analista de Suprimentos', 'matriz'),
  R(33, 'Emerson', 'Batista', 'Transporte', 'Motorista Líder', 'cajamar'),
  R(34, 'Flávia', 'Rangel', 'Comercial', 'Assistente Comercial', 'matriz'),
  R(35, 'Guilherme', 'Queiroz', 'Operações', 'Analista de Planejamento', 'cajamar'),
  R(36, 'Heloísa', 'Barreto', 'Fiscal', 'Coordenadora Fiscal', 'matriz'),
  R(37, 'Ítalo', 'Mesquita', 'Expedição', 'Conferente', 'recife'),
  R(38, 'Jéssica', 'Albuquerque', 'Recursos Humanos', 'Analista de Treinamento', 'contagem'),
];
const NEW_PEOPLE = [...AGENTS, ...REQUESTERS];
const PEOPLE = new Map<string, Person>([...EXISTING, ...NEW_PEOPLE].map(p => [p.key, p]));
const person = (key: string): Person => {
  const p = PEOPLE.get(key);
  if (!p) throw new Error(`unknown person ${key}`);
  return p;
};
const APPROVER = person('r1'); // Rodrigo Figueira, Diretor de Operações

// ── groups ──────────────────────────────────────────────────────────────────
// Infra/Atendimento/Pessoas come from the KB seed; Sistemas is ours.
const GROUPS = {
  infra: {id: `${P}0000000000b1`, name: 'Infraestrutura de TI', members: ['bruno', 'helena', 'igor'], existing: true},
  atendimento: {id: `${P}0000000000b2`, name: 'Atendimento', members: ['carla', 'fernanda', 'gustavo'], existing: true},
  sistemas: {id: '', name: 'Sistemas Corporativos', members: ['juliana', 'lucas'], existing: false},
};
type GroupKey = keyof typeof GROUPS;

// ── HTTP ────────────────────────────────────────────────────────────────────
const tokens = new Map<string, string>();
async function api<T = any>(who: string, method: string, path: string, body?: unknown): Promise<T> {
  let token = tokens.get(who);
  if (!token) {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-tenant-id': TENANT},
      body: JSON.stringify({email: person(who).email, password: PASSWORD}),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`login ${who} → ${res.status}: ${text.slice(0, 300)}`);
    token = (JSON.parse(text) as {token: string}).token;
    tokens.set(who, token);
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {'content-type': 'application/json', 'x-tenant-id': TENANT, authorization: `Bearer ${token}`},
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${who} ${method} ${path} → ${res.status}: ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

// ── removal (only what this script created) ─────────────────────────────────
const NEW_IDS = [SYSTEM_BOT, ...NEW_PEOPLE.map(p => p.id)];
const TAG_NAMES = ['parada-de-operacao', 'diretoria', 'sem-retorno', 'acessos', 'recorrente', 'cd-cajamar', 'cd-contagem', 'filial-recife', 'matriz'];
const CATALOG_NAMES = ['Acessos e Contas', 'Equipamentos', 'Rede e Conectividade', 'Sistemas Corporativos', 'E-mail e Colaboração'];
const SCHEDULE_NAMES = ['Horário comercial — Matriz', 'Turno estendido — CDs'];
const POLICY_NAMES = [
  'Urgente — qualquer fila', 'Acessos e Contas', 'Sistemas Corporativos (ERP/WMS/TMS)',
  'Infraestrutura de TI', 'Atendimento N1 (padrão)',
];
const RULE_NAMES = [
  'Parada de operação no CD → Urgente', 'Chamados da Diretoria → prioridade Alta',
  'Acessos: etiqueta automática', 'Prioridade virou Urgente → nota para a coordenação',
  'Sem retorno do solicitante há 2 dias úteis', 'Coletor ou etiquetadora parada → avisar o solicitante',
];
const VENDOR_NAMES = ['ReparaTec Assistência Técnica', 'Etiqueta Certa Automação', 'MobiServ Coletores e Móveis'];
const ASSET_CATEGORY_NAMES = ['Notebooks', 'Desktops', 'Monitores', 'Celulares', 'Coletores de dados', 'Impressoras de etiquetas', 'Impressoras', 'Rede e Wi-Fi'];

// SLA holidays this script creates (tenant-wide unless `cds`). Declared here
// because `removeOurs` identifies its own rows by exactly these name+date pairs.
const HOLIDAYS: Array<{name: string; date: string; recurring: boolean; cds?: boolean}> = [
  {name: 'Confraternização Universal', date: '2026-01-01', recurring: true},
  {name: 'Carnaval', date: '2026-02-16', recurring: false},
  {name: 'Carnaval', date: '2026-02-17', recurring: false},
  {name: 'Sexta-feira Santa', date: '2026-04-03', recurring: false},
  {name: 'Tiradentes', date: '2026-04-21', recurring: true},
  {name: 'Dia do Trabalho', date: '2026-05-01', recurring: true},
  {name: 'Corpus Christi', date: '2026-06-04', recurring: false},
  {name: 'Independência do Brasil', date: '2026-09-07', recurring: true},
  {name: 'Nossa Senhora Aparecida', date: '2026-10-12', recurring: true},
  {name: 'Finados', date: '2026-11-02', recurring: true},
  {name: 'Proclamação da República', date: '2026-11-15', recurring: true},
  {name: 'Dia da Consciência Negra', date: '2026-11-20', recurring: true},
  {name: 'Natal', date: '2026-12-25', recurring: true},
  {name: 'Inventário anual — CDs fechados', date: '2026-12-30', recurring: false, cds: true},
  {name: 'Carnaval', date: '2027-02-08', recurring: false},
  {name: 'Carnaval', date: '2027-02-09', recurring: false},
  {name: 'Sexta-feira Santa', date: '2027-03-26', recurring: false},
  {name: 'Corpus Christi', date: '2027-05-27', recurring: false},
];

async function removeOurs(): Promise<void> {
  await sql.begin(async txn => {
    const tx = txn as unknown as postgres.Sql;
    const t = TENANT;
    // Tickets this script opened: every requester is one of OUR people.
    const tk = await tx`SELECT id FROM tickets WHERE tenant_id = ${t} AND requester_id = ANY(${NEW_IDS}::uuid[])`;
    const ticketIds = tk.map(r => (r as {id: string}).id);
    await tx`DELETE FROM webhook_subscriptions WHERE tenant_id = ${t} AND url = ${WEBHOOK_URL}`;
    // KB telemetry this script wrote (step 13): our session ids, our searchers.
    await tx`DELETE FROM kb_article_views WHERE tenant_id = ${t} AND session_id LIKE ${VIEW_SESSION_PREFIX + '%'}`;
    await tx`DELETE FROM kb_search_queries WHERE tenant_id = ${t} AND searcher_id = ANY(${NEW_IDS}::uuid[])`;
    // The public help center (step 12): our host only, then the flag off.
    await tx`DELETE FROM tenant_domains WHERE tenant_id = ${t} AND host = ${PUBLIC_HOST}`;
    // Its public articles: our category only (articles → sections → category).
    const pubCat = tx`SELECT id FROM kb_categories WHERE tenant_id = ${t} AND slug = ${PUBLIC_CATEGORY.slug}`;
    await tx`DELETE FROM kb_articles WHERE tenant_id = ${t} AND (section_id IN (SELECT id FROM kb_sections WHERE category_id IN (${pubCat}))
               OR published_section_id IN (SELECT id FROM kb_sections WHERE category_id IN (${pubCat})))`;
    await tx`DELETE FROM kb_sections WHERE tenant_id = ${t} AND category_id IN (${pubCat})`;
    await tx`DELETE FROM kb_categories WHERE tenant_id = ${t} AND slug = ${PUBLIC_CATEGORY.slug}`;
    await tx`UPDATE tenants SET knowledge_base_public_enabled = false WHERE id = ${t}`;
    // Repair orders / custody / assets (asset numbers are ours: CAP-…).
    const as = await tx`SELECT id FROM assets WHERE tenant_id = ${t} AND company_asset_number LIKE 'CAP-%'`;
    const assetIds = as.map(r => (r as {id: string}).id);
    if (assetIds.length > 0) {
      await tx`UPDATE tickets SET asset_id = NULL WHERE tenant_id = ${t} AND asset_id = ANY(${assetIds}::uuid[])`;
      // Assignments first: a loaner's assignment references its repair order.
      await tx`DELETE FROM asset_assignments WHERE tenant_id = ${t} AND asset_id = ANY(${assetIds}::uuid[])`;
      await tx`DELETE FROM asset_repair_orders WHERE tenant_id = ${t} AND asset_id = ANY(${assetIds}::uuid[])`;
      await tx`DELETE FROM assets WHERE tenant_id = ${t} AND id = ANY(${assetIds}::uuid[])`;
    }
    await tx`DELETE FROM asset_vendors WHERE tenant_id = ${t} AND name = ANY(${VENDOR_NAMES})`;
    await tx`DELETE FROM asset_categories WHERE tenant_id = ${t} AND name = ANY(${ASSET_CATEGORY_NAMES})`;
    if (ticketIds.length > 0) {
      await tx`DELETE FROM automation_execution_logs WHERE tenant_id = ${t} AND ticket_id = ANY(${ticketIds}::uuid[])`;
      await tx`DELETE FROM tickets WHERE tenant_id = ${t} AND id = ANY(${ticketIds}::uuid[])`;
    }
    await tx`DELETE FROM automation_rules WHERE tenant_id = ${t} AND name = ANY(${RULE_NAMES})`;
    await tx`DELETE FROM sla_policies WHERE tenant_id = ${t} AND name = ANY(${POLICY_NAMES})`;
    await tx`UPDATE assignment_groups SET schedule_id = NULL WHERE tenant_id = ${t}
             AND schedule_id IN (SELECT id FROM sla_schedules WHERE tenant_id = ${t} AND name = ANY(${SCHEDULE_NAMES}))`;
    // Only OUR holidays: those of our calendars, plus the tenant-wide rows
    // that match one of our exact (name, date) pairs. Another tenant-wide
    // holiday (added by hand or by another seed) is left alone.
    await tx`DELETE FROM sla_holidays WHERE tenant_id = ${t} AND schedule_id IN
             (SELECT id FROM sla_schedules WHERE tenant_id = ${t} AND name = ANY(${SCHEDULE_NAMES}))`;
    const tw = HOLIDAYS.filter(h => !h.cds);
    await tx`DELETE FROM sla_holidays WHERE tenant_id = ${t} AND schedule_id IS NULL
             AND (name, (date AT TIME ZONE 'UTC')::date) IN (
               SELECT * FROM unnest(${tw.map(h => h.name)}::text[], ${tw.map(h => h.date)}::date[]))`;
    await tx`DELETE FROM sla_schedules WHERE tenant_id = ${t} AND name = ANY(${SCHEDULE_NAMES})`;
    // Catalog: categories → subcategories → topics → items cascade.
    await tx`DELETE FROM catalog_items WHERE tenant_id = ${t} AND topic_id IN (
               SELECT tp.id FROM topics tp JOIN subcategories s ON s.id = tp.subcategory_id
               JOIN categories c ON c.id = s.category_id WHERE c.tenant_id = ${t} AND c.name = ANY(${CATALOG_NAMES}))`;
    await tx`DELETE FROM categories WHERE tenant_id = ${t} AND name = ANY(${CATALOG_NAMES})`;
    await tx`DELETE FROM tags WHERE tenant_id = ${t} AND name = ANY(${TAG_NAMES})`;
    await tx`DELETE FROM assignment_group_members WHERE user_id = ANY(${NEW_IDS}::uuid[])`;
    await tx`DELETE FROM assignment_groups WHERE tenant_id = ${t} AND name = ${GROUPS.sistemas.name}`;
    await tx`UPDATE tenants SET system_user_id = NULL WHERE id = ${t} AND system_user_id = ${SYSTEM_BOT}`;
    // Rows that only reference our people (audit trails of the run).
    await tx`DELETE FROM ticket_reads WHERE user_id = ANY(${NEW_IDS}::uuid[])`;
    await tx`DELETE FROM users WHERE tenant_id = ${t} AND id = ANY(${NEW_IDS}::uuid[])`;
    // Settings back to what the KB seed leaves.
    await tx`UPDATE tenants SET name = 'Demo', catalog_enabled = false, automation_scheduler_enabled = false,
               awaiting_requester_enabled = false, awaiting_approval_enabled = false,
               awaiting_third_party_enabled = false, industry = NULL, company_size = NULL
             WHERE id = ${t}`;
    await tx`UPDATE tenant_kb_theme SET portal_title = 'Portal Demo', custom_css_slot = NULL WHERE tenant_id = ${t}`;
    console.log(`🧹 removed: ${ticketIds.length} tickets, ${assetIds.length} assets, ${NEW_IDS.length} people (+ rules, SLA, catalog, tags, vendors, webhook)`);
  });
}

// ── run: preconditions ──────────────────────────────────────────────────────
const tenantRow = await sql`SELECT id FROM tenants WHERE id = ${TENANT}`;
if (tenantRow.length === 0) {
  console.error('❌ demo tenant missing — run scripts/seed-kb-manual-demo.ts first.');
  await sql.end();
  process.exit(1);
}
// Checked BEFORE anything is removed or written, so a refusal changes nothing.
// Outbound e-mail must be OFF for this tenant, the tenant must name no SMTP
// host, and the platform must have no SMTP relay at all: a fresh dev database
// has no `platform_settings.email_smtp` row (it is seeded only from the
// SIGNUP_SMTP_* env vars, empty in `.env.example`), and the admin's SMTP test
// buttons send through it whatever `outbound_active` says (product CLAUDE.md).
const platformSmtp = await sql`SELECT count(*)::int AS n FROM platform_settings WHERE key = 'email_smtp'`;
if ((platformSmtp[0] as {n: number}).n > 0) {
  console.error('❌ refusing: platform_settings has an email_smtp row (a platform SMTP relay is configured).');
  await sql.end();
  process.exit(1);
}
const ec = await sql`SELECT outbound_active, smtp_host FROM email_configs WHERE tenant_id = ${TENANT}`;
const ecRow = ec[0] as {outbound_active: boolean; smtp_host: string | null} | undefined;
if (ec.length !== 1 || ecRow?.outbound_active !== false || (ecRow.smtp_host ?? '').trim() !== '') {
  console.error('❌ refusing: the demo tenant must have email_configs.outbound_active = false and no smtp_host.');
  await sql.end();
  process.exit(1);
}
const ours = await sql`SELECT count(*)::int AS n FROM users WHERE tenant_id = ${TENANT} AND id = ANY(${NEW_IDS}::uuid[])`;
if ((ours[0] as {n: number}).n > 0) {
  if (!RESET && !REMOVE) {
    console.error('❌ already built. Re-run with --reset to rebuild, or --remove to take it out.');
    await sql.end();
    process.exit(1);
  }
  await removeOurs();
}
if (REMOVE) {
  await sql.end();
  process.exit(0);
}
const mailBefore = await sql`SELECT count(*)::int AS n FROM email_activity_logs WHERE tenant_id = ${TENANT}`;

// ── 1. people (owner SQL — no invitation mail) ──────────────────────────────
{
  const hash = await Bun.password.hash(PASSWORD, {algorithm: 'bcrypt', cost: 10});
  const botHash = await Bun.password.hash(randomBytes(32).toString('base64url'), {algorithm: 'bcrypt', cost: 10});
  await sql.begin(async txn => {
    const tx = txn as unknown as postgres.Sql;
    const sys = await tx`SELECT system_user_id FROM tenants WHERE id = ${TENANT}`;
    if (!(sys[0] as {system_user_id: string | null}).system_user_id) {
      await tx`INSERT INTO users (id, tenant_id, email, password_hash, first_name, last_name, role, origin)
               VALUES (${SYSTEM_BOT}, ${TENANT}, 'system@demo-kb-manual.internal', ${botHash}, 'System', 'Bot', 'agent', 'system')`;
      await tx`UPDATE tenants SET system_user_id = ${SYSTEM_BOT} WHERE id = ${TENANT}`;
    }
    for (const p of NEW_PEOPLE) {
      await tx`
        INSERT INTO users (id, tenant_id, email, password_hash, first_name, last_name, role, origin,
                           department, job_title, office_location, company, preferred_language)
        VALUES (${p.id}, ${TENANT}, ${p.email}, ${hash}, ${p.first}, ${p.last}, ${p.role}, 'manual',
                ${p.dept ?? null}, ${p.title ?? null}, ${p.office ?? null}, ${COMPANY}, 'pt-BR')`;
    }
  });
  console.log(`👥 ${AGENTS.length} agents + ${REQUESTERS.length} requesters (+ System Bot)`);
}

// ── 2. tenant settings, groups, tags, catalog ───────────────────────────────
await api('ana', 'PUT', '/admin/settings/tenant', {
  name: COMPANY, catalogEnabled: true, tagsEnabled: true, industry: 'Logística e armazenagem', companySize: '201-1000',
});
await api('ana', 'PUT', '/admin/kb/public-config', {
  theme: {portalTitle: COMPANY, primaryColor: '#1F5F8B', secondaryColor: '#D9822B'},
});
await api('ana', 'PUT', '/admin/settings/waiting-states', {
  awaitingRequesterEnabled: true, awaitingRequesterAutoReturn: true,
  awaitingApprovalEnabled: true, approvalLinkEnabled: true, approvalDomainsOnly: false,
  awaitingThirdPartyEnabled: true,
});
{
  const g = await api<{group?: {id: string}; id?: string}>('ana', 'POST', '/admin/assignment-groups', {
    name: GROUPS.sistemas.name, description: 'ERP, WMS e TMS — sustentação e integrações.',
  });
  GROUPS.sistemas.id = (g.group?.id ?? g.id) as string;
  for (const [key, grp] of Object.entries(GROUPS) as Array<[GroupKey, (typeof GROUPS)[GroupKey]]>) {
    for (const m of grp.members) {
      const p = person(m);
      if (p.existing && grp.existing) continue; // the KB seed already joined them
      await api('ana', 'POST', `/admin/assignment-groups/${grp.id}/members`, {userId: p.id});
    }
    void key;
  }
}
const TAG_COLORS: Record<string, string> = {
  'parada-de-operacao': '#C62828', diretoria: '#6A1B9A', 'sem-retorno': '#EF6C00', acessos: '#1565C0',
  recorrente: '#5D4037', 'cd-cajamar': '#2E7D32', 'cd-contagem': '#00838F', 'filial-recife': '#AD1457', matriz: '#455A64',
};
const tagIds = new Map<string, string>();
for (const name of TAG_NAMES) {
  const r = await api<{tag: {id: string}}>('ana', 'POST', '/admin/tags', {name, color: TAG_COLORS[name]});
  tagIds.set(name, r.tag.id);
}
const tag = (n: string) => tagIds.get(n) as string;

type ItemKey =
  | 'senha' | 'acesso' | 'notebook' | 'periferico' | 'software' | 'impressora' | 'coletor' | 'celular'
  | 'wifi' | 'vpn' | 'erp' | 'wms' | 'tms' | 'email';
interface ItemSpec {name: string; short: string; group: GroupKey; priority: 'low' | 'medium' | 'high' | 'urgent'}
const CATALOG: Array<{name: string; icon: string; description: string; subs: Array<{name: string; topics: Array<{name: string; items: Partial<Record<ItemKey, ItemSpec>>}>}>}> = [
  {name: 'Acessos e Contas', icon: 'key', description: 'Senhas, bloqueios e permissões.', subs: [
    {name: 'Contas corporativas', topics: [
      {name: 'Senhas e bloqueios', items: {senha: {name: 'Desbloqueio de conta ou troca de senha', short: 'Conta bloqueada, senha expirada ou segundo fator.', group: 'atendimento', priority: 'medium'}}},
      {name: 'Permissões', items: {acesso: {name: 'Novo acesso a sistema ou pasta', short: 'Pastas de rede, perfis do ERP/WMS, novos colaboradores.', group: 'atendimento', priority: 'low'}}},
    ]},
  ]},
  {name: 'Equipamentos', icon: 'computer', description: 'Computadores, periféricos, impressoras e coletores.', subs: [
    {name: 'Estações de trabalho', topics: [
      {name: 'Defeitos', items: {notebook: {name: 'Notebook ou desktop com defeito', short: 'Não liga, lento, tela, teclado, bateria.', group: 'infra', priority: 'medium'}}},
      {name: 'Solicitações', items: {
        periferico: {name: 'Solicitar periférico', short: 'Mouse, teclado, headset, monitor, dock.', group: 'atendimento', priority: 'low'},
        software: {name: 'Instalação de software', short: 'Programas fora da imagem padrão (pode exigir aprovação).', group: 'atendimento', priority: 'low'},
      }},
    ]},
    {name: 'Operação logística', topics: [
      {name: 'Impressão e etiquetas', items: {impressora: {name: 'Impressora ou etiquetadora', short: 'DANFE, etiquetas de volume, atolamentos.', group: 'infra', priority: 'high'}}},
      {name: 'Coletores e móveis', items: {
        coletor: {name: 'Coletor de dados (RF)', short: 'Leitura, bateria, Wi-Fi do armazém.', group: 'infra', priority: 'high'},
        celular: {name: 'Celular corporativo', short: 'Linha, chip, e-mail no celular.', group: 'atendimento', priority: 'medium'},
      }},
    ]},
  ]},
  {name: 'Rede e Conectividade', icon: 'wifi', description: 'Wi-Fi, rede cabeada e acesso remoto.', subs: [
    {name: 'Conectividade', topics: [
      {name: 'Rede local', items: {wifi: {name: 'Wi-Fi ou rede cabeada', short: 'Sem conexão, lentidão, ponto de rede.', group: 'infra', priority: 'medium'}}},
      {name: 'Acesso remoto', items: {vpn: {name: 'VPN e acesso remoto', short: 'Conexão, certificado, liberação de home office.', group: 'infra', priority: 'medium'}}},
    ]},
  ]},
  {name: 'Sistemas Corporativos', icon: 'apps', description: 'ERP, WMS e TMS.', subs: [
    {name: 'Sistemas de gestão', topics: [
      {name: 'ERP', items: {erp: {name: 'ERP — faturamento, fiscal e financeiro', short: 'NF-e, relatórios, cadastros.', group: 'sistemas', priority: 'high'}}},
      {name: 'WMS', items: {wms: {name: 'WMS — operação de armazém', short: 'Ondas, saldos, etiquetas de volume.', group: 'sistemas', priority: 'high'}}},
      {name: 'TMS', items: {tms: {name: 'TMS — roteirização e transporte', short: 'CT-e, rotas, app de entregas.', group: 'sistemas', priority: 'medium'}}},
    ]},
  ]},
  {name: 'E-mail e Colaboração', icon: 'mail', description: 'E-mail, Teams e listas.', subs: [
    {name: 'Comunicação', topics: [
      {name: 'E-mail e Teams', items: {email: {name: 'E-mail, Teams e agenda', short: 'Caixa cheia, reuniões, listas de distribuição.', group: 'atendimento', priority: 'medium'}}},
    ]},
  ]},
];
const itemIds = new Map<ItemKey, string>();
const itemSpec = new Map<ItemKey, ItemSpec>();
const categoryIds = new Map<string, string>();
for (const [ci, c] of CATALOG.entries()) {
  const cr = await api<{category: {id: string}}>('ana', 'POST', '/admin/catalog/categories', {name: c.name, icon: c.icon, description: c.description, sortOrder: ci});
  categoryIds.set(c.name, cr.category.id);
  for (const [si, s] of c.subs.entries()) {
    const sr = await api<{subcategory: {id: string}}>('ana', 'POST', `/admin/catalog/categories/${cr.category.id}/subcategories`, {name: s.name, sortOrder: si});
    for (const [ti, tp] of s.topics.entries()) {
      const tr = await api<{topic: {id: string}}>('ana', 'POST', `/admin/catalog/subcategories/${sr.subcategory.id}/topics`, {name: tp.name, sortOrder: ti});
      for (const [ii, [k, it]] of (Object.entries(tp.items) as Array<[ItemKey, ItemSpec]>).entries()) {
        const ir = await api<{item: {id: string}}>('ana', 'POST', `/admin/catalog/topics/${tr.topic.id}/items`, {
          name: it.name, shortDescription: it.short, assignmentGroupId: GROUPS[it.group].id, defaultPriority: it.priority, sortOrder: ii,
        });
        itemIds.set(k, ir.item.id);
        itemSpec.set(k, it);
      }
    }
  }
}
console.log(`🗂️  catalog: ${CATALOG.length} categories, ${itemIds.size} items; ${TAG_NAMES.length} tags; group "${GROUPS.sistemas.name}"`);

// ── 3. SLA: calendars, holidays, policies ───────────────────────────────────
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const hours = (start: string, end: string, workDays: number) =>
  DAYS.map((d, i) => ({dayOfWeek: d, startTime: start, endTime: end, isWorkingDay: i < workDays}));
const schedMatriz = await api<any>('ana', 'POST', '/admin/sla/schedules', {
  name: SCHEDULE_NAMES[0], description: 'Segunda a sexta, 8h às 18h.', timezone: 'America/Sao_Paulo', isDefault: true,
  workingHours: hours('08:00', '18:00', 5),
});
const schedCds = await api<any>('ana', 'POST', '/admin/sla/schedules', {
  name: SCHEDULE_NAMES[1], description: 'Segunda a sábado, 6h às 22h — operação dos CDs.', timezone: 'America/Sao_Paulo', isDefault: false,
  workingHours: hours('06:00', '22:00', 6),
});
const schedId = (r: any): string => r.schedule?.id ?? r.id;
for (const h of HOLIDAYS) {
  await api('ana', 'POST', '/admin/sla/holidays', {
    name: h.name, date: h.date, isRecurringYearly: h.recurring, scheduleId: h.cds ? schedId(schedCds) : null,
  });
}
const PAUSED = ['awaiting_requester', 'awaiting_third_party', 'awaiting_approval'];
const POLICIES = [
  {name: POLICY_NAMES[0], description: 'Qualquer chamado Urgente, 24 horas por dia.', priority: 'urgent', fr: 15, res: 240, mode: 'calendar_hours', sortOrder: 0},
  {name: POLICY_NAMES[1], description: 'Desbloqueios e acessos: resposta rápida.', categoryId: categoryIds.get('Acessos e Contas'), fr: 30, res: 600, mode: 'business_hours', scheduleId: schedId(schedMatriz), sortOrder: 1},
  {name: POLICY_NAMES[2], description: 'Sistemas que param a operação dos CDs.', assignmentGroupId: GROUPS.sistemas.id, fr: 60, res: 960, mode: 'business_hours', scheduleId: schedId(schedCds), sortOrder: 2},
  {name: POLICY_NAMES[3], description: 'Equipamentos, rede e impressão.', assignmentGroupId: GROUPS.infra.id, fr: 120, res: 1800, mode: 'business_hours', scheduleId: schedId(schedMatriz), sortOrder: 3},
  {name: POLICY_NAMES[4], description: 'Primeiro nível — tudo o que cai no Atendimento.', assignmentGroupId: GROUPS.atendimento.id, fr: 60, res: 1200, mode: 'business_hours', scheduleId: schedId(schedMatriz), sortOrder: 4},
];
for (const p of POLICIES) {
  const {fr, res, mode, ...rest} = p;
  await api('ana', 'POST', '/admin/sla/policies', {
    ...rest, firstResponseTargetMinutes: fr, resolutionTargetMinutes: res, calculationMode: mode, pausedStatuses: PAUSED,
  });
}
console.log(`⏱️  SLA: 2 calendars, ${HOLIDAYS.length} holidays, ${POLICIES.length} policies`);
const workSched = await (async () => {
  const r = await api<any>('ana', 'GET', '/admin/sla/schedules');
  const list: any[] = r.schedules ?? r;
  return list.find(x => x.id === schedId(schedMatriz));
})();
const workHolidays = await (async () => {
  const r = await api<any>('ana', 'GET', '/admin/sla/holidays');
  const list: any[] = r.holidays ?? r;
  return list.filter(h => h.scheduleId === null || h.scheduleId === workSched.id).map(h => ({...h, date: new Date(h.date)}));
})();

// ── 4. automation rules (before the tickets, so they run on them) ───────────
const cond = (subject: string, operator: string, value?: unknown) => ({subject, operator, ...(value === undefined ? {} : {value})});
const RULES = [
  {
    // The nested one: AND( group = Sistemas, OR(subject has "parado", subject has "parada", description has "operação parada") )
    name: RULE_NAMES[0], eventType: 'ticket.created', sortOrder: 1,
    description: 'Chamado de Sistemas que fala em parada de operação vira Urgente e avisa o plantão.',
    root: {logicalOperator: 'and', negate: false,
      conditions: [cond('ticket.assignmentGroupId', 'is', GROUPS.sistemas.id)],
      groups: [{logicalOperator: 'or', negate: false, groups: [], conditions: [
        cond('ticket.subject', 'contains', 'parado'), cond('ticket.subject', 'contains', 'parada'),
        cond('ticket.description', 'contains', 'operação parada'),
      ]}]},
    actions: [
      {type: 'set_field', params: {field: 'ticket.priority', value: 'urgent'}},
      {type: 'add_tag', params: {tagId: tag('parada-de-operacao')}},
      {type: 'add_internal_note', params: {body: 'Regra automática: possível parada de operação no CD. Prioridade elevada para Urgente — acionar o plantão de Sistemas.'}},
    ],
  },
  {
    name: RULE_NAMES[1], eventType: 'ticket.created', sortOrder: 2,
    description: 'Diretoria sempre com prioridade Alta (exceto se já for Urgente).',
    root: {logicalOperator: 'and', negate: false, groups: [], conditions: [
      cond('requester.department', 'is', 'Diretoria'), cond('ticket.priority', 'is_not', 'urgent'),
    ]},
    actions: [
      {type: 'set_field', params: {field: 'ticket.priority', value: 'high'}},
      {type: 'add_tag', params: {tagId: tag('diretoria')}},
    ],
  },
  {
    name: RULE_NAMES[2], eventType: 'ticket.created', sortOrder: 3,
    description: 'Etiqueta "acessos" em tudo o que chega pela categoria Acessos e Contas.',
    root: {logicalOperator: 'and', negate: false, groups: [], conditions: [
      cond('ticket.categoryId', 'is', categoryIds.get('Acessos e Contas')),
    ]},
    actions: [{type: 'add_tag', params: {tagId: tag('acessos')}}],
  },
  {
    // The one that visibly does NOT fire: a bulk edit made without
    // "executar automações" is logged as `suppressed` (see step 7).
    name: RULE_NAMES[3], eventType: 'ticket.field_changed', sortOrder: 4,
    description: 'Quando a prioridade muda para Urgente, registra nota interna para a coordenação.',
    root: {logicalOperator: 'and', negate: false, groups: [], conditions: [
      cond('ticket.priority', 'changed'), cond('ticket.priority', 'is', 'urgent'),
    ]},
    actions: [{type: 'add_internal_note', params: {body: 'Prioridade alterada para Urgente — coordenação de TI avisada.'}}],
  },
  {
    name: RULE_NAMES[4], eventType: 'time.tick', kind: 'time_based', sortOrder: 5,
    // `hoursSinceLastRequesterReply` is NULL (never matches) on a ticket the
    // requester never answered, so the clock is the AGENT's last reply, in
    // business hours of the tenant's default calendar.
    description: 'Aguardando o solicitante há mais de 2 dias úteis desde a última resposta da TI: etiqueta e nota para avaliar o encerramento.',
    idempotenceWindowHours: 168, perCycleCap: 50,
    root: {logicalOperator: 'and', negate: false, groups: [], conditions: [
      cond('ticket.status', 'is', 'awaiting_requester'), cond('ticket.businessHoursSinceLastAgentReply', 'greater_than', 20),
    ]},
    actions: [
      {type: 'add_tag', params: {tagId: tag('sem-retorno')}},
      {type: 'add_internal_note', params: {body: 'Sem retorno do solicitante há mais de 2 dias úteis. Avaliar encerramento com o solicitante.'}},
    ],
  },
];
for (const r of RULES) await api('ana', 'POST', '/admin/rules', {isActive: true, selfExclude: true, ...r});
console.log(`🤖 ${RULES.length} rules`);

// ── 5. assets, custody, vendors ─────────────────────────────────────────────
const assetCat = new Map<string, string>();
for (const name of ASSET_CATEGORY_NAMES) {
  const r = await api<{category: {id: string}}>('ana', 'POST', '/admin/asset-categories', {name});
  assetCat.set(name, r.category.id);
}
type Holder = {user: string} | {group: GroupKey} | null;
const ASSETS: Array<{key: string; cat: string; name: string; num: string; maker: string; model: string; serial: string; loc: string; holder: Holder; cond?: string}> = [
  {key: 'nbPatricia', cat: 'Notebooks', name: 'Notebook Dell Latitude 5450', num: 'CAP-NB-0112', maker: 'Dell', model: 'Latitude 5450', serial: 'DL5450X0112', loc: OFFICES.matriz, holder: {user: 'r2'}, cond: 'Novo, com carregador e mochila.'},
  {key: 'nbVanessa', cat: 'Notebooks', name: 'Notebook Lenovo ThinkPad T14', num: 'CAP-NB-0118', maker: 'Lenovo', model: 'ThinkPad T14 Gen 4', serial: 'LNVT14X0118', loc: OFFICES.matriz, holder: {user: 'r4'}},
  {key: 'nbRodrigo', cat: 'Notebooks', name: 'Notebook Apple MacBook Air 13"', num: 'CAP-NB-0121', maker: 'Apple', model: 'MacBook Air M3', serial: 'C02MBA0121', loc: OFFICES.matriz, holder: {user: 'r1'}},
  {key: 'nbCamila', cat: 'Notebooks', name: 'Notebook Dell Latitude 5450', num: 'CAP-NB-0127', maker: 'Dell', model: 'Latitude 5450', serial: 'DL5450X0127', loc: OFFICES.matriz, holder: {user: 'r6'}},
  {key: 'nbThiago', cat: 'Notebooks', name: 'Notebook Lenovo ThinkPad E14', num: 'CAP-NB-0133', maker: 'Lenovo', model: 'ThinkPad E14 Gen 5', serial: 'LNVE14X0133', loc: OFFICES.contagem, holder: {user: 'r5'}},
  {key: 'nbKarina', cat: 'Notebooks', name: 'Notebook Dell Latitude 7450', num: 'CAP-NB-0140', maker: 'Dell', model: 'Latitude 7450', serial: 'DL7450X0140', loc: OFFICES.matriz, holder: {user: 'r18'}},
  {key: 'nbJuliana', cat: 'Notebooks', name: 'Notebook Lenovo ThinkPad T14', num: 'CAP-NB-0145', maker: 'Lenovo', model: 'ThinkPad T14 Gen 4', serial: 'LNVT14X0145', loc: OFFICES.matriz, holder: {user: 'juliana'}},
  {key: 'nbPool1', cat: 'Notebooks', name: 'Notebook Lenovo ThinkPad E14 (empréstimo)', num: 'CAP-NB-0901', maker: 'Lenovo', model: 'ThinkPad E14 Gen 4', serial: 'LNVE14X0901', loc: OFFICES.matriz, holder: {group: 'atendimento'}, cond: 'Pool de empréstimo do Atendimento.'},
  {key: 'nbSpare', cat: 'Notebooks', name: 'Notebook Dell Latitude 3440 (reserva)', num: 'CAP-NB-0902', maker: 'Dell', model: 'Latitude 3440', serial: 'DL3440X0902', loc: 'Almoxarifado de TI — Matriz', holder: null},
  {key: 'dkFaturamento', cat: 'Desktops', name: 'Desktop HP ProDesk 400 G9', num: 'CAP-DT-0204', maker: 'HP', model: 'ProDesk 400 G9', serial: 'HPPD4000204', loc: `${OFFICES.contagem} — Faturamento`, holder: {user: 'r26'}},
  {key: 'dkRecebimento', cat: 'Desktops', name: 'Desktop Dell OptiPlex 7010', num: 'CAP-DT-0211', maker: 'Dell', model: 'OptiPlex 7010', serial: 'DLOP70100211', loc: `${OFFICES.cajamar} — Recebimento`, holder: {user: 'r3'}},
  {key: 'dkSac', cat: 'Desktops', name: 'Desktop Dell OptiPlex 7010', num: 'CAP-DT-0215', maker: 'Dell', model: 'OptiPlex 7010', serial: 'DLOP70100215', loc: `${OFFICES.recife} — SAC`, holder: {user: 'r12'}},
  {key: 'monPatricia', cat: 'Monitores', name: 'Monitor Dell P2425H 24"', num: 'CAP-MN-0310', maker: 'Dell', model: 'P2425H', serial: 'CNP2425H0310', loc: OFFICES.matriz, holder: {user: 'r2'}},
  {key: 'monKarina', cat: 'Monitores', name: 'Monitor LG 27" 4K', num: 'CAP-MN-0314', maker: 'LG', model: '27UP650', serial: 'LG27UP0314', loc: OFFICES.matriz, holder: {user: 'r18'}},
  {key: 'monExpedicao', cat: 'Monitores', name: 'Monitor AOC 22" (painel de expedição)', num: 'CAP-MN-0320', maker: 'AOC', model: '22B2HM', serial: 'AOC22B0320', loc: `${OFFICES.cajamar} — Expedição`, holder: {group: 'infra'}},
  {key: 'celEduardo', cat: 'Celulares', name: 'Celular Samsung Galaxy A55', num: 'CAP-CL-0402', maker: 'Samsung', model: 'Galaxy A55', serial: 'RZSGA550402', loc: OFFICES.cajamar, holder: {user: 'r13'}, cond: 'Com capa e película. Linha corporativa ativa.'},
  {key: 'celLeonardo', cat: 'Celulares', name: 'Celular Samsung Galaxy A55', num: 'CAP-CL-0406', maker: 'Samsung', model: 'Galaxy A55', serial: 'RZSGA550406', loc: OFFICES.contagem, holder: {user: 'r19'}},
  {key: 'celEmerson', cat: 'Celulares', name: 'Celular Motorola Moto G85', num: 'CAP-CL-0411', maker: 'Motorola', model: 'Moto G85', serial: 'MTG850411', loc: OFFICES.cajamar, holder: {user: 'r33'}},
  {key: 'celMariana', cat: 'Celulares', name: 'Celular Apple iPhone 15', num: 'CAP-CL-0415', maker: 'Apple', model: 'iPhone 15', serial: 'F2LIP150415', loc: OFFICES.recife, holder: {user: 'r20'}},
  {key: 'col07', cat: 'Coletores de dados', name: 'Coletor Zebra MC3300 — Recebimento 07', num: 'CAP-CO-0507', maker: 'Zebra', model: 'MC3300', serial: 'ZBMC330507', loc: `${OFFICES.cajamar} — Recebimento`, holder: {user: 'r31'}},
  {key: 'col12', cat: 'Coletores de dados', name: 'Coletor Zebra MC3300 — Expedição 12', num: 'CAP-CO-0512', maker: 'Zebra', model: 'MC3300', serial: 'ZBMC330512', loc: `${OFFICES.cajamar} — Expedição`, holder: {user: 'r7'}},
  {key: 'col15', cat: 'Coletores de dados', name: 'Coletor Honeywell CT45 — Inventário 15', num: 'CAP-CO-0515', maker: 'Honeywell', model: 'CT45', serial: 'HWCT450515', loc: `${OFFICES.cajamar} — Inventário`, holder: {user: 'r27'}},
  {key: 'col21', cat: 'Coletores de dados', name: 'Coletor Zebra MC3300 — pool do turno noturno', num: 'CAP-CO-0521', maker: 'Zebra', model: 'MC3300', serial: 'ZBMC330521', loc: OFFICES.contagem, holder: {group: 'infra'}, cond: 'Pool do turno noturno — retirada na sala de TI do CD.'},
  {key: 'col22', cat: 'Coletores de dados', name: 'Coletor Zebra MC3300 — pool do turno noturno', num: 'CAP-CO-0522', maker: 'Zebra', model: 'MC3300', serial: 'ZBMC330522', loc: OFFICES.contagem, holder: {group: 'infra'}},
  {key: 'etqDoca3', cat: 'Impressoras de etiquetas', name: 'Etiquetadora Zebra ZT411 — Doca 3', num: 'CAP-ET-0603', maker: 'Zebra', model: 'ZT411', serial: 'ZBZT4110603', loc: `${OFFICES.cajamar} — Doca 3`, holder: {group: 'infra'}},
  {key: 'etqDoca7', cat: 'Impressoras de etiquetas', name: 'Etiquetadora Zebra ZT411 — Doca 7', num: 'CAP-ET-0607', maker: 'Zebra', model: 'ZT411', serial: 'ZBZT4110607', loc: `${OFFICES.contagem} — Doca 7`, holder: {group: 'infra'}},
  {key: 'impFaturamento', cat: 'Impressoras', name: 'Impressora Brother HL-L6402DW', num: 'CAP-IM-0702', maker: 'Brother', model: 'HL-L6402DW', serial: 'BRHL64020702', loc: `${OFFICES.matriz} — Faturamento`, holder: {group: 'atendimento'}},
  {key: 'swCajamar', cat: 'Rede e Wi-Fi', name: 'Switch Aruba 6100 48 portas — rack do CD', num: 'CAP-RD-0801', maker: 'Aruba', model: '6100 48G', serial: 'ARB61000801', loc: `${OFFICES.cajamar} — Sala de TI`, holder: {group: 'infra'}},
  {key: 'apRuaC', cat: 'Rede e Wi-Fi', name: 'Access point Ubiquiti U6 — Rua C', num: 'CAP-RD-0812', maker: 'Ubiquiti', model: 'U6 Pro', serial: 'UBU6P0812', loc: `${OFFICES.cajamar} — Rua C`, holder: {group: 'infra'}},
  {key: 'nbAntigo', cat: 'Notebooks', name: 'Notebook Dell Latitude 5420 (2021)', num: 'CAP-NB-0057', maker: 'Dell', model: 'Latitude 5420', serial: 'DL5420X0057', loc: OFFICES.matriz, holder: {user: 'r9'}, cond: 'Equipamento com 4 anos de uso; bateria fraca.'},
];
const assetIds = new Map<string, string>();
let custodyUsers = 0;
let custodyGroups = 0;
for (const a of ASSETS) {
  const r = await api<{asset: {id: string}}>('ana', 'POST', '/assets', {
    categoryId: assetCat.get(a.cat), name: a.name, companyAssetNumber: a.num, manufacturer: a.maker, model: a.model,
    serialNumber: a.serial, location: a.loc,
  });
  assetIds.set(a.key, r.asset.id);
  if (a.holder && 'user' in a.holder) {
    await api('ana', 'POST', `/assets/${r.asset.id}/assignments`, {userId: person(a.holder.user).id, assignCondition: a.cond ?? 'Sem avarias.'});
    custodyUsers++;
  } else if (a.holder && 'group' in a.holder) {
    await api('ana', 'POST', `/assets/${r.asset.id}/assignments`, {groupId: GROUPS[a.holder.group].id, assignCondition: a.cond ?? 'Sem avarias.'});
    custodyGroups++;
  }
}
const vendors = {
  reparatec: await api<{id: string}>('ana', 'POST', '/admin/vendors', {
    name: VENDOR_NAMES[0], contactName: 'Otávio Rezende', email: 'otavio.rezende@demo.example',
    notes: 'Contrato de manutenção de notebooks e desktops. Prazo de bancada: 5 dias úteis.',
  }),
  etiqueta: await api<{id: string}>('ana', 'POST', '/admin/vendors', {
    name: VENDOR_NAMES[1], contactName: 'Simone Carvalho', email: 'simone.carvalho@demo.example',
    notes: 'Etiquetadoras e coletores — atendimento nos CDs em até 24 h.',
  }),
  mobiserv: await api<{id: string}>('ana', 'POST', '/admin/vendors', {
    name: VENDOR_NAMES[2], contactName: 'Wagner Lopes', email: 'wagner.lopes@demo.example',
  }),
};
console.log(`💻 ${ASSETS.length} assets (${custodyUsers} with a person, ${custodyGroups} with a group), 3 vendors`);

// ── 6. tickets ──────────────────────────────────────────────────────────────
interface Tpl {
  item: ItemKey;
  subject: string;
  desc: string;
  reply?: string;
  ask?: string;
  answer?: string;
  third?: string;
  approval?: string;
  fix: string;
  prio?: 'low' | 'medium' | 'high' | 'urgent';
  asset?: string;
}
const TPL: Tpl[] = [
  {item: 'senha', subject: 'Usuário bloqueado no ERP após troca de senha', desc: 'Troquei a senha de rede ontem e hoje o ERP diz que o usuário está bloqueado. Preciso emitir notas ainda pela manhã.', fix: 'Conta desbloqueada e sincronização de senha refeita. Faça login de novo com a senha nova.'},
  {item: 'senha', subject: 'Conta bloqueada no Windows', desc: 'Errei a senha algumas vezes e o computador mostra "conta bloqueada". Estou na {office}.', fix: 'Conta desbloqueada. Da próxima vez dá para usar o autoatendimento de senha da Base de Conhecimento.'},
  {item: 'senha', subject: 'Não recebo o código do segundo fator', desc: 'Troquei de celular e o aplicativo autenticador não tem mais a minha conta. Não consigo entrar no e-mail.', ask: 'Você ainda tem o celular antigo em mãos? Se tiver, consigo migrar sem gerar códigos novos.', answer: 'Tenho sim, está comigo.', fix: 'Autenticador registrado no aparelho novo. Testamos e-mail e VPN.'},
  {item: 'senha', subject: 'Senha expirada no coletor do turno da noite', desc: 'Os coletores do turno da noite estão pedindo troca de senha do usuário de leitura do WMS e ninguém do turno tem a senha.', fix: 'Senha do usuário de serviço renovada e política ajustada para não expirar em contas de dispositivo.'},
  {item: 'acesso', subject: 'Acesso à pasta Financeiro/Fechamento', desc: 'Preciso de acesso de leitura à pasta Financeiro\\Fechamento para apoiar o fechamento do mês.', approval: 'Pedido de acesso de leitura à pasta Financeiro\\Fechamento durante o fechamento mensal.', fix: 'Permissão de leitura concedida. Pode levar até 15 minutos para o mapeamento atualizar.'},
  {item: 'acesso', subject: 'Criar acessos para novo colaborador da Expedição', desc: 'Um conferente novo começa na segunda-feira na Expedição. Precisa de e-mail, usuário de rede e acesso ao WMS com perfil de conferente.', ask: 'Pode me passar a matrícula e o centro de custo para criarmos o usuário no ERP?', answer: 'Matrícula 40218, centro de custo 3120 — Expedição.', approval: 'Criação de usuário com perfil de conferente no WMS para colaborador novo.', fix: 'Usuário, e-mail e perfil de conferente criados. Senha inicial entregue ao líder de expedição.'},
  {item: 'acesso', subject: 'Perfil de aprovador de pedidos no ERP', desc: 'Assumi a coordenação de compras e preciso do perfil de aprovador de pedidos até R$ 50 mil.', approval: 'Mudança de alçada de aprovação de pedidos no ERP (até R$ 50 mil) — requer o de acordo da diretoria.', fix: 'Perfil de aprovador atribuído com alçada de R$ 50 mil.'},
  {item: 'acesso', subject: 'Bloquear acessos de colaborador desligado', desc: 'Colaborador desligado hoje. Favor bloquear e-mail, VPN e WMS ainda hoje.', prio: 'high', fix: 'Acessos bloqueados e caixa de e-mail redirecionada para o gestor por 30 dias.'},
  {item: 'notebook', subject: 'Notebook não liga', desc: 'Meu notebook não liga desde ontem, mesmo na tomada. O LED de carga pisca laranja.', third: 'Equipamento enviado para a assistência técnica (ordem de manutenção aberta). Prazo estimado: 5 dias úteis. Notebook de empréstimo entregue.', fix: 'Placa-mãe substituída pela assistência. Equipamento devolvido e testado.'},
  {item: 'notebook', subject: 'Computador muito lento ao abrir o ERP', desc: 'Desde a atualização de ontem o computador leva mais de 5 minutos para abrir o ERP e trava ao gerar relatórios.', ask: 'Consegue me passar o número de patrimônio (etiqueta CAP-…) da máquina?', answer: 'É o CAP-DT-0204.', fix: 'Disco estava com 98% de uso; limpeza feita e SSD trocado por um de 512 GB.'},
  {item: 'notebook', subject: 'Tela do notebook piscando', desc: 'A tela pisca e fica com listras quando mexo na tampa.', third: 'Aguardando a peça (cabo flat da tela) do fornecedor.', fix: 'Cabo flat substituído. Tela sem falhas.'},
  {item: 'notebook', subject: 'Teclado com teclas falhando', desc: 'As teclas A, S e D falham às vezes no notebook.', fix: 'Teclado substituído com peça do estoque.'},
  {item: 'notebook', subject: 'Notebook com bateria estufada', desc: 'O touchpad está levantando e a tampa não fecha direito.', prio: 'high', fix: 'Equipamento recolhido por segurança e bateria trocada. Notebook reserva entregue enquanto isso.'},
  {item: 'periferico', subject: 'Headset para atendimento telefônico', desc: 'Comecei no SAC e preciso de um headset USB para as ligações.', fix: 'Headset entregue e testado no softphone.'},
  {item: 'periferico', subject: 'Segundo monitor para conciliação bancária', desc: 'Trabalho com duas planilhas grandes ao mesmo tempo; um segundo monitor ajudaria bastante.', approval: 'Compra de monitor de 24" — R$ 980,00 — centro de custo Financeiro.', fix: 'Monitor instalado e configurado em modo estendido.'},
  {item: 'periferico', subject: 'Mouse sem fio parou de funcionar', desc: 'O mouse sem fio não responde mais, já troquei a pilha.', fix: 'Receptor USB substituído.'},
  {item: 'periferico', subject: 'Dock station não reconhece os monitores', desc: 'Quando conecto o notebook na dock, os dois monitores ficam sem sinal.', ask: 'Qual o modelo da dock (está na etiqueta embaixo)?', answer: 'WD19S.', fix: 'Firmware da dock e driver de vídeo atualizados. Os dois monitores voltaram.'},
  {item: 'software', subject: 'Instalação do Power BI Desktop', desc: 'Preciso do Power BI Desktop para montar os indicadores de expedição.', approval: 'Software gratuito, mas fora da imagem padrão — precisa do de acordo do gestor.', fix: 'Power BI Desktop instalado pelo portal de software.'},
  {item: 'software', subject: 'Licença de software CAD para o novo layout do CD', desc: 'O projeto do novo layout do CD precisa de uma licença de CAD por 12 meses.', approval: 'Licença anual de software CAD — R$ 11.400,00.', third: 'Pedido de compra enviado ao revendedor; aguardando a emissão da licença.', fix: 'Licença ativada e software instalado.'},
  {item: 'software', subject: 'Atualizar o leitor de PDF', desc: 'O leitor de PDF pede atualização toda vez que abro um documento.', fix: 'Leitor de PDF atualizado pela ferramenta de distribuição.'},
  {item: 'impressora', subject: 'Etiquetadora da doca 3 imprimindo em branco', desc: 'A etiquetadora da doca 3 puxa a etiqueta mas sai em branco. Estamos etiquetando à mão.', reply: 'Pode verificar se o ribbon está com o lado da tinta virado para fora?', fix: 'Ribbon estava invertido; ajustado e etiquetadora calibrada. Teste de impressão OK.', asset: 'etqDoca3'},
  {item: 'impressora', subject: 'Etiquetas de volume saindo desalinhadas', desc: 'As etiquetas de volume estão saindo cortadas na parte de baixo.', fix: 'Sensor de etiqueta recalibrado e ajuste de margem no driver.', asset: 'etqDoca7'},
  {item: 'impressora', subject: 'Impressora do faturamento atolando papel', desc: 'A impressora do faturamento atola papel a cada 10 folhas.', third: 'Técnico do contrato de outsourcing agendado para amanhã às 9h.', fix: 'Rolete de tração substituído pelo técnico do contrato.', asset: 'impFaturamento'},
  {item: 'impressora', subject: 'Não consigo imprimir DANFE', desc: 'Ao imprimir a DANFE pelo ERP aparece "spooler indisponível".', prio: 'high', fix: 'Serviço de spooler reiniciado e fila de impressão limpa.'},
  {item: 'coletor', subject: 'Coletor não conecta no Wi-Fi da rua C', desc: 'O coletor do recebimento perde a conexão sempre que entra na rua C do armazém.', third: 'Visita técnica agendada com o fornecedor da rede sem fio para medir o sinal.', fix: 'Access point da rua C reposicionado e coletor reconfigurado para roaming.', asset: 'col07'},
  {item: 'coletor', subject: 'Coletor com tela quebrada', desc: 'O coletor caiu da empilhadeira e a tela trincou. Ainda liga, mas o toque falha.', third: 'Coletor enviado ao fornecedor para troca de tela. Coletor do pool entregue ao turno.', fix: 'Tela substituída pelo fornecedor; coletor devolvido ao turno.', asset: 'col12'},
  {item: 'coletor', subject: 'Bateria do coletor não segura carga', desc: 'O coletor desliga com menos de 2 horas de uso.', fix: 'Bateria substituída por uma do estoque.'},
  {item: 'coletor', subject: 'Leitor do coletor não lê código de barras', desc: 'O coletor não lê as etiquetas GS1-128 dos paletes novos.', fix: 'Janela do leitor limpa e simbologia GS1-128 habilitada no perfil.'},
  {item: 'celular', subject: 'Celular corporativo sem internet móvel', desc: 'O celular corporativo mostra sinal, mas não navega fora do Wi-Fi.', third: 'Chamado aberto com a operadora (protocolo 2026-118734).', fix: 'Operadora reativou o pacote de dados da linha.'},
  {item: 'celular', subject: 'Trocar chip do celular corporativo', desc: 'O chip do celular está dando erro de leitura.', fix: 'Chip novo ativado; mesma linha.'},
  {item: 'celular', subject: 'Configurar e-mail no celular novo', desc: 'Recebi o celular novo e preciso do e-mail e do Teams nele.', fix: 'E-mail e Teams configurados com o aplicativo de gestão de dispositivos.'},
  {item: 'wifi', subject: 'Wi-Fi caindo na sala de reunião do 2º andar', desc: 'A conexão cai toda hora na sala de reunião do 2º andar, principalmente em chamadas de vídeo.', fix: 'Access point reiniciado e canal de rádio alterado.'},
  {item: 'wifi', subject: 'Ponto de rede sem conexão na mesa nova', desc: 'Mudei de mesa e o ponto de rede não funciona.', fix: 'Ponto ativado no switch e cabo de rede trocado.'},
  {item: 'wifi', subject: 'Rede lenta no CD Contagem', desc: 'Todo o CD está lento desde cedo; o WMS demora para responder nos coletores.', prio: 'high', third: 'Link principal com perda de pacotes; chamado aberto com a operadora.', fix: 'Operadora trocou o equipamento na ponta. Latência normalizada.'},
  {item: 'wifi', subject: 'Visitantes sem acesso à rede de convidados', desc: 'Os motoristas terceiros não conseguem entrar na rede de convidados da portaria.', fix: 'Portal de convidados reativado; voucher diário volta a ser impresso na portaria.'},
  {item: 'vpn', subject: 'VPN conecta mas não acessa o ERP', desc: 'Em casa a VPN conecta, mas o ERP não abre.', ask: 'Consegue me mandar um print da tela de status da VPN?', answer: 'Segue o print em anexo, aparece "conectado" com IP 10.20.x.x.', fix: 'A rota do ERP faltava no perfil da VPN; perfil atualizado.'},
  {item: 'vpn', subject: 'Erro de certificado ao conectar na VPN', desc: 'A VPN mostra "certificado expirado" ao conectar.', fix: 'Certificado do cliente renovado.'},
  {item: 'vpn', subject: 'Liberar VPN para trabalho remoto', desc: 'Vou trabalhar de casa às sextas-feiras e preciso de acesso à VPN.', approval: 'Liberação de VPN para trabalho remoto às sextas-feiras.', fix: 'Usuário incluído no grupo de VPN e cliente instalado.'},
  {item: 'erp', subject: 'Rejeição 539 ao emitir NF-e de transferência', desc: 'Ao transmitir a nota de transferência para o CD Contagem a SEFAZ retorna rejeição 539 (duplicidade de NF-e com diferença na chave de acesso).', prio: 'high', fix: 'Numeração da série corrigida e nota retransmitida com sucesso.'},
  {item: 'erp', subject: 'Relatório de contas a pagar com valores duplicados', desc: 'O relatório de contas a pagar do mês mostra alguns títulos duas vezes.', ask: 'Qual período e quais filtros você usou no relatório?', answer: 'Período do dia 1 ao 30, filtro por filial Matriz.', fix: 'Filtro de filial corrigido no relatório; títulos não estavam duplicados no banco.'},
  {item: 'erp', subject: 'Lentidão no fechamento do faturamento', desc: 'O fechamento diário do faturamento está levando mais de uma hora.', third: 'Caso aberto com o suporte do fornecedor do ERP.', fix: 'Índice recriado pelo fornecedor; o fechamento voltou a levar 10 minutos.'},
  {item: 'erp', subject: 'Cadastro de cliente não salva a inscrição estadual', desc: 'Ao salvar um cliente novo de Pernambuco, a inscrição estadual some.', fix: 'Máscara de IE de PE corrigida na tabela de estados.'},
  {item: 'wms', subject: 'WMS parado no CD Cajamar — expedição sem coletor', desc: 'Desde as 14h10 o WMS não abre em nenhum coletor da expedição. Operação parada, 12 carretas aguardando.', fix: 'Serviço de aplicação do WMS reiniciado; causa raiz: disco de logs cheio. Alerta de disco criado no monitoramento.'},
  {item: 'wms', subject: 'Onda de separação não libera no WMS', desc: 'A onda das 10h ficou presa em "em liberação" e os separadores estão sem tarefa.', fix: 'Onda destravada e job de liberação reiniciado.'},
  {item: 'wms', subject: 'Divergência de saldo entre WMS e ERP', desc: 'O saldo do SKU 784512 está diferente entre WMS e ERP desde ontem.', ask: 'Pode me passar o endereço físico do item e o último movimento que você viu?', answer: 'Endereço C-12-03, último movimento foi a transferência de ontem às 17h.', third: 'Fornecedor do WMS analisando a fila de integração.', fix: 'Fila de integração reprocessada; saldos conciliados.'},
  {item: 'wms', subject: 'Etiqueta de volume com código de rastreio errado', desc: 'As etiquetas de volume do cliente estão saindo com o código de rastreio de outro pedido.', prio: 'high', fix: 'Sequência de rastreio do cliente corrigida no WMS e etiquetas reimpressas.'},
  {item: 'tms', subject: 'Roteirização ignora a janela de recebimento do cliente', desc: 'O TMS está programando entregas fora da janela de recebimento do cliente.', third: 'Fornecedor do TMS confirmou o defeito; correção prevista para a próxima versão.', fix: 'Versão corrigida instalada; janelas de recebimento respeitadas.'},
  {item: 'tms', subject: 'Erro ao gerar CT-e no TMS', desc: 'O TMS não gera o CT-e e mostra "certificado não encontrado".', prio: 'high', fix: 'Certificado digital da filial atualizado no TMS.'},
  {item: 'tms', subject: 'Motoristas sem acesso ao app de entregas', desc: 'Três motoristas não conseguem entrar no app de entregas desde a troca de senha.', fix: 'Usuários reativados no TMS e app reinstalado nos celulares.'},
  {item: 'email', subject: 'Caixa de e-mail cheia', desc: 'Recebo aviso de caixa cheia e não consigo enviar e-mails.', fix: 'Arquivamento automático configurado; caixa com 40% livre.'},
  {item: 'email', subject: 'Não consigo entrar nas reuniões do Teams', desc: 'O Teams fica carregando e não entra nas reuniões.', fix: 'Cache do Teams limpo e aplicativo atualizado.'},
  {item: 'email', subject: 'Criar lista de distribuição para o inventário', desc: 'Preciso de uma lista de e-mail com todo o time de inventário dos dois CDs.', fix: 'Lista inventario-cds criada com 14 membros.'},
  {item: 'email', subject: 'E-mail de cliente indo para o lixo eletrônico', desc: 'Os e-mails de um cliente importante estão caindo no lixo eletrônico.', fix: 'Domínio do cliente incluído na lista de remetentes confiáveis.'},
];
const GENERIC_ASK = 'Pode me mandar um print da mensagem de erro?';
const GENERIC_ANSWER = 'Mandei o print em anexo.';
const THANKS = ['Obrigado, resolvido!', 'Funcionou, obrigada!', 'Perfeito, obrigado pela agilidade.', 'Tudo certo agora.'];

type Status = 'open' | 'pending' | 'in_progress' | 'awaiting_requester' | 'awaiting_third_party' | 'awaiting_approval' | 'resolved' | 'closed';
const PLAN_COUNTS: Array<[Status, number]> = [
  ['closed', 58], ['resolved', 24], ['in_progress', 22], ['open', 14], ['pending', 6],
  ['awaiting_requester', 10], ['awaiting_third_party', 9], ['awaiting_approval', 6],
];
const officeTag: Record<string, string> = {
  [OFFICES.matriz]: 'matriz', [OFFICES.cajamar]: 'cd-cajamar', [OFFICES.contagem]: 'cd-contagem', [OFFICES.recife]: 'filial-recife',
};
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();

/** A business-hours instant `daysAgo` days back (São Paulo, UTC−3, no DST). */
function businessInstant(daysAgo: number): number {
  const d = new Date(NOW - daysAgo * DAY);
  // São Paulo local date
  const local = new Date(d.getTime() - 3 * HOUR);
  const HOLIDAY_DATES = new Set(HOLIDAYS.filter(h => !h.cds).map(h => h.date.slice(5)));
  const isOff = () => {
    const dow = local.getUTCDay();
    return dow === 0 || dow === 6 || HOLIDAY_DATES.has(local.toISOString().slice(5, 10));
  };
  while (isOff()) local.setUTCDate(local.getUTCDate() - 1);
  local.setUTCHours(between(8, 16), between(0, 59), between(0, 59), 0);
  return local.getTime() + 3 * HOUR;
}

interface Planned {
  tpl: Tpl;
  status: Status;
  requester: Person;
  created: number;
  viaWaiting: boolean;
}
const templatesFor = (s: Status): Tpl[] =>
  s === 'awaiting_approval' ? TPL.filter(t => t.approval)
    : s === 'awaiting_third_party' ? TPL.filter(t => t.third)
      : TPL;
const plan: Planned[] = [];
const cursor = new Map<Status, number>();
for (const [status, n] of PLAN_COUNTS) {
  const pool = templatesFor(status);
  for (let i = 0; i < n; i++) {
    const c = (cursor.get(status) ?? between(0, pool.length - 1)) + 1;
    cursor.set(status, c);
    const tpl = pool[c % pool.length] as Tpl;
    const ageDays =
      status === 'closed' ? between(6, 58)
        : status === 'resolved' ? between(1, 5)
          : status === 'open' ? (i < 4 ? between(1, 3) : 0)
            : status === 'pending' ? between(0, 2)
              : status === 'in_progress' ? between(0, 3)
                : between(1, 9);
    let created = businessInstant(ageDays);
    // Today's open tickets must not sit in the future.
    if (created > NOW - 20 * MIN) created = NOW - between(5, 50) * MIN;
    plan.push({
      tpl, status, requester: pick(REQUESTERS), created,
      viaWaiting: (status === 'closed' || status === 'resolved') && rnd() < 0.3,
    });
  }
}
// The headline incident twice: once closed long ago, once happening today.
const wmsTpl = TPL.find(t => t.subject.startsWith('WMS parado')) as Tpl;
const ip = plan.find(p => p.status === 'in_progress');
if (ip) {
  ip.tpl = wmsTpl;
  ip.created = NOW - 95 * MIN;
  ip.requester = person('r7');
}
plan.sort((a, b) => a.created - b.created);

const agentRR = new Map<GroupKey, number>();
function agentFor(item: ItemKey): string {
  const g = (itemSpec.get(item) as ItemSpec).group;
  const members = GROUPS[g].members;
  const n = (agentRR.get(g) ?? 0) + 1;
  agentRR.set(g, n);
  return members[n % members.length] as string;
}

interface Checkpoint {r: number; v: number}
interface Worked {ticketId: string; cps: Checkpoint[]; approvalAt?: number; agent: string; plan: Planned}
const worked: Worked[] = [];
const fill = (s: string, p: Person) => s.replaceAll('{office}', p.office ?? 'Matriz');

for (const [n, pl] of plan.entries()) {
  const {tpl, requester: rq} = pl;
  const rk = rq.key;
  const ag = agentFor(tpl.item);
  const firstName = rq.first.split(' ')[0];
  // Offsets (minutes after creation) for each step; scaled down when the
  // planned lifecycle would run past now.
  const tl = {
    assign: between(4, 35),
    reply: 0,
    progress: 0,
    wait: 0,
    answer: 0,
    resume: 0,
    resolve: 0,
    close: 0,
  };
  tl.reply = tl.assign + between(2, 25);
  tl.progress = tl.reply + 1;
  tl.wait = tl.progress + between(40, 300);
  tl.answer = tl.wait + between(120, 1500);
  tl.resume = tl.answer + between(5, 40);
  const end0 = pl.viaWaiting ? tl.resume : tl.progress;
  // Most tickets are solved within the day; some drag on (and breach).
  tl.resolve = end0 + (rnd() < 0.85 ? between(30, 420) : between(600, 3000));
  tl.close = tl.resolve + between(600, 4000);
  const lastPlanned =
    pl.status === 'closed' ? tl.close : pl.status === 'resolved' ? tl.resolve
      : pl.status === 'open' || pl.status === 'pending' ? tl.reply
        : pl.status === 'in_progress' ? tl.progress : tl.wait;
  // Steps happen in BUSINESS minutes on the Matriz calendar (the product's
  // own calculator), so nobody answers at 2 a.m. or on a Sunday; squeezed
  // when the lifecycle would run past now, and plain wall-clock minutes as a
  // last resort (a ticket opened minutes ago, outside business hours).
  const limit = NOW - 10 * MIN;
  const biz = (minutes: number, k: number) =>
    (calculateDeadline(new Date(pl.created), Math.max(1, Math.round(minutes * k)), workSched, workHolidays) as Date).getTime();
  let k = 1;
  while (k > 0.02 && biz(lastPlanned, k) > limit) k *= 0.85;
  const useBiz = biz(lastPlanned, k) <= limit;
  const wallK = Math.min(1, Math.max(limit - pl.created, 5 * MIN) / (lastPlanned * MIN));
  const at = (minutes: number) => (useBiz ? biz(minutes, k) : pl.created + minutes * wallK * MIN);

  const cps: Checkpoint[] = [];
  const mark = (v: number) => cps.push({r: Date.now(), v});
  const w: Worked = {ticketId: '', cps, agent: ag, plan: pl};

  // Created by the requester, through the catalog item (sets group/priority).
  cps.push({r: Date.now() - 1, v: pl.created});
  const created = await api<{ticket: {id: string; status: string}}>(rk, 'POST', '/tickets', {
    subject: tpl.subject, description: fill(tpl.desc, rq), catalogItemId: itemIds.get(tpl.item),
    ...(tpl.prio ? {priority: tpl.prio} : {}),
    ...(tpl.asset ? {assetId: assetIds.get(tpl.asset)} : {}),
  });
  const tid = created.ticket.id;
  w.ticketId = tid;
  mark(pl.created);
  worked.push(w);

  const put = async (who: string, body: Record<string, unknown>, v: number) => {
    const r = await api<any>(who, 'PUT', `/tickets/${tid}`, body);
    mark(v);
    return r;
  };
  const comment = async (who: string, content: string, v: number, isInternal = false) => {
    await api(who, 'POST', `/tickets/${tid}/comments`, {content, isInternal});
    mark(v);
  };
  const statusNow = async () => (await api<{ticket: {status: string}}>('ana', 'GET', `/tickets/${tid}`)).ticket.status;

  if (pl.status === 'open') {
    if (n % 3 === 0) await put(ag, {assigneeId: person(ag).id}, at(tl.assign));
    continue;
  }
  await put(ag, {assigneeId: person(ag).id}, at(tl.assign));
  const ot = officeTag[rq.office ?? ''];
  if (ot && rnd() < 0.45) {
    await api(ag, 'POST', `/tickets/${tid}/tags`, {tagId: tag(ot)});
    mark(at(tl.assign));
  }
  await comment(ag, tpl.reply ?? `Olá, ${firstName}! Recebi seu chamado e já estou verificando.`, at(tl.reply));
  if (pl.status === 'pending') {
    await put(ag, {status: 'pending'}, at(tl.reply + 1));
    continue;
  }
  await put(ag, {status: 'in_progress'}, at(tl.progress));
  if (pl.status === 'in_progress') {
    if (rnd() < 0.4) await comment(ag, 'Analisando com o time; retorno ainda hoje.', at(tl.progress + 1), true);
    continue;
  }
  if (pl.status === 'awaiting_requester' || pl.viaWaiting) {
    await comment(ag, tpl.ask ?? GENERIC_ASK, at(tl.wait));
    if ((await statusNow()) !== 'awaiting_requester') await put(ag, {status: 'awaiting_requester'}, at(tl.wait));
    if (pl.status === 'awaiting_requester') continue;
    await comment(rk, tpl.answer ?? GENERIC_ANSWER, at(tl.answer));
    if ((await statusNow()) === 'awaiting_requester') await put(ag, {status: 'in_progress'}, at(tl.resume));
  }
  if (pl.status === 'awaiting_third_party') {
    await comment(ag, tpl.third as string, at(tl.wait));
    await put(ag, {status: 'awaiting_third_party'}, at(tl.wait));
    continue;
  }
  if (pl.status === 'awaiting_approval') {
    await comment(ag, `Solicitei a aprovação de ${APPROVER.first} ${APPROVER.last} (${APPROVER.title}).`, at(tl.wait - 1), true);
    const r = await put(ag, {
      status: 'awaiting_approval', approverEmail: APPROVER.email, approverMessage: tpl.approval,
    }, at(tl.wait));
    if (r.approvalEmail && r.approvalEmail !== 'disabled') {
      throw new Error(`approval e-mail was "${r.approvalEmail}" — outbound must be off`);
    }
    w.approvalAt = at(tl.wait);
    continue;
  }
  // resolved / closed
  if (rnd() < 0.5) {
    await api(ag, 'POST', `/tickets/${tid}/time-entries`, {
      durationMinutes: pick([15, 20, 30, 45, 60, 90]), isBillable: false, visibility: 'INTERNAL',
      note: 'Diagnóstico e solução.',
    });
    mark(at(tl.resolve - 1));
  }
  await comment(ag, tpl.fix, at(tl.resolve));
  // The requester confirms BEFORE the agent resolves: a reply on a resolved
  // ticket reopens it (autoReopenOnReply).
  if (pl.status === 'closed' && rnd() < 0.35) await comment(rk, pick(THANKS), at(tl.resolve + 20));
  await put(ag, {status: 'resolved'}, at(tl.resolve + 25));
  if (pl.status === 'closed') await put(ag, {status: 'closed'}, at(tl.close));
  if ((n + 1) % 25 === 0) console.log(`   … ${n + 1}/${plan.length} tickets`);
}
console.log(`🎫 ${worked.length} tickets worked through the API`);

// A priority bump made by an agent, one ticket: the "Urgente → nota" rule RUNS.
const bumpRun = worked.find(w => w.plan.status === 'in_progress' && w.plan.tpl.item === 'impressora')
  ?? worked.find(w => w.plan.status === 'in_progress' && w.plan.tpl !== wmsTpl);
if (bumpRun) {
  // Only an admin may change priority (PRIORITY_ADMIN_ONLY).
  await api('ana', 'PUT', `/tickets/${bumpRun.ticketId}`, {priority: 'urgent'});
  bumpRun.cps.push({r: Date.now(), v: (bumpRun.cps.at(-1) as Checkpoint).v + 5 * MIN});
}
// The same change made as a BULK edit without "executar automações": the rule
// matches and is logged as SUPPRESSED — the visible "did not fire".
const bulkTargets = worked.filter(w => w.plan.status === 'awaiting_third_party').slice(0, 2);
if (bulkTargets.length > 0) {
  await api('ana', 'POST', '/tickets/bulk', {
    ticketIds: bulkTargets.map(w => w.ticketId), action: 'priority', value: 'urgent', runAutomations: false,
  });
  for (const w of bulkTargets) w.cps.push({r: Date.now(), v: (w.cps.at(-1) as Checkpoint).v + 20 * MIN});
}

// ── 7. repair orders (one per state worth showing) ──────────────────────────
const isoIn = (days: number) => new Date(NOW + days * DAY).toISOString();
const nbTicket = worked.find(w => w.plan.tpl.subject === 'Notebook não liga' && w.plan.status === 'awaiting_third_party');
const r1 = await api<{id: string; repairNumber: number}>('ana', 'POST', `/assets/${assetIds.get('nbPatricia')}/repairs`, {
  vendorId: vendors.reparatec.id,
  reportedProblem: 'Não liga. LED de carga pisca laranja com a fonte original conectada. Testado com outra fonte, mesmo comportamento.',
  expectedReturnAt: isoIn(-2),
  ...(nbTicket ? {ticketId: nbTicket.ticketId} : {}),
});
await api('ana', 'POST', `/repairs/${r1.id}/send`, {expectedReturnAt: isoIn(-2)});
await api('ana', 'POST', `/repairs/${r1.id}/loaner`, {assetId: assetIds.get('nbSpare')});
const etqTicket = worked.find(w => w.plan.tpl.asset === 'etqDoca7' && w.plan.status !== 'closed');
const r2 = await api<{id: string; repairNumber: number}>('ana', 'POST', `/assets/${assetIds.get('etqDoca7')}/repairs`, {
  vendorId: vendors.etiqueta.id,
  reportedProblem: 'Cabeça de impressão com falha: linha branca vertical em todas as etiquetas, mesmo após limpeza.',
  expectedReturnAt: isoIn(6),
  ...(etqTicket ? {ticketId: etqTicket.ticketId} : {}),
});
const r3 = await api<{id: string; repairNumber: number}>('ana', 'POST', `/assets/${assetIds.get('col15')}/repairs`, {
  vendorId: vendors.mobiserv.id,
  reportedProblem: 'Tela trincada após queda; toque não responde no canto superior.',
});
await api('ana', 'POST', `/repairs/${r3.id}/send`, {});
await api('ana', 'POST', `/repairs/${r3.id}/return`, {
  outcome: 'repaired',
  diagnosis: 'Conjunto de tela substituído por peça original. Leitor, Wi-Fi e bateria testados. Garantia da peça: 90 dias.',
});
await api('ana', 'POST', `/repairs/${r3.id}/close`, {cost: '640.00', invoiceNumber: 'NF-e 20931', isUnderWarranty: false});
// #1's vendor reported back: a diagnosis and a quote (each edit is a timeline entry).
await api('ana', 'PATCH', `/repairs/${r1.id}`, {
  // ≤ 100 characters: the timeline shows a diagnosis edit unclipped up to that.
  diagnosis: 'Laudo da ReparaTec: curto no circuito de carga da placa-mãe. Troca da placa aprovada.',
});
await api('ana', 'PATCH', `/repairs/${r1.id}`, {cost: '890.00'});
console.log(`🔧 repair orders #${r1.repairNumber} (no fornecedor, atrasada, com reserva), #${r2.repairNumber} (solicitada), #${r3.repairNumber} (encerrada, R$ 640,00)`);

// ── 8. owner SQL: back-dating ───────────────────────────────────────────────
// Let post-commit work (SLA accounting, automation) settle first.
await Bun.sleep(3000);
await sql`CREATE TEMP TABLE site_cps (ticket_id uuid, r timestamptz, v timestamptz)`;
for (const w of worked) {
  const rows = w.cps.map(c => ({ticket_id: w.ticketId, r: new Date(c.r), v: new Date(c.v)}));
  await sql`INSERT INTO site_cps ${sql(rows, 'ticket_id', 'r', 'v')}`;
}
// v(t) = V_i − (R_i − t) for the first checkpoint i at or after t; after the
// last one, V_last + (t − R_last).
await sql.unsafe(`
  CREATE FUNCTION pg_temp.vmap(tid uuid, t timestamptz) RETURNS timestamptz LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN t IS NULL THEN NULL ELSE COALESCE(
      (SELECT c.v - (c.r - t) FROM site_cps c WHERE c.ticket_id = tid AND c.r >= t ORDER BY c.r LIMIT 1),
      (SELECT c.v + (t - c.r) FROM site_cps c WHERE c.ticket_id = tid ORDER BY c.r DESC LIMIT 1)
    ) END
  $$`);
const ids = worked.map(w => w.ticketId);
await sql.begin(async txn => {
  const tx = txn as unknown as postgres.Sql;
  await tx`UPDATE tickets SET created_at = pg_temp.vmap(id, created_at), updated_at = pg_temp.vmap(id, updated_at),
             first_responded_at = pg_temp.vmap(id, first_responded_at), closed_at = pg_temp.vmap(id, closed_at)
           WHERE tenant_id = ${TENANT} AND id = ANY(${ids}::uuid[])`;
  await tx`UPDATE ticket_history SET created_at = pg_temp.vmap(ticket_id, created_at) WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE comments SET created_at = pg_temp.vmap(ticket_id, created_at), updated_at = pg_temp.vmap(ticket_id, updated_at)
           WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE ticket_time_entries SET created_at = pg_temp.vmap(ticket_id, created_at), updated_at = pg_temp.vmap(ticket_id, updated_at),
             work_date = (pg_temp.vmap(ticket_id, created_at) AT TIME ZONE 'America/Sao_Paulo')::date
           WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE ticket_tags SET created_at = pg_temp.vmap(ticket_id, created_at) WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE automation_execution_logs SET created_at = pg_temp.vmap(ticket_id, created_at) WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE csat_surveys SET created_at = pg_temp.vmap(ticket_id, created_at), expires_at = expires_at - (created_at - pg_temp.vmap(ticket_id, created_at))
           WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE ticket_reads SET last_read_at = pg_temp.vmap(ticket_id, last_read_at) WHERE ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE ticket_sla_pauses p SET paused_at = pg_temp.vmap(s.ticket_id, p.paused_at), resumed_at = pg_temp.vmap(s.ticket_id, p.resumed_at),
             created_at = pg_temp.vmap(s.ticket_id, p.created_at)
           FROM ticket_slas s WHERE s.id = p.ticket_sla_id AND s.ticket_id = ANY(${ids}::uuid[])`;
  await tx`UPDATE ticket_slas SET created_at = pg_temp.vmap(ticket_id, created_at), updated_at = pg_temp.vmap(ticket_id, updated_at),
             first_response_at = pg_temp.vmap(ticket_id, first_response_at), resolved_at = pg_temp.vmap(ticket_id, resolved_at),
             last_paused_at = pg_temp.vmap(ticket_id, last_paused_at)
           WHERE ticket_id = ANY(${ids}::uuid[])`;
});

// SLA deadlines on the back-dated start, with the product's own calculator.
{
  const scheds = await api<any>('ana', 'GET', '/admin/sla/schedules');
  const schedList: any[] = scheds.schedules ?? scheds.data ?? scheds;
  const holsRes = await api<any>('ana', 'GET', '/admin/sla/holidays');
  const holList: any[] = holsRes.holidays ?? holsRes.data ?? holsRes;
  const schedById = new Map<string, any>(schedList.map(s => [s.id, s]));
  const holidaysFor = (scheduleId: string) =>
    holList.filter(h => h.scheduleId === null || h.scheduleId === scheduleId).map(h => ({...h, date: new Date(h.date)}));
  const rows = await sql`
    SELECT s.id, s.ticket_id, t.created_at, s.first_response_at, s.resolved_at, s.first_response_state, s.resolution_state,
           s.fr_effective_schedule_id, s.res_effective_schedule_id,
           p.first_response_target_minutes AS fr_min, p.resolution_target_minutes AS res_min,
           COALESCE((SELECT sum(extract(epoch FROM (x.resumed_at - x.paused_at)) / 60) FROM ticket_sla_pauses x
                     WHERE x.ticket_sla_id = s.id AND x.resumed_at IS NOT NULL), 0)::int AS paused_min
    FROM ticket_slas s JOIN tickets t ON t.id = s.ticket_id LEFT JOIN sla_policies p ON p.id = s.policy_id
    WHERE s.ticket_id = ANY(${ids}::uuid[])`;
  const deadline = (start: Date, minutes: number | null, scheduleId: string | null): Date | null => {
    if (!minutes) return null;
    const sch = scheduleId ? schedById.get(scheduleId) : null;
    return calculateDeadline(start, minutes, sch ?? null, sch ? holidaysFor(sch.id) : []);
  };
  const now = new Date();
  for (const r of rows as any[]) {
    const start = new Date(r.created_at);
    const frDue = deadline(start, r.fr_min, r.fr_effective_schedule_id);
    let resDue = deadline(start, r.res_min, r.res_effective_schedule_id);
    if (resDue && r.paused_min > 0) resDue = new Date(resDue.getTime() + r.paused_min * MIN);
    const grade = (at: Date | null, due: Date | null, state: string) =>
      at && due ? (at <= due ? 'fulfilled' : 'breached') : state === 'active' && due && due < now ? 'breached' : state;
    await sql`
      UPDATE ticket_slas SET first_response_due_at = ${frDue}, resolution_due_at = ${resDue},
             total_paused_minutes = ${r.paused_min},
             first_response_state = ${grade(r.first_response_at, frDue, r.first_response_state)}::sla_state,
             resolution_state = ${grade(r.resolved_at, resDue, r.resolution_state)}::sla_state
      WHERE id = ${r.id}`;
  }
  console.log(`📅 back-dated ${worked.length} tickets; SLA deadlines recomputed on ${rows.length}`);
}

// ── 8b. assets, custody and repairs: acknowledgements, then back-dating ─────
// The API stamps everything "now". People acknowledge their own handovers
// (as themselves, through the API) except the recent ones, then every asset,
// custody and repair timestamp is moved onto a plausible past: assets bought
// months ago, handed over a few days later; repair #1 opened when its ticket
// went to the vendor, #3 a month ago. Own generator, so the ticket plan
// above (which draws from `rnd`) is unchanged.
const rndA = mulberry32(20261205);
const betweenA = (lo: number, hi: number) => lo + Math.floor(rndA() * (hi - lo + 1));
/** A business-hours instant `daysAgo` days back (São Paulo, UTC−3), Mon–Fri. */
const pastWorkday = (daysAgo: number): number => {
  const local = new Date(NOW - daysAgo * DAY - 3 * HOUR);
  while (local.getUTCDay() === 0 || local.getUTCDay() === 6) local.setUTCDate(local.getUTCDate() - 1);
  local.setUTCHours(betweenA(8, 16), betweenA(0, 59), betweenA(0, 59), 0);
  return local.getTime() + 3 * HOUR;
};
/** Handovers left unacknowledged on purpose: recent, or the loaner just lent. */
const PENDING_ACK = new Set(['celMariana', 'nbThiago']);
{
  const ackd: string[] = [];
  for (const [i, a] of ASSETS.entries()) {
    const assetId = assetIds.get(a.key) as string;
    const bought = a.key === 'nbAntigo' ? pastWorkday(1180) : pastWorkday(70 + ((i * 37) % 360));
    const handed = a.holder
      ? PENDING_ACK.has(a.key)
        ? pastWorkday(betweenA(1, 3))
        : Math.min(bought + betweenA(1, 6) * DAY + betweenA(0, 5) * HOUR, pastWorkday(10))
      : null;
    await sql`UPDATE assets SET created_at = ${new Date(bought)}, updated_at = ${new Date(handed ?? bought)} WHERE id = ${assetId}`;
    await sql`UPDATE asset_history SET created_at = ${new Date(bought)} WHERE asset_id = ${assetId} AND event_type = 'created'`;
    if (handed === null) continue;
    const asg = await sql`SELECT id FROM asset_assignments WHERE asset_id = ${assetId} AND is_loaner = false AND returned_at IS NULL`;
    if (asg.length !== 1) throw new Error(`asset ${a.key}: expected one open assignment, found ${asg.length}`);
    const assignmentId = (asg[0] as {id: string}).id;
    if (a.holder && 'user' in a.holder && !PENDING_ACK.has(a.key)) {
      await api(a.holder.user, 'POST', `/assets/assignments/${assignmentId}/acknowledge`);
      const ackAt = new Date(handed + betweenA(20, 300) * MIN);
      await sql`UPDATE asset_assignments SET acknowledged_at = ${ackAt} WHERE id = ${assignmentId}`;
      await sql`UPDATE asset_history SET created_at = ${ackAt} WHERE asset_id = ${assetId} AND event_type = 'acknowledged'`;
      ackd.push(a.key);
    }
    await sql`UPDATE asset_assignments SET assigned_at = ${new Date(handed)}, created_at = ${new Date(handed)} WHERE id = ${assignmentId}`;
    await sql`UPDATE asset_history SET created_at = ${new Date(handed)} WHERE asset_id = ${assetId} AND event_type = 'assigned'`;
  }
  // Repairs. #1 went to the vendor when its ticket moved to "awaiting third
  // party"; due back five working days later (= overdue now).
  const statusAt = async (ticketId: string | undefined, status: string): Promise<number | null> => {
    if (!ticketId) return null;
    const r = await sql`SELECT created_at FROM ticket_history WHERE ticket_id = ${ticketId} AND field = 'status'
                        AND new_value = ${status} ORDER BY created_at DESC LIMIT 1`;
    return r.length ? new Date((r[0] as {created_at: Date}).created_at).getTime() : null;
  };
  const moveRepair = async (repairId: string, assetKey: string, at: Record<string, number | null>) => {
    const assetId = assetIds.get(assetKey) as string;
    await sql`UPDATE asset_repair_orders SET
                created_at = ${new Date(at.opened as number)},
                sent_at = ${at.sent ? new Date(at.sent) : null},
                returned_at = ${at.returned ? new Date(at.returned) : null},
                closed_at = ${at.closed ? new Date(at.closed) : null},
                expected_return_at = COALESCE(${at.expected ? new Date(at.expected) : null}, expected_return_at),
                updated_at = ${new Date((at.closed ?? at.returned ?? at.loaner ?? at.sent ?? at.opened) as number)}
              WHERE id = ${repairId}`;
    const events: Record<string, number | null> = {
      repair_opened: at.opened, repair_sent: at.sent, loaner_attached: at.loaner, repair_returned: at.returned, repair_closed: at.closed,
    };
    for (const [ev, ts] of Object.entries(events)) {
      if (ts) await sql`UPDATE asset_history SET created_at = ${new Date(ts)} WHERE asset_id = ${assetId} AND event_type = ${ev}`;
    }
    return assetId;
  };
  const sentAt = (await statusAt(nbTicket?.ticketId, 'awaiting_third_party')) ?? pastWorkday(7);
  const r1At = {opened: sentAt - 25 * MIN, sent: sentAt - 10 * MIN, loaner: sentAt - 5 * MIN, expected: sentAt + 7 * DAY};
  await moveRepair(r1.id, 'nbPatricia', r1At);
  {
    const nbId = assetIds.get('nbPatricia') as string;
    const diagAt = new Date(r1At.sent + 2 * DAY + 5 * HOUR);
    const costAt = new Date(r1At.sent + 2 * DAY + 5 * HOUR + 40 * MIN);
    await sql`UPDATE asset_history SET created_at = ${diagAt} WHERE asset_id = ${nbId} AND event_type = 'repair_edited' AND field = 'diagnosis'`;
    await sql`UPDATE asset_history SET created_at = ${costAt} WHERE asset_id = ${nbId} AND event_type = 'repair_edited' AND field = 'cost'`;
    await sql`UPDATE asset_repair_orders SET updated_at = ${costAt} WHERE id = ${r1.id}`;
  }
  const spareId = assetIds.get('nbSpare') as string;
  await sql`UPDATE asset_assignments SET assigned_at = ${new Date(r1At.loaner)}, created_at = ${new Date(r1At.loaner)}
            WHERE asset_id = ${spareId} AND is_loaner = true`;
  await sql`UPDATE asset_history SET created_at = ${new Date(r1At.loaner)} WHERE asset_id = ${spareId} AND event_type IN ('loaner_attached', 'assigned')`;
  await sql`UPDATE assets SET updated_at = ${new Date(r1At.loaner)} WHERE id = ${spareId}`;
  const etqOpened = etqTicket ? ((await statusAt(etqTicket.ticketId, 'in_progress')) ?? pastWorkday(1)) + 40 * MIN : pastWorkday(1);
  await moveRepair(r2.id, 'etqDoca7', {opened: etqOpened});
  const r3Opened = pastWorkday(33);
  const r3Returned = pastWorkday(25);
  await moveRepair(r3.id, 'col15', {
    opened: r3Opened, sent: r3Opened + 3 * HOUR, returned: r3Returned, closed: r3Returned + 95 * MIN,
  });
  console.log(`🗓  back-dated ${ASSETS.length} assets and 3 repair orders; ${ackd.length} handovers acknowledged by their holders`);
}

// ── 9. owner SQL: approval links (the API writes none while e-mail is off) ──
let firstLink = '';
const links: Array<{ticketNumber: number; subject: string; link: string; requestedAt: string; expiresAt: string}> = [];
for (const w of worked.filter(x => x.approvalAt)) {
  const token = randomBytes(48).toString('base64url');
  const cnt = await sql`SELECT count(*)::int AS n FROM ticket_history WHERE ticket_id = ${w.ticketId} AND field = 'status'`;
  const requestedAt = new Date(w.approvalAt as number);
  await sql`
    INSERT INTO ticket_approval_requests (tenant_id, ticket_id, approver_email, message, token_hash,
                                          status_change_count, requested_by, requested_at, expires_at)
    VALUES (${TENANT}, ${w.ticketId}, ${APPROVER.email}, ${w.plan.tpl.approval ?? null},
            ${createHash('sha256').update(token).digest('hex')}, ${(cnt[0] as {n: number}).n},
            ${person(w.agent).id}, ${requestedAt}, ${new Date(requestedAt.getTime() + 7 * DAY)})`;
  if (!firstLink) firstLink = `${WEB}/approval#t=${token}`;
  const num = await sql`SELECT ticket_number FROM tickets WHERE id = ${w.ticketId}`;
  links.push({
    ticketNumber: (num[0] as {ticket_number: number}).ticket_number, subject: w.plan.tpl.subject,
    link: `${WEB}/approval#t=${token}`, requestedAt: requestedAt.toISOString(),
    expiresAt: new Date(requestedAt.getTime() + 7 * DAY).toISOString(),
  });
}
await Bun.write(LINKS_FILE, JSON.stringify(links, null, 2) + '\n');
console.log(`✅ ${worked.filter(x => x.approvalAt).length} pending approval links (approver ${APPROVER.email}) → ${LINKS_FILE}`);

// ── 10. owner SQL: the outbound webhook (pointing nowhere) ──────────────────
{
  const key = await sql`SELECT integration_user_id FROM api_keys WHERE tenant_id = ${TENANT} AND name = 'Monitoramento' AND revoked_at IS NULL LIMIT 1`;
  const integrationUserId = (key[0] as {integration_user_id: string} | undefined)?.integration_user_id;
  if (!integrationUserId) throw new Error('no "Monitoramento" integration — run scripts/seed-kb-api-demo.ts first');
  const secret = newWebhookSecret();
  await sql`
    INSERT INTO webhook_subscriptions (tenant_id, integration_user_id, url, events, secret_encrypted, is_active)
    VALUES (${TENANT}, ${integrationUserId}, ${WEBHOOK_URL}, ${['ticket.created', 'ticket.updated']}, ${secret.encrypted}, true)`;
  console.log(`🪝 webhook → ${WEBHOOK_URL} (ticket.created, ticket.updated; delivery is off on this backend)`);
}

// ── 11. the clock: enable the time-based rule sweep ─────────────────────────
await api('ana', 'PUT', '/admin/rules/scheduler', {enabled: true});

// ── 11b. a rule whose editor and explainer read as plain text ───────────────
// Created after every ticket, so it has never run: only subject/description
// conditions (no ids on screen) and actions with text values short enough
// for the editor's fields.
await api('ana', 'POST', '/admin/rules', {
  isActive: true, selfExclude: true, name: RULE_NAMES[5], eventType: 'ticket.created', sortOrder: 6,
  description: 'Coletor ou etiquetadora parada no CD: confirma o recebimento ao solicitante e lembra a TI de separar a reserva.',
  root: {logicalOperator: 'and', negate: false, conditions: [], groups: [
    {logicalOperator: 'or', negate: false, groups: [], conditions: [
      cond('ticket.subject', 'contains', 'coletor'), cond('ticket.subject', 'contains', 'etiquetadora'),
    ]},
    {logicalOperator: 'or', negate: false, groups: [], conditions: [
      cond('ticket.description', 'contains', 'não liga'), cond('ticket.description', 'contains', 'parada'),
    ]},
  ]},
  actions: [
    {type: 'send_email', params: {target: 'requester', subject: 'Chamado recebido',
      body: 'Já estamos verificando o equipamento. Se a operação parou, ligue para o plantão de TI.'}},
    {type: 'add_internal_note', params: {body: 'Separar reserva.'}},
  ],
});

// ── 12. the public help center, on the dev root domain ──────────────────────
// Through the admin API, as an admin would switch it on. The host resolves
// nowhere: only a browser told to map it to 127.0.0.1 (the capture) reaches it.
await api('ana', 'PUT', '/admin/kb/public-config', {publicEnabled: true, subdomain: PUBLIC_SUBDOMAIN});
// Branding through the product's own theme: the company name as the header
// wordmark (the tenant's custom-CSS slot; no logo image is invented) and the
// brand colours the KB seed already set.
await api('ana', 'PUT', '/admin/kb/public-config', {
  theme: {
    primaryColor: '#1F5F8B', secondaryColor: '#D9822B',
    customCssSlot: 'header .logo img{display:none}header .logo::after{content:"Capivara Logística S.A.";font-weight:700;font-size:1.25rem;color:#1F5F8B;white-space:nowrap}',
  },
});
{
  const cat = await api<{category: {id: string}}>('ana', 'POST', '/admin/kb/categories', PUBLIC_CATEGORY);
  const pubDoc = (blocks: PubBlock[]) => ({
    type: 'doc',
    content: blocks.map(b =>
      'p' in b
        ? {type: 'paragraph', content: [{type: 'text', text: b.p}]}
        : {type: 'bulletList', content: b.ul.map(i => ({type: 'listItem', content: [{type: 'paragraph', content: [{type: 'text', text: i}]}]}))}
    ),
  });
  let n = 0;
  for (const sec of PUBLIC_SECTIONS) {
    const r = await api<{section: {id: string}}>('ana', 'POST', '/admin/kb/sections', {
      categoryId: cat.category.id, slug: sec.slug, title: sec.title, description: sec.description,
    });
    for (const a of sec.articles) {
      for (const [locale, tx] of [['pt-BR', a.pt], ['en-US', a.en]] as const) {
        const art = await api<{article: {id: string}}>('ana', 'POST', '/kb/articles', {
          sectionId: r.section.id, title: tx.title, slug: tx.slug, excerpt: tx.excerpt, audience: 'tenant_users',
          initialContentJson: pubDoc(tx.blocks), locale,
        });
        // "public" is offered only by the edit (create accepts internal/tenant only).
        await api('ana', 'PATCH', `/kb/articles/${art.article.id}`, {audience: 'public'});
        await api('ana', 'POST', `/kb/articles/${art.article.id}/publish`, {});
        n++;
      }
    }
  }
  console.log(`🌐 public help center on http://${PUBLIC_HOST}:3000/ (local name, mapped by the capture); ${n} public articles`);
}

// ── 13. owner SQL: four weeks of KB reading and searching ───────────────────
// Telemetry only, like the back-dating: the API records a view or a search
// "now" and de-duplicates by session/minute, so four weeks of history cannot
// be produced through it. Every view carries a `site-demo-` session id and
// every search one of OUR people as searcher, which is how --remove finds them.
{
  const rndK = mulberry32(20261206);
  const pickK = <T>(xs: readonly T[]): T => xs[Math.floor(rndK() * xs.length)] as T;
  const arts = (await sql`SELECT id, slug, locale FROM kb_articles WHERE tenant_id = ${TENANT} AND status = 'published'`) as unknown as Array<{id: string; slug: string; locale: string}>;
  // Relative popularity by slug; anything unlisted gets 1.
  const WEIGHT: Record<string, number> = {
    'conectar-a-vpn-no-windows': 14, 'como-redefinir-sua-senha': 12, 'trocar-de-celular-sem-perder-o-acesso': 7,
    'configurar-o-aplicativo-autenticador': 6, 'codigos-de-recuperacao': 5, 'solicitar-acesso-a-uma-pasta-compartilhada': 5,
    'vale-refeicao-perguntas-frequentes': 4, 'como-solicitar-ferias': 4, 'conectar-a-vpn-no-macos': 3, 'wi-fi-para-visitantes': 3,
    'primeiro-dia-checklist': 3, 'politica-de-senhas': 2, 'connect-to-the-vpn-on-windows': 3, 'how-to-reset-your-password': 3,
    'change-phones-without-losing-access': 2,
  };
  const bag = arts.flatMap(a => Array<string>(WEIGHT[a.slug] ?? 1).fill(a.id));
  const readers = [...REQUESTERS, ...AGENTS];
  const views: Array<{tenant_id: string; article_id: string; viewer_id: string; session_id: string; viewed_at: Date}> = [];
  let s = 0;
  for (let day = 1; day <= 28; day++) {
    const sessions = 6 + Math.floor(rndK() * 10);
    for (let k = 0; k < sessions; k++) {
      const who = pickK(readers);
      const at = pastWorkday(day);
      const session = `${VIEW_SESSION_PREFIX}${String(++s).padStart(5, '0')}`;
      const seen = new Set<string>();
      for (let n = 1 + Math.floor(rndK() * 3); n > 0; n--) {
        const articleId = pickK(bag);
        if (seen.has(articleId)) continue;
        seen.add(articleId);
        views.push({tenant_id: TENANT, article_id: articleId, viewer_id: who.id, session_id: session, viewed_at: new Date(at + seen.size * 2 * MIN)});
      }
    }
  }
  await sql`INSERT INTO kb_article_views ${sql(views, 'tenant_id', 'article_id', 'viewer_id', 'session_id', 'viewed_at')}`;
  // Searches: what people found, and what they did not (the gaps).
  const FOUND: Array<[string, number, number]> = [
    ['vpn', 4, 22], ['senha', 3, 18], ['autenticador', 2, 9], ['férias', 2, 8], ['vale-refeição', 1, 6], ['wi-fi', 2, 5], ['pasta compartilhada', 1, 4],
  ];
  const MISSED: Array<[string, number]> = [
    ['certificado digital a1', 14], ['impressora fiscal', 11], ['coletor não liga', 9], ['devolução de nota fiscal', 7],
    ['token do banco', 5], ['senha do wms', 5], ['rastreamento de carga', 3], ['vale-transporte', 2],
  ];
  const searches: Array<{tenant_id: string; query: string; normalized_query: string; result_count: number; searcher_id: string; searched_at: Date; source: string}> = [];
  const push = (q: string, results: number) =>
    searches.push({tenant_id: TENANT, query: q, normalized_query: q.toLowerCase(), result_count: results, searcher_id: pickK(readers).id, searched_at: new Date(pastWorkday(1 + Math.floor(rndK() * 27))), source: 'internal'});
  for (const [q, results, times] of FOUND) for (let i = 0; i < times; i++) push(q, results);
  for (const [q, times] of MISSED) for (let i = 0; i < times; i++) push(q, 0);
  // The (query, source, minute) index is unique: a rare same-minute draw is skipped.
  let inserted = 0;
  for (const row of searches) {
    const r = await sql`INSERT INTO kb_search_queries ${sql(row, 'tenant_id', 'query', 'normalized_query', 'result_count', 'searcher_id', 'searched_at', 'source')}
                        ON CONFLICT DO NOTHING RETURNING id`;
    inserted += r.length;
  }
  console.log(`📈 KB telemetry: ${views.length} article views in ${s} sessions, ${inserted} searches (${MISSED.length} queries with no result)`);
}

// ── done: e-mail check ──────────────────────────────────────────────────────
const mail = await sql`SELECT count(*)::int AS n FROM email_activity_logs WHERE tenant_id = ${TENANT}`;
const counts = await sql`SELECT status, count(*)::int AS n FROM tickets WHERE tenant_id = ${TENANT} GROUP BY status ORDER BY status`;
await sql.end();
console.log(`
✅ ${COMPANY} ready — tenant ${TENANT}
   Login ............ ana.admin@demo.example / ${PASSWORD} (every new user has the same password)
   Tickets .......... ${counts.map(c => `${(c as any).status} ${(c as any).n}`).join(', ')}
   Approval link .... ${firstLink || '(none)'}
   email_activity_logs rows for this tenant: before ${(mailBefore[0] as {n: number}).n}, after ${(mail[0] as {n: number}).n}
`);
process.exit(0);
