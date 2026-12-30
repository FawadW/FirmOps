/* FirmOps engine: every rule and every number lives here. No AI, no page code.
   State is rebuilt by replaying an append-only list of events. Money is integer cents. */
(function (root) {
const L = typeof module !== 'undefined' ? require('./legal.js') : root.FirmLegal, I = typeof module !== 'undefined' ? require('./import.js') : root.FirmImport;
const ROLES = {
  timekeeper: { name: 'Timekeeper', person: 'Dana Reyes', tk: 'DR' },
  billing: { name: 'Billing specialist', person: 'Theo Grant' },
  partner: { name: 'Billing partner', person: 'Miles Okafor', tk: 'MO' },
  trust: { name: 'Trust accountant', person: 'Lena Voss' },
  legal: { name: 'Paralegal', person: 'June Albright', tk: 'JA' },
  controller: { name: 'Controller', person: 'Ruth Adeyemi' },
  admin: { name: 'Administrator', person: 'Avery Quinn' },
};
const ACCOUNTS = {
  1010: ['Operating cash', 'asset'], 1020: ['Trust cash (IOLTA)', 'asset'], 1200: ['Accounts receivable', 'asset'],
  1300: ['Client costs advanced', 'asset'], 2000: ['Accounts payable', 'liability'], 2100: ['Client trust liability', 'liability'], 3000: ['Partner capital', 'equity'],
  4000: ['Fee revenue', 'revenue'], 4900: ['Billing discounts', 'contra revenue'], 4910: ['Prompt payment discounts', 'contra revenue'], 5100: ['Office and rent', 'expense'], 5110: ['Technology', 'expense'], 5120: ['Professional services', 'expense'], 5130: ['Other operating expense', 'expense'], 5200: ['Client costs written off', 'expense'], 5300: ['Receivables written off', 'expense'],
};
const CLIENTS0 = {
  ACM: { name: 'Acme Industrial', rateCap: 65000, minNarr: 40, costCap: 25000, threshold: 500000 },
  HAL: { name: 'Halvorsen Biotech', rateCap: 80000, minNarr: 30, costCap: 50000, threshold: 1500000 },
  MER: { name: 'Rosa Merino', rateCap: 72500, minNarr: 30, costCap: 50000, threshold: 1000000 },
  CAS: { name: 'Castellan Realty', rateCap: 55000, minNarr: 50, costCap: 15000, threshold: 750000 },
};
const MATTERS0 = {
  'ACM-001': { client: 'ACM', name: 'Supplier contract dispute', words: 'litigation deposition discovery motion supplier', adverse: ['Northgate Components'], lead: 'MO' },
  'ACM-002': { client: 'ACM', name: 'Employment policies', words: 'handbook hr employee', adverse: [], lead: 'MO' },
  'HAL-001': { client: 'HAL', name: 'Patent licensing', words: 'license ip royalty', adverse: ['Veridane Therapeutics'], lead: 'MO' },
  'MER-001': { client: 'MER', name: 'Injury claim against Tri-County Freight Lines', words: 'medical chronology crash', adverse: ['Tri-County Freight Lines'], lead: 'MO', fee: 'contingency', ctx: L.CONTEXT },
  'CAS-001': { client: 'CAS', name: 'Retail lease portfolio', words: 'leases landlord tenant', adverse: [], lead: 'MO' },
};
const TKS0 = {
  DR: { name: 'Dana Reyes', title: 'Associate', rate: 47500 },
  MO: { name: 'Miles Okafor', title: 'Partner', rate: 72500 },
  JA: { name: 'June Albright', title: 'Paralegal', rate: 24000 },
};
// Who may record what. Checked on every event, not just in the interface.
const CAN = {
  'time.log': ['timekeeper', 'billing', 'partner', 'legal'],
  'doc.add': ['legal', 'timekeeper', 'partner'], 'doc.classify': ['legal', 'timekeeper', 'partner'], 'ctx.edit': ['legal', 'timekeeper', 'partner'], 'pb.edit': ['partner'],
  'chron.start': ['legal', 'timekeeper', 'partner'], 'chron.more': ['legal', 'timekeeper', 'partner'], 'chron.review': ['legal', 'timekeeper', 'partner'], 'chron.fact': ['legal', 'timekeeper', 'partner'], 'chron.clear': ['partner'], 'chron.gap': ['legal', 'timekeeper', 'partner'],
  'mb.start': ['legal', 'timekeeper', 'partner'], 'mb.more': ['legal', 'timekeeper', 'partner'], 'mb.item': ['legal', 'timekeeper', 'partner'], 'mb.note': ['legal', 'timekeeper', 'partner'], 'mb.finish': ['legal', 'timekeeper', 'partner'],
  'let.start': ['legal', 'timekeeper', 'partner'], 'let.review': ['legal', 'timekeeper', 'partner'], 'let.para': ['legal', 'timekeeper', 'partner'], 'let.submit': ['legal', 'timekeeper', 'partner'], 'let.clear': ['partner'], 'let.terms': ['partner'], 'let.return': ['partner'], 'let.approve': ['partner'],
  'disc.set': ['legal', 'timekeeper', 'partner'], 'tpl.edit': ['partner'], 'file.release': ['legal', 'timekeeper', 'partner'], 'file.email': ['legal', 'timekeeper', 'partner'],
  'chron.submit': ['legal', 'timekeeper', 'partner'], 'chron.return': ['partner'], 'chron.approve': ['partner'], 'cost.log': ['billing', 'controller'],
  'inv.draft': ['billing'], 'line.edit': ['timekeeper', 'billing', 'partner', 'legal'], 'inv.discard': ['billing', 'partner'],
  'inv.approve': ['billing', 'partner'], 'inv.post': ['billing', 'controller'], 'pay.receive': ['billing', 'controller'],
  'intake.request': ['timekeeper', 'billing', 'partner'], 'matter.discount': ['partner'], 'tk.add': ['partner'], 'tk.edit': ['partner'], 'client.edit': ['partner'], 'matter.close': ['partner'], 'matter.reopen': ['partner'],
  'inv.courtesy': ['partner'], 'ar.writeoff': ['partner'], 'ar.note': ['billing', 'partner', 'controller'], 'bank.statement': ['trust', 'controller'],
  'ap.bill': ['billing', 'controller'], 'ap.approve': ['partner'], 'ap.reject': ['partner'], 'ap.pay': ['controller'], 'firm.start': [], 'firm.import': [], 'intake.update': ['billing', 'partner'], 'intake.approve': ['partner'], 'intake.decline': ['partner'],
  'pay.trust': ['trust'], 'trust.deposit': ['trust'], 'trust.disburse': ['trust'], 'je.reverse': ['controller'],
};
const VIEWS = {
  queue: Object.keys(ROLES), help: Object.keys(ROLES), guidelines: Object.keys(ROLES), my_time: ['timekeeper', 'partner', 'legal'],
  matter: ['billing', 'partner', 'trust', 'controller'], invoice: ['billing', 'partner', 'trust', 'controller'],
  invoices: ['billing', 'partner', 'trust', 'controller'], unbilled: ['billing', 'partner', 'controller'],
  aging: ['billing', 'partner', 'controller'], trust_balances: ['billing', 'partner', 'trust', 'controller'],
  trust_rec: ['trust', 'controller'], trial_balance: ['controller'], journal: ['controller', 'trust'], audit: ['partner', 'controller'],
};
const DEFAULTS = { rateCap: 72500, minNarr: 30, costCap: 50000, threshold: 1000000 };
VIEWS.timekeepers = VIEWS.report = VIEWS.payables = VIEWS.ledes = ['billing', 'partner', 'controller'];
// Medical records stay with the legal team. Billing, trust and accounting roles cannot open them.
VIEWS.medical_bills = VIEWS.bill_review = VIEWS.letters = VIEWS.letter = VIEWS.discovery = VIEWS.templates = VIEWS.cover_email = VIEWS.case_file = VIEWS.documents = VIEWS.document = VIEWS.chronologies = VIEWS.chronology = VIEWS.playbooks = VIEWS.context = ['legal', 'timekeeper', 'partner'];
VIEWS.discounts = ['billing', 'partner', 'controller'];
VIEWS.home = VIEWS.clients = VIEWS.queue; VIEWS.intake = VIEWS.request = VIEWS.conflicts = ['timekeeper', 'billing', 'partner'];
for (const t of [CAN, VIEWS]) for (const k in t) if (!t[k].includes('admin')) t[k] = [...t[k], 'admin'];
for (const t of ['chron.approve', 'chron.clear', 'let.approve', 'let.clear', 'let.terms']) CAN[t] = ['partner']; // an attorney's call, not an administrator's
const EXPENSE = [5100, 5110, 5120, 5130];
// In the sample firm two of the roles are also timekeepers and can only log their own time.
// On a firm's own server, a login is linked to its timekeeper instead.
const SELF = ['timekeeper', 'legal'];
const tkOf = (s, role, email = s.viewer) => s.firm.sample ? (s.tks[ROLES[role].tk] ? ROLES[role].tk : null) : SELF.includes(role) && email ? Object.keys(s.tks).find(k => s.tks[k].login === email) || null : null;
const linked = (s, ev) => { if (!s.firm.sample && ev.email && SELF.includes(ev.role) && !tkOf(s, ev.role, ev.email)) no('Your login is not linked to a timekeeper yet. The billing partner can do that under Timekeepers.'); };
class Rule extends Error {}
// Every address, or a refusal that names the one that is wrong.
const addresses = t => { const l = [...new Set((Array.isArray(t) ? t.map(String) : String(t || '').split(/[,;\s]+/)).map(x => x.trim()).filter(Boolean))]; const bad = l.find(x => !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(x)); if (bad) no(`"${bad.slice(0, 80)}" is not an email address.`); if (l.length > 10) no('Send it to 10 people or fewer.'); return l; };
const no = m => { throw new Rule(m); };
const usd = c => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const amt = a => (Number.isSafeInteger(a) && a > 0) ? a : no('The amount has to be more than $0.00.');

const blank = () => ({ firm: { name: 'Sample law firm', sample: true }, tks: structuredClone(TKS0), playbooks: structuredClone(L.PLAYBOOKS), templates: structuredClone(L.TEMPLATES), mbs: {}, letters: {}, disc: {}, released: {}, emails: [], docs: {}, chrons: {}, bills: {}, recs: [], notes: [], clients: structuredClone(CLIENTS0), matters: structuredClone(MATTERS0), intake: {}, time: {}, cost: {}, inv: {}, je: [], trustTx: [], audit: [], n: { mb: 0, let: 0, doc: 0, ch: 0, in: 0, bill: 0, t: 0, c: 0, inv: 1040, je: 0 }, bank: { date: '2026-12-18', balance: 5930000 } });
const clientOf = (s, m) => s.clients[s.matters[m].client];
const lineAmt = l => l.id[0] === 'T' ? Math.round(l.hours * l.rate) : l.bill;
const line = (s, id) => s.time[id] || s.cost[id];
/* days between two dates */
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const pctOf = (cents, pct) => Math.round(cents * Math.round(pct * 100) / 10000);
/* Discounts. Terms live on the matter. Fees only: client costs are passed through at cost.
   Volume counts fees before discounts on approved and posted invoices.
   'whole': reaching a tier applies its percentage to every fee on this matter in the period, back to the first
   dollar, so the invoice that reaches it also carries a catch-up for earlier invoices. Nothing is ever clawed back.
   'bracket': each percentage applies only to the fees inside its tier. */
function volume(s, i, basis, year, since) {
  const f = x => x.lines.filter(l => l[0] === 'T').reduce((b, l) => b + lineAmt(s.time[l]), x.opening?.fees || 0), v = { prior: 0, own: 0, given: 0 };
  for (const x of Object.values(s.inv)) {
    if (x.n === i.n || !['approved', 'posted', 'paid'].includes(x.status)) continue;
    if (basis === 'client' ? s.matters[x.matter].client !== s.matters[i.matter].client || (x.date || x.approvedOn || '').slice(0, 4) !== year : x.matter !== i.matter) continue;
    if (since && (x.date || x.approvedOn || '') < since) continue;
    v.prior += f(x); if (x.matter === i.matter) { v.own += f(x); v.given += x.disc?.amount || 0; }
  }
  return v;
}
function billingDiscount(terms, v, fees) {
  const parts = [], t = terms?.tiers || [], prior = v.prior; let carry = 0;
  if (terms?.kind === 'tiers' && terms.method === 'whole') {
    const x = t.filter(k => prior + fees >= k.over).at(-1);
    if (x && fees) {
      const due = Math.max(0, pctOf(v.own + fees, x.pct) - v.given), amount = Math.min(due, fees), now = Math.min(amount, pctOf(fees, x.pct)); carry = due - amount;
      if (now) parts.push({ fees, pct: x.pct, amount: now, part: now < pctOf(fees, x.pct) });
      if (amount > now) parts.push({ fees: v.own, pct: x.pct, amount: amount - now, given: v.given, catchUp: true });
    }
  } else t.forEach((x, k) => { const lo = Math.max(prior, x.over), hi = Math.min(prior + fees, t[k + 1] ? t[k + 1].over : Infinity); if (hi > lo) parts.push({ fees: hi - lo, pct: x.pct, amount: pctOf(hi - lo, x.pct) }); });
  return { prior, parts, carry, amount: parts.reduce((a, x) => a + x.amount, 0) };
}
// What settles a posted invoice on a given day, after any discount for paying quickly.
function payoff(s, n, date) {
  const i = invoice(s, n), age = Math.max(0, days(i.date || date, date)), t = i.status === 'posted' && (i.coll || []).find(x => age <= x.days);
  const d = t ? Math.min(i.balance, pctOf(i.netFees, t.pct)) : 0;
  return { amount: i.balance - d, discount: d, pct: d ? t.pct : 0, days: d ? t.days : 0, until: d ? new Date(Date.parse(i.date) + t.days * 864e5).toISOString().slice(0, 10) : null };
}
function checkPay(s, n, amount, date) {
  const p = payoff(s, n, date), i = invoice(s, n);
  if (p.discount && amount > p.amount && amount <= i.balance) no(`The ${p.pct}% prompt payment discount applies, so ${usd(p.amount)} settles invoice ${n} in full.`);
  return p.discount && amount === p.amount ? p.discount : 0;
}
function cleanTerms(a) {
  const pct = v => typeof v === 'number' && v > 0 && v <= 100 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, b = a.billing || {}, c = a.collection || [];
  if (!['none', 'flat', 'tiers'].includes(b.kind)) no('Choose no billing discount, a flat one, or tiers.');
  let tiers = [];
  if (b.kind !== 'none') {
    tiers = (Array.isArray(b.tiers) ? b.tiers : []).map(t => ({ over: b.kind === 'flat' ? 0 : t.over, pct: t.pct }));
    if (!tiers.length) no(b.kind === 'flat' ? 'What percentage is the flat discount?' : 'Add at least one billing tier.');
    if (tiers.length > 8 || (b.kind === 'flat' && tiers.length > 1)) no('That is too many billing tiers.');
    if (tiers.some(t => !pct(t.pct) || !Number.isSafeInteger(t.over) || t.over < 0)) no(b.kind === 'flat' ? 'The discount has to be above 0% and no more than 100%.' : 'Each billing tier needs a starting fee amount and a percentage from 0.01 to 100.');
    if (tiers.some((t, k) => k && t.over <= tiers[k - 1].over)) no('Each billing tier has to start at a higher amount than the one before it.');
  }
  if (!Array.isArray(c) || c.length > 8) no('That is too many payment tiers.');
  const coll = c.map(t => ({ days: t.days, pct: t.pct }));
  if (coll.some(t => !pct(t.pct) || !Number.isInteger(t.days) || t.days < 0 || t.days > 365)) no('Each payment tier needs a number of days from 0 to 365 and a percentage from 0.01 to 100.');
  if (coll.some((t, k) => k && (t.days <= coll[k - 1].days || t.pct >= coll[k - 1].pct))) no('Payment tiers go from fastest to slowest, and a slower payment has to earn a smaller discount.');
  return { billing: { kind: b.kind, basis: b.basis === 'client' ? 'client' : 'matter', method: b.method === 'whole' ? 'whole' : 'bracket', since: b.kind === 'tiers' && isDate(b.since) ? b.since : null, tiers }, collection: coll };
}
function sayTerms(d) {
  const b = d?.billing, c = d?.collection || [], out = [];
  if (b?.tiers.length) out.push(b.kind === 'flat' ? `${b.tiers[0].pct}% off all fees` : (b.method === 'whole' ? b.tiers.map(t => t.over ? `${t.pct}% off all fees, back to the first dollar, once they reach ${usd(t.over)}` : `${t.pct}% off all fees`) : b.tiers.map((t, k) => `${t.pct}% off fees ${b.tiers[k + 1] ? `from ${usd(t.over)} to ${usd(b.tiers[k + 1].over)}` : `over ${usd(t.over)}`}`)).join(', ') + (b.basis === 'client' ? ', counting all of the client\'s matters this calendar year' : ', counting fees billed on this matter to date') + (b.since ? `, on invoices from ${b.since}` : ''));
  if (c.length) out.push(c.map(t => `${t.pct}% off fees if paid in full within ${t.days} days`).join(', '));
  return out;
}

function violations(s, l) {
  const g = clientOf(s, l.matter), v = [];
  if (l.id[0] === 'T') {
    if (l.rate > g.rateCap) v.push({ kind: 'rate', text: `Rate ${usd(l.rate)} is over the ${usd(g.rateCap)} cap`, fix: { id: l.id, rate: g.rateCap } });
    const n = l.narrative.trim().length;
    if (n < g.minNarr) v.push({ kind: 'narrative', text: `Narrative is ${n} characters, minimum is ${g.minNarr}` });
  } else if (l.bill > g.costCap) v.push({ kind: 'cost', text: `Cost ${usd(l.bill)} is over the ${usd(g.costCap)} cap`, fix: { id: l.id, bill: g.costCap } });
  return v;
}
function invoice(s, n) {
  const i = s.inv[n]; if (!i) return null;
  const lines = i.lines.map(id => line(s, id));
  const fees = lines.filter(l => l.id[0] === 'T').reduce((a, l) => a + lineAmt(l), i.opening?.fees || 0); // an invoice brought over from an old system has totals and no lines
  const costs = lines.filter(l => l.id[0] === 'C').reduce((a, l) => a + l.bill, i.opening?.costs || 0);
  const writeoff = lines.filter(l => l.id[0] === 'C').reduce((a, l) => a + l.amount - l.bill, 0);
  const disc = i.disc || (i.status === 'draft' ? billingDiscount(s.matters[i.matter].discount?.billing, volume(s, i, s.matters[i.matter].discount?.billing?.basis, (i.drafted || i.through).slice(0, 4), s.matters[i.matter].discount?.billing?.since), fees) : { amount: 0, parts: [], prior: 0 });
  const left = fees - disc.amount, cour = i.courtesy ? (i.courtesy.pct ? pctOf(left, i.courtesy.pct) : Math.min(left, i.courtesy.amount)) : 0;
  const netFees = left - cour, coll = i.coll || (i.status === 'draft' ? s.matters[i.matter].discount?.collection : null) || [];
  const total = netFees + costs, live = i.status === 'posted' || i.status === 'paid';
  const v = lines.flatMap(l => violations(s, l).map(x => ({ ...x, line: l.id })));
  return { ...i, lines, fees, disc, cour, netFees, coll, costs, writeoff, total, balance: live ? total - i.paid : 0, violations: v, needsPartner: total > clientOf(s, i.matter).threshold };
}
const SETUP = ['firm.start', 'firm.import', 'tk.add', 'tk.edit', 'client.edit', 'pb.edit', 'tpl.edit'];
const canImport = s => s.firm.sample ? 'Set up your own firm first. The sample firm cannot take an import.' : s.audit.some((a, i) => i >= s.audit.findLastIndex(x => x.type === 'firm.start') && !SETUP.includes(a.type)) ? 'Work has already been recorded in this firm, so an import would overwrite it.' : '';
const trustBal = (s, m) => s.trustTx.reduce((a, t) => a + (!m || t.matter === m ? t.amount : 0), 0);
const acct = (s, a) => s.je.reduce((t, j) => t + j.lines.reduce((x, l) => x + (l.a === +a ? l.dr - l.cr : 0), 0), 0);

function post(s, ev, memo, lines, ref) {
  lines = lines.filter(l => l[1] || l[2]).map(([a, dr, cr]) => ({ a, dr, cr }));
  const d = lines.reduce((a, l) => a + l.dr, 0), c = lines.reduce((a, l) => a + l.cr, 0);
  if (d !== c || !d) no('This entry does not balance, so it was not posted.');
  const id = 'JE-' + (++s.n.je);
  s.je.push({ id, date: ev.date, memo, lines, ref, role: ev.role });
  return id;
}
const need = (s, n) => invoice(s, n) || no(`There is no invoice ${n}.`);
const needM = (s, m) => Object.hasOwn(s.matters, m) ? m : no('I could not find that matter.');

// Conflict search is deliberately broad: it lists any shared distinctive word and leaves the call to a person.
const GENERIC = new Set('the and of for a an inc llc llp ltd corp co company group holdings partners services international global national freight lines industries industrial solutions systems usa new'.split(' '));
const sig = t => (String(t || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2 && !GENERIC.has(w));
const norm = t => (String(t || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !/^(the|inc|llc|llp|ltd|corp|co)$/.test(w)).join(' ');
function conflicts(s, names, skip) {
  const book = [];
  for (const k in s.clients) book.push({ name: s.clients[k].name, role: 'client', where: Object.values(s.matters).some(m => m.client === k && !m.closed) ? 'Current client' : 'Former client', code: k });
  for (const m in s.matters) for (const x of s.matters[m].adverse || []) book.push({ name: x, role: 'adverse', where: `Adverse to ${clientOf(s, m).name} in ${m}` });
  for (const i of Object.values(s.intake)) if (i.status === 'review' && i.id !== skip) { if (i.name) book.push({ name: i.name, role: 'client', where: `Proposed client in ${i.id}` }); for (const x of i.adverse) book.push({ name: x, role: 'adverse', where: `Adverse party in ${i.id}` }); }
  const out = [];
  for (const q of names) for (const b of book) {
    if (q.own && b.code === q.own) continue;
    const exact = norm(q.name) === norm(b.name) && norm(q.name), w = new Set(sig(b.name));
    if (!exact && !sig(q.name).some(x => w.has(x))) continue;
    if (q.role === 'adverse' && b.role === 'adverse') continue; // the same opponent twice is not a conflict
    out.push({ searched: q.name, found: b.name, where: b.where, exact: !!exact });
  }
  return out;
}
const intakeNames = (s, i) => [{ name: i.client ? s.clients[i.client].name : i.name, role: 'client', own: i.client }, ...i.adverse.map(name => ({ name, role: 'adverse' }))];
const intakeHits = (s, i) => conflicts(s, intakeNames(s, i), i.id);
function newCode(s, name) {
  const l = (name.toUpperCase().match(/[A-Z]/g) || []).join('').padEnd(3, 'X'), opts = [l.slice(0, 3)];
  for (let a = 65; a < 91; a++) opts.push(l.slice(0, 2) + String.fromCharCode(a));
  for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) opts.push(l[0] + String.fromCharCode(a, b));
  const free = opts.find(c => !s.clients[c]); if (free) return free;
  for (let n = 0; n < 17576; n++) { const c = String.fromCharCode(65 + (n / 676 | 0), 65 + ((n / 26 | 0) % 26), 65 + n % 26); if (!s.clients[c]) return c; }
  return no('There are no client codes left for that name.');
}
// What still stands between a request and an open matter. The letter is always required; the rest is set per matter.
const intakeNeeds = i => [!i.letter && 'a signed engagement letter', i.needCredit && i.credit !== 'passed' && (i.credit === 'failed' ? 'a passed credit check (the last one did not pass)' : 'a passed credit check')].filter(Boolean);
const awaiting = (s, m) => s.matters[m].retainer && !s.matters[m].funded ? s.matters[m].retainer : 0;
const notClosed = (s, m) => { if (s.matters[m].closed) no(`${m} is closed. Reopen it first.`); };
const isOpen = (s, m, role) => { notClosed(s, m); const r = awaiting(s, m); if (r) no(SELF.includes(role) ? `${m} is waiting on its retainer, so it is not open for time and costs yet.` : `${m} is waiting on its ${usd(r)} retainer. It has ${usd(trustBal(s, m))} in trust so far, and opens for time and costs once the full amount is in.`); };
const needIn = (s, id) => (Object.hasOwn(s.intake, id) && s.intake[id]) || no(`There is no intake request ${id}.`);
const code = (v, what) => { const c = String(v || '').trim().toUpperCase(); if (c && !/^[A-Z]{1,2}\d{3}$/.test(c)) no(`A ${what} code is a letter or two and three digits, like ${what === 'task' ? 'L330' : what === 'activity' ? 'A103' : 'E115'}.`); return c; };
const why = (a, q) => String(a || '').trim().slice(0, 400) || no(q);
const needB = (s, id) => (Object.hasOwn(s.bills, id) && s.bills[id]) || no(`There is no bill ${id}.`);
const billOpen = b => ['entered', 'approved'].includes(b.status);
const needD = (s, id) => (Object.hasOwn(s.docs, id) && s.docs[id]) || no(`There is no record ${id}.`);
const needW = (s, id) => (Object.hasOwn(s.chrons, id) && s.chrons[id]) || no(`There is no chronology ${id}.`);
const openW = (s, id) => { const w = needW(s, id); if (!['working', 'returned'].includes(w.status)) no(`${id} is ${w.status}, so it cannot be changed.` + (w.status === 'submitted' ? ' The attorney can return it first.' : '')); return w; };
const cleanFact = f => ({ date: String(f?.date || '').slice(0, 10), page: Math.round(+f?.page) || 0, category: L.CATS.includes(f?.category) ? f.category : 'Other', summary: String(f?.summary || '').trim().slice(0, 600), quote: String(f?.quote || '').trim().slice(0, 600), doc: String(f?.doc || '') });
/* Where a chronology stands, worked out fresh from the records every time it is shown. */
function chron(s, id) {
  const w = s.chrons[id]; if (!w) return null;
  const ctx = s.matters[w.matter].ctx || {}, names = [s.clients[s.matters[w.matter].client].name], hide = s.playbooks.redaction.hide;
  const facts = w.facts.filter(f => !f.dropped).map(f => { const d = s.docs[f.doc], p = L.problems(f, d && d.matter === w.matter ? d : null, hide, names); if (f.flag) p.push({ text: 'Second check: ' + f.flag }); const hard = p.some(x => x.hard); return { ...f, provider: d?.provider || '', problems: p, open: hard || (p.length > 0 && !f.cleared) }; }).sort((a, b) => a.date.localeCompare(b.date) || a.doc.localeCompare(b.doc, undefined, { numeric: true }) || a.page - b.page || a.n - b.n);
  const gaps = L.gaps(ctx, Object.values(s.docs).filter(d => d.matter === w.matter && (!w.locked || w.locked.includes(d.id))), facts, w.docs, w.gapDays).map(g => ({ ...g, note: w.gaps[g.key] || null }));
  const quiet = w.docs.flatMap(d => (s.docs[d]?.pages || []).map((_, i) => [d, i + 1])).filter(([d, p]) => !facts.some(f => f.doc === d && f.page === p) && !(w.unread || []).some(u => u.doc === d && u.pages.includes(p)));
  const bad = facts.filter(f => f.open), left = gaps.filter(g => !g.note), block = [];
  if (!facts.length) block.push('it has no entries'); if (bad.length) block.push(`${bad.length} ${bad.length > 1 ? 'entries need' : 'entry needs'} attention`); if (left.length) block.push(`${left.length} missing-record ${left.length > 1 ? 'alerts need' : 'alert needs'} an answer`); if (w.unread?.length) block.push('some pages were not read');
  return { ...w, facts, gaps, quiet, bad, left, block, dropped: w.facts.filter(f => f.dropped).length };
}
/* Medical bill review */
const needMB = (s, id) => (Object.hasOwn(s.mbs, id) && s.mbs[id]) || no(`There is no bill review ${id}.`);
const openMB = (s, id) => { const m = needMB(s, id); if (m.status === 'final') no(`${id} is finished. Start a new review if the bills changed.`); return m; };
const cleanCharge = c => ({ doc: String(c?.doc || ''), page: Math.round(+c?.page) || 0, date: String(c?.date || '').slice(0, 10), desc: String(c?.desc || '').trim().slice(0, 200), amount: Number.isSafeInteger(c?.amount) ? c.amount : 0, quote: String(c?.quote || '').trim().slice(0, 300) });
const billDocs = (s, m) => Object.values(s.docs).filter(d => d.matter === m);
function billReview(s, id) {
  const m = s.mbs[id]; if (!m) return null; const docs = billDocs(s, m.matter), ctx = s.matters[m.matter].ctx || {}, names = [s.clients[s.matters[m.matter].client].name];
  const charges = m.charges.map(c => { const p = L.billProblems(c, m.charges, docs, ctx.incident, s.playbooks.redaction.hide, names), hard = p.some(x => x.hard), out = c.decision?.act === 'exclude'; return { ...c, provider: s.docs[c.doc]?.provider || '', problems: p, out, open: !out && (hard || (p.length > 0 && !c.decision)) }; });
  const totals = m.docs.map(d => ({ key: 'total:' + d, doc: d, says: L.totalOn(s.docs[d]), sum: m.charges.filter(c => c.doc === d).reduce((a, c) => a + c.amount, 0) })).filter(t => t.says != null && t.says !== t.sum).map(t => ({ ...t, text: `${t.doc} says its charges total ${usd(t.says)}, but the lines add up to ${usd(t.sum)}.`, note: m.notes[t.key] || null }));
  const ok = charges.filter(c => !c.out && !c.open), by = {}; for (const c of ok) by[c.provider] = (by[c.provider] || 0) + c.amount;
  const open = charges.filter(c => c.open), left = totals.filter(t => !t.note), block = []; if (!charges.length) block.push('it has no charges'); if (open.length) block.push(`${open.length} ${open.length > 1 ? 'charges need' : 'charge needs'} a decision`); if (left.length) block.push(`${left.length} ${left.length > 1 ? 'totals do' : 'total does'} not add up and ${left.length > 1 ? 'need' : 'needs'} an answer`); if (m.unread?.length) block.push('some pages were not read');
  return { ...m, charges, totals, open, left, block, by, total: ok.reduce((a, c) => a + c.amount, 0), billed: charges.reduce((a, c) => a + c.amount, 0) };
}
const lastOf = (o, m, st) => Object.values(o).filter(x => x.matter === m && x.status === st).at(-1);
/* Demand letters */
const needL = (s, id) => (Object.hasOwn(s.letters, id) && s.letters[id]) || no(`There is no letter ${id}.`);
const openL = (s, id) => { const l = needL(s, id); if (!['working', 'returned'].includes(l.status)) no(`${id} is ${l.status}, so it cannot be changed.` + (l.status === 'submitted' ? ' The attorney can return it first.' : '')); return l; };
const cleanPara = p => ({ part: p?.part === 'facts' ? 'facts' : 'treatment', text: String(p?.text || '').trim().slice(0, 2000), cites: [...new Set((Array.isArray(p?.cites) ? p.cites : []).map(Number).filter(Number.isInteger))].slice(0, 40) });
function letter(s, id) {
  const l = s.letters[id]; if (!l) return null; const c = chron(s, l.chron), b = l.mb && billReview(s, l.mb);
  const paras = l.paras.filter(p => !p.dropped).map(p => { const x = L.paraProblems(p, c.facts); if (p.flag) x.push({ text: 'Second check: ' + p.flag }); const hard = x.some(y => y.hard); return { ...p, problems: x, open: hard || (x.length > 0 && !p.cleared) }; }), bad = paras.filter(p => p.open), block = [];
  for (const [k, n] of [['facts', 'facts'], ['treatment', 'treatment']]) if (!paras.some(p => p.part === k)) block.push(`it has no ${n} section`); if (bad.length) block.push(`${bad.length} ${bad.length > 1 ? 'paragraphs need' : 'paragraph needs'} attention`); if (!l.terms) block.push('the attorney has not set the demand amount');
  const need = [['Approved chronology', l.chron, true], ['Finished medical bill review', l.mb || 'Not required by the playbook', !!l.mb || !l.needBills], ['Every paragraph cites an approved entry', bad.length ? bad.length + ' to fix' : 'Yes', !bad.length && paras.length > 0], ['Demand amount and deadline set by the attorney', l.terms ? `${usd(l.terms.amount)}, open through ${l.terms.deadline}` : 'Not set', !!l.terms]];
  return { ...l, paras, bad, block, need, bills: b, facts: c.facts };
}
function checklist(s, m) {
  const mine = s.disc[m] || {}, docs = billDocs(s, m);
  return s.playbooks.discovery.items.map(x => { const [label, ty = ''] = x.split('|').map(y => y.trim()), types = ty.split(',').map(y => y.trim()).filter(Boolean), have = docs.filter(d => types.includes(d.type)), e = mine[label]; return { label, status: e?.status || (have.length ? 'received' : 'open'), note: e?.note || '', date: e?.date || '', docs: have.map(d => d.id) }; });
}
const fileOf = (s, id) => id[0] === 'W' ? s.chrons[id] : id[0] === 'L' ? s.letters[id] : null;
const DO = {
  'mb.start'(s, a) {
    needM(s, a.matter); notClosed(s, a.matter); const docs = [...new Set(a.docs || [])].map(id => { const d = needD(s, id); if (d.matter !== a.matter || d.type !== 'bill') no(`${id} is not a medical bill on this matter.`); return id; }); if (!docs.length) no('There are no records classified as medical bills on this matter.');
    const cur = Object.values(s.mbs).find(m => m.matter === a.matter && m.status === 'working'); if (cur) no(`${cur.id} is already in progress on ${a.matter}.`);
    const id = 'M-' + (++s.n.mb); s.mbs[id] = { id, matter: a.matter, docs, status: 'working', playbook: s.playbooks.bills.version, via: a.via === 'ai' ? 'ai' : 'plain', notes: {}, unread: (Array.isArray(a.unread) ? a.unread : []).filter(u => docs.includes(u.doc)), charges: (Array.isArray(a.charges) ? a.charges : []).slice(0, 800).map(cleanCharge).filter(c => c.amount > 0 && docs.includes(c.doc)).map((c, i) => ({ n: i + 1, ...c, decision: null })) };
    const r = billReview(s, id); return `Started bill review ${id} for ${a.matter}: ${r.charges.length} charges, ${r.open.length} needing a decision`;
  },
  'mb.more'(s, a) { const m = openMB(s, a.id); let n = m.charges.length; for (const c of (Array.isArray(a.charges) ? a.charges : []).map(cleanCharge)) if (c.amount > 0 && m.docs.includes(c.doc)) m.charges.push({ n: ++n, ...c, decision: null }); m.unread = (Array.isArray(a.unread) ? a.unread : []).filter(u => m.docs.includes(u.doc)); return `Read more pages for ${m.id}`; },
  'mb.item'(s, a, ev) {
    const m = openMB(s, a.id), c = m.charges.find(x => x.n === a.n) || no('That charge is not in this review.'); if (!['accept', 'exclude'].includes(a.act)) no('Accept or exclude the charge.');
    const r = billReview(s, m.id).charges.find(x => x.n === a.n); if (a.act === 'accept' && r.problems.some(p => p.hard)) no(`This charge cannot be accepted: ${r.problems.find(p => p.hard).text}`);
    c.decision = { act: a.act, note: why(a.note, a.act === 'accept' ? 'Why is this charge correct?' : 'Why is this charge being left out?'), by: ev.role }; return `${a.act === 'accept' ? 'Accepted' : 'Excluded'} charge ${a.n} in ${m.id}, ${usd(c.amount)}: ${c.decision.note}`;
  },
  'mb.note'(s, a, ev) { const m = openMB(s, a.id), t = billReview(s, m.id).totals.find(x => x.key === a.key) || no('That total is no longer in question.'); m.notes[t.key] = { note: why(a.note, 'What explains the difference?'), by: ev.role }; return `Answered a total on ${m.id}: ${m.notes[t.key].note}`; },
  'mb.finish'(s, a, ev) { const m = openMB(s, a.id), r = billReview(s, m.id); if (r.block.length) no(`${m.id} is not finished: ${r.block.join(', ')}.`); m.status = 'final'; m.done = { by: ev.role, date: ev.date }; return `Finished bill review ${m.id}: ${usd(r.total)} verified of ${usd(r.billed)} billed`; },
  'let.start'(s, a) {
    needM(s, a.matter); notClosed(s, a.matter); const c = lastOf(s.chrons, a.matter, 'approved'), b = lastOf(s.mbs, a.matter, 'final'), p = s.playbooks.demand; if (!c) no('A demand letter needs an approved medical chronology first.'); if (p.needBills && !b) no('The demand playbook needs a finished medical bill review first.');
    const cur = Object.values(s.letters).find(l => l.matter === a.matter && l.status !== 'approved'); if (cur) no(`${cur.id} is already in progress on ${a.matter}.`);
    const id = 'L-' + (++s.n.let); s.letters[id] = { id, matter: a.matter, chron: c.id, mb: b?.id || null, needBills: p.needBills, playbook: p.version, status: 'working', terms: null, checked: false, via: a.via === 'ai' ? 'ai' : 'plain', paras: (Array.isArray(a.paras) ? a.paras : []).slice(0, 80).map(cleanPara).filter(x => x.text).map((x, i) => ({ n: i + 1, ...x })) };
    const l = letter(s, id); return `Drafted demand letter ${id} for ${a.matter}: ${l.paras.length} paragraphs, ${l.bad.length} needing attention`;
  },
  'let.review'(s, a) { const l = openL(s, a.id); let n = 0; for (const v of Array.isArray(a.flags) ? a.flags : []) { const p = l.paras.find(x => x.n === v.n); if (p && v.why) { p.flag = String(v.why).slice(0, 240); p.cleared = null; n++; } } l.checked = true; return `Ran the second check on ${l.id}: ${n} flagged`; },
  'let.para'(s, a, ev) {
    const l = openL(s, a.id); if (a.drop) { const p = l.paras.find(x => x.n === a.n && !x.dropped) || no('That paragraph is not in this letter.'); p.dropped = why(a.note, 'Why is this paragraph being removed?'); return `Removed paragraph ${p.n} from ${l.id}: ${p.dropped}`; }
    const x = cleanPara(a.para); if (!x.text) no('What does the paragraph say?'); const h = L.paraProblems(x, chron(s, l.chron).facts).find(p => p.hard); if (h) no(h.text);
    if (a.n) { const p = l.paras.find(y => y.n === a.n && !y.dropped) || no('That paragraph is not in this letter.'); Object.assign(p, x, { flag: null, cleared: null, edited: ev.role }); return `Edited paragraph ${p.n} in ${l.id}`; }
    const n = Math.max(0, ...l.paras.map(y => y.n)) + 1; l.paras.push({ n, ...x, edited: ev.role }); return `Added paragraph ${n} to ${l.id}`;
  },
  'let.clear'(s, a, ev) { const l = needL(s, a.id); if (l.status === 'approved') no(`${l.id} is approved.`); const p = letter(s, l.id).paras.find(x => x.n === a.n) || no('That paragraph is not in this letter.'); if (!p.problems.length) no('That paragraph has nothing to clear.'); const h = p.problems.find(x => x.hard); if (h) no(`This cannot be cleared: ${h.text}`); l.paras.find(x => x.n === a.n).cleared = { note: why(a.note, 'Why is this paragraph acceptable?'), by: ev.role }; return `Cleared paragraph ${a.n} in ${l.id}: ${String(a.note).trim()}`; },
  'let.terms'(s, a, ev) { const l = needL(s, a.id); if (l.status === 'approved') no(`${l.id} is approved.`); amt(a.amount); if (!L.valid(a.deadline) || a.deadline <= ev.date) no('The deadline has to be after today.'); l.terms = { amount: a.amount, deadline: a.deadline, recipient: why(a.recipient, 'Who is the letter to?') }; return `Set the demand on ${l.id} to ${usd(a.amount)}, open through ${a.deadline}`; },
  'let.submit'(s, a) { const l = openL(s, a.id), x = letter(s, l.id), b = x.block.filter(y => !/demand amount/.test(y)); if (b.length) no(`${l.id} is not ready for the attorney: ${b.join(', ')}.`); l.status = 'submitted'; return `Sent ${l.id} to the attorney for review`; },
  'let.return'(s, a) { const l = needL(s, a.id); if (l.status !== 'submitted') no(`${l.id} is ${l.status}, so there is nothing to return.`); l.status = 'returned'; l.returned = why(a.note, 'What needs to change?'); return `Returned ${l.id}: ${l.returned}`; },
  'let.approve'(s, a, ev) { const l = needL(s, a.id), x = letter(s, l.id); if (l.status !== 'submitted') no(l.status === 'approved' ? `${l.id} is already approved.` : `${l.id} has to be sent for review first.`); if (x.block.length) no(`${l.id} cannot be approved: ${x.block.join(', ')}.`); if (l.terms.deadline <= ev.date) no('The response deadline has passed. Set a new one.'); l.status = 'approved'; l.approved = { by: ev.role, date: ev.date }; l.template = structuredClone(s.templates.demand); return `Approved demand letter ${l.id} at ${usd(l.terms.amount)}`; },
  'disc.set'(s, a, ev) { needM(s, a.matter); if (!checklist(s, a.matter).some(x => x.label === a.label)) no('That is not on the checklist.'); if (!['open', 'requested', 'received', 'none'].includes(a.status)) no('Choose a status.'); const note = String(a.note || '').trim().slice(0, 300); if (a.status === 'none' && !note) no('Why does this not apply?'); (s.disc[a.matter] ??= {})[a.label] = { status: a.status, note, date: ev.date }; return `Marked "${a.label}" on ${a.matter} as ${{ open: 'not started', requested: 'requested', received: 'received', none: 'not applicable' }[a.status]}`; },
  'tpl.edit'(s, a) { const t = (Object.hasOwn(s.templates, String(a.id)) && s.templates[a.id]) || no('Which template?'), text = String(a.text || '').replace(/\r/g, '').trim().slice(0, 12000), f = [...text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map(m => m[1]); const bad = f.find(x => !L.FIELDS[t.id].includes(x)); if (bad != null) no(`{{${bad}}} is not a field FirmOps can fill in.`); const miss = t.need.filter(x => !f.includes(x)); if (miss.length) no(`This template has to keep ${miss.map(x => `{{${x}}}`).join(', ')}.`); if (text === t.text) no('There is nothing to change.'); t.text = text; t.version++; return `Changed the ${t.name.toLowerCase()} template. It is now version ${t.version}`; },
  'file.email'(s, a, ev) {
    if (!s.released[a.id]) no('That document has to pass the privacy check and be released before it is emailed.'); const to = addresses(a.to); if (!to.length) no('Who does it go to?'); if (!['sent', 'draft'].includes(a.how)) no('Was it sent or saved as a draft?');
    s.emails.push({ id: a.id, to, how: a.how, date: ev.date }); return `${a.how === 'sent' ? 'Emailed' : 'Saved a Gmail draft of'} ${a.id} to ${to.join(', ')}`;
  },
  'file.release'(s, a, ev) { const f = fileOf(s, String(a.id)) || no('Which document?'); if (f.status !== 'approved') no(`${a.id} has to be approved before it can leave FirmOps.`); if (a.checked !== true) no('Confirm that you checked the document for private details.'); s.released[a.id] = { by: ev.role, date: ev.date }; return `Released ${a.id} after a privacy check`; },
  'doc.add'(s, a) {
    needM(s, a.matter); notClosed(s, a.matter); const name = why(a.name, 'What is this record called?').slice(0, 100), pages = (Array.isArray(a.pages) ? a.pages : []).map(p => String(p).replace(/\r/g, ''));
    if (!pages.some(p => p.trim())) no('There is no readable text in that record. A scanned file needs text recognition first.'); if (pages.length > 80 || pages.join('').length > 180000) no('That record is too long for this prototype. The limit is 80 pages or about 180,000 characters.');
    const id = 'D-' + (++s.n.doc); s.docs[id] = { id, matter: a.matter, name, pages, type: null, provider: '' }; return `Added ${id}, ${name}, ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}, to ${a.matter}`;
  },
  'doc.classify'(s, a) {
    if (!Array.isArray(a.items) || !a.items.length) no('There is nothing to classify.');
    for (const x of a.items) { const d = needD(s, x.id); if (!L.TYPES[x.type]) no(`Choose a type for ${d.id}.`); d.type = x.type; d.provider = String(x.provider || '').trim().slice(0, 80); if (!d.provider && !['police', 'other'].includes(d.type)) no(`Who is the provider for ${d.id}?`); }
    return `Classified ${a.items.map(x => `${x.id} as ${L.TYPES[x.type].toLowerCase()}`).join(', ')}`;
  },
  'ctx.edit'(s, a) {
    needM(s, a.matter); if (a.incident && !L.valid(a.incident)) no('The incident date is not valid.'); const t = (v, n) => String(v || '').trim().slice(0, n);
    s.matters[a.matter].ctx = { jurisdiction: t(a.jurisdiction, 80), caseType: t(a.caseType, 80), incident: a.incident || '', facts: t(a.facts, 1500), providers: [...new Set((Array.isArray(a.providers) ? a.providers : []).map(x => t(x, 80)).filter(Boolean))].slice(0, 40) };
    return `Updated the case context for ${a.matter}`;
  },
  'pb.edit'(s, a) {
    const p = (Object.hasOwn(s.playbooks, String(a.id)) && s.playbooks[a.id]) || no('Which playbook?'), old = JSON.stringify(p);
    if (p.id === 'chronology') { if (!(Number.isInteger(a.gapDays) && a.gapDays >= 1 && a.gapDays <= 365)) no('The treatment gap has to be 1 to 365 days.'); const ty = (a.types || []).filter(x => L.TYPES[x]); if (!ty.length) no('Choose at least one record type to read.'); p.gapDays = a.gapDays; p.types = ty; p.text = why(a.text, 'The playbook needs instructions.').slice(0, 400) && String(a.text).trim().slice(0, 3000); }
    else if (p.id === 'redaction') p.hide = [...Object.keys(L.HIDE).filter(k => (a.hide || []).includes(k)), ...[...new Set((Array.isArray(a.terms) ? a.terms : []).map(x => String(x).trim().slice(0, 80)).filter(x => x.length > 1))].slice(0, 100).map(x => 'term:' + x)];
    else if (p.id === 'discovery') { const it = (Array.isArray(a.items) ? a.items : []).map(x => String(x).trim().slice(0, 160)).filter(Boolean); if (!it.length) no('The checklist needs at least one item.'); const bad = it.flatMap(x => (x.split('|')[1] || '').split(',').map(y => y.trim()).filter(Boolean)).find(x => !Object.hasOwn(L.TYPES, x)); if (bad) no(`"${bad}" is not a record type. Use ${Object.keys(L.TYPES).join(', ')}.`); p.items = [...new Set(it)].slice(0, 80); }
    else { p.text = why(a.text, 'The playbook needs instructions.') && String(a.text).trim().slice(0, 3000); if (p.id === 'demand') p.needBills = a.needBills !== false; }
    if (JSON.stringify(p) === old) no('There is nothing to change.'); p.version++; return `Changed the ${p.name} playbook. It is now version ${p.version}` + (p.id === 'redaction' ? `, hiding ${p.hide.filter(k => L.HIDE[k]).length} of ${Object.keys(L.HIDE).length} kinds of detail and ${p.hide.filter(k => !L.HIDE[k]).length} extra terms` : '');
  },
  'chron.start'(s, a) {
    needM(s, a.matter); notClosed(s, a.matter); const p = s.playbooks.chronology, docs = [...new Set(a.docs || [])].map(id => { const d = needD(s, id); if (d.matter !== a.matter) no(`${id} belongs to another matter.`); if (!p.types.includes(d.type)) no(`${id} is not a record type this playbook reads.`); return id; });
    if (!docs.length) no('There are no classified records to read yet.'); const cur = Object.values(s.chrons).find(w => w.matter === a.matter && ['working', 'returned', 'submitted'].includes(w.status)); if (cur) no(`${cur.id} is already in progress on ${a.matter}.`);
    const facts = (Array.isArray(a.facts) ? a.facts : []).slice(0, 600).map(cleanFact).filter(f => f.summary).map((f, i) => ({ n: i + 1, ...f, from: 'draft' }));
    const id = 'W-' + (++s.n.ch); s.chrons[id] = { id, matter: a.matter, docs, facts, gaps: {}, status: 'working', playbook: p.version, gapDays: p.gapDays, via: a.via === 'ai' ? 'ai' : 'plain', checked: false, unread: (Array.isArray(a.unread) ? a.unread : []).filter(u => docs.includes(u.doc)) };
    const c = chron(s, id); return `Drafted chronology ${id} for ${a.matter}: ${facts.length} entries from ${docs.length} records, ${c.bad.length} needing attention`;
  },
  'chron.more'(s, a) {
    const w = openW(s, a.id); let n = Math.max(0, ...w.facts.map(f => f.n)); const add = (Array.isArray(a.facts) ? a.facts : []).slice(0, 600).map(cleanFact).filter(f => f.summary && w.docs.includes(f.doc)); for (const f of add) w.facts.push({ n: ++n, ...f, from: 'draft' });
    w.unread = (Array.isArray(a.unread) ? a.unread : []).filter(u => w.docs.includes(u.doc)); w.checked = false; return `Read more pages for ${w.id}: ${add.length} entries added`;
  },
  'chron.review'(s, a) {
    const w = openW(s, a.id); let n = 0; for (const v of Array.isArray(a.flags) ? a.flags : []) { const f = w.facts.find(x => x.n === v.n); if (f && v.why) { f.flag = String(v.why).slice(0, 240); f.cleared = null; n++; } }
    w.checked = true; return `Ran the second check on ${w.id}: ${n} ${n === 1 ? 'entry' : 'entries'} flagged`;
  },
  'chron.fact'(s, a, ev) {
    const w = openW(s, a.id);
    if (a.drop) { const f = w.facts.find(x => x.n === a.n && !x.dropped) || no('That entry is not in this chronology.'); f.dropped = why(a.note, 'Why is this entry being removed?'); return `Removed entry ${f.n} from ${w.id}: ${f.dropped}`; }
    const x = cleanFact(a.fact); if (!x.summary) no('What does the entry say?'); const d = s.docs[x.doc]; if (!d || d.matter !== w.matter) no('Choose a record from this matter.');
    const p = L.problems(x, d, s.playbooks.redaction.hide, [s.clients[s.matters[w.matter].client].name]).filter(y => y.hard); if (p.length) no(p[0].text);
    if (!w.docs.includes(x.doc)) w.docs.push(x.doc);
    if (a.n) { const f = w.facts.find(y => y.n === a.n && !y.dropped) || no('That entry is not in this chronology.'); Object.assign(f, x, { flag: null, cleared: null, edited: ev.role }); return `Edited entry ${f.n} in ${w.id}`; }
    const n = Math.max(0, ...w.facts.map(y => y.n)) + 1; w.facts.push({ n, ...x, from: 'person', edited: ev.role }); return `Added entry ${n} to ${w.id}, cited to ${x.doc} page ${x.page}`;
  },
  'chron.clear'(s, a, ev) {
    const w = needW(s, a.id); if (w.status === 'approved') no(`${w.id} is approved.`); const f = chron(s, w.id).facts.find(x => x.n === a.n) || no('That entry is not in this chronology.');
    if (!f.problems.length) no('That entry has nothing to clear.'); if (f.problems.some(p => p.hard)) no(`This cannot be cleared: ${f.problems.find(p => p.hard).text} Correct the citation or remove the entry.`);
    w.facts.find(x => x.n === a.n).cleared = { note: why(a.note, 'Why is this entry acceptable?'), by: ev.role }; return `Cleared entry ${a.n} in ${w.id}: ${String(a.note).trim()}`;
  },
  'chron.gap'(s, a, ev) {
    const w = openW(s, a.id), g = chron(s, w.id).gaps.find(x => x.key === a.key) || no('That alert is no longer open.');
    w.gaps[g.key] = { note: why(a.note, 'What is the answer to this alert?'), by: ev.role, date: ev.date }; return `Answered an alert on ${w.id}: ${g.text} ${w.gaps[g.key].note}`;
  },
  'chron.submit'(s, a) { const w = openW(s, a.id), c = chron(s, w.id); if (c.block.length) no(`${w.id} is not ready for the attorney: ${c.block.join(', ')}.`); w.status = 'submitted'; return `Sent ${w.id} to the attorney for review`; },
  'chron.return'(s, a) { const w = needW(s, a.id); if (w.status !== 'submitted') no(`${w.id} is ${w.status}, so there is nothing to return.`); w.status = 'returned'; w.returned = why(a.note, 'What needs to change?'); return `Returned ${w.id}: ${w.returned}`; },
  'chron.approve'(s, a, ev) {
    const w = needW(s, a.id), c = chron(s, w.id); if (w.status !== 'submitted') no(w.status === 'approved' ? `${w.id} is already approved.` : `${w.id} has to be sent for review first.`); if (c.block.length) no(`${w.id} changed since it was sent: ${c.block.join(', ')}. Return it to be fixed.`);
    w.status = 'approved'; w.approved = { by: ev.role, date: ev.date }; w.locked = Object.values(s.docs).filter(d => d.matter === w.matter).map(d => d.id); return `Approved chronology ${w.id}, ${c.facts.length} entries, each tied to a record and page`;
  },
  'matter.discount'(s, a) {
    needM(s, a.matter); const t = cleanTerms(a), old = s.matters[a.matter].discount;
    if (JSON.stringify(old || { billing: { kind: 'none', basis: t.billing.basis, method: t.billing.method, since: null, tiers: [] }, collection: [] }) === JSON.stringify(t)) no('Those are already the discount terms on this matter.');
    s.matters[a.matter].discount = t; const say = sayTerms(t);
    return say.length ? `Set discounts on ${a.matter}: ${say.join('; ')}` : `Removed discounts from ${a.matter}`;
  },
  'firm.start'(s, a, ev) {
    if (!s.firm.sample) no('Your firm is already set up. Type reset to erase it and return to the sample.');
    const name = why(a.name, 'What is the firm called?').slice(0, 80), cash = a.cash || 0; if (!Number.isSafeInteger(cash) || cash < 0) no('Opening cash cannot be below $0.00.');
    for (const k in s) delete s[k];
    Object.assign(s, blank(), { firm: { name, sample: false }, clients: {}, matters: {}, tks: {}, bank: { date: ev.date, balance: 0 } }); s.n.inv = 1000;
    DO['tk.add'](s, { name: a.tkName, title: a.tkTitle, rate: a.tkRate });
    if (cash) post(s, ev, 'Opening balance', [[1010, cash, 0], [3000, 0, cash]]);
    return `Started ${name}, with ${usd(cash)} in operating cash and ${Object.values(s.tks)[0].name} as the first timekeeper`;
  },
  // Brings a firm over from its old system. All or nothing, and only while nobody has recorded work yet.
  'firm.import'(s, a, ev) {
    const why = canImport(s); if (why) no(why); if (!isDate(a.date) || a.date > ev.date) no('The cutover date has to be today or earlier.');
    const c = I.check(a, ACCOUNTS); if (c.problems.length) { const p = c.problems[0]; no(`The files have ${c.problems.length} ${c.problems.length > 1 ? 'problems' : 'problem'} to fix. First: ${p.file}${p.row ? ' row ' + p.row : ''}: ${p.text}`); }
    const off = c.ties.find(t => t.off); if (off) no(`${off.what} do not agree. They are ${usd(Math.abs(off.off))} apart.`);
    const r = k => a.rows[k] || [], low = v => String(v).toLowerCase(), tk = {}, cl = {}, mt = {}, keep = { name: s.firm.name, playbooks: s.playbooks, templates: s.templates, audit: s.audit };
    for (const k in s) delete s[k]; Object.assign(s, blank(), { firm: { name: keep.name, sample: false, imported: { date: a.date, on: ev.date } }, playbooks: keep.playbooks, templates: keep.templates, audit: keep.audit, clients: {}, matters: {}, tks: {} });
    for (const x of r('timekeepers')) { DO['tk.add'](s, { name: x.name, title: x.title || 'Associate', rate: x.rate }); const id = Object.keys(s.tks).at(-1); tk[low(x.code)] = id; if (x.login) s.tks[id].login = low(x.login); }
    for (const x of r('clients')) { const code = String(x.code).toUpperCase(), k = /^[A-Z]{3}$/.test(code) && !s.clients[code] ? code : newCode(s, x.name); cl[low(x.code)] = k; s.clients[k] = { name: x.name, contact: x.contact || '', rateCap: x.rate_cap || DEFAULTS.rateCap, minNarr: x.min_narrative || DEFAULTS.minNarr, costCap: x.cost_cap || DEFAULTS.costCap, threshold: x.approval_threshold || DEFAULTS.threshold, ...(low(x.code) === low(k) ? {} : { ref: String(x.code) }) }; }
    const seq = {}; for (const x of r('matters')) { const k = cl[low(x.client)], id = k + '-' + String(seq[k] = (seq[k] || 0) + 1).padStart(3, '0'); mt[low(x.number)] = id; s.matters[id] = { client: k, name: x.name, words: x.practice || '', adverse: String(x.adverse || '').split(';').map(y => y.trim()).filter(Boolean).slice(0, 20), lead: tk[low(x.lead)], practice: x.practice || '', opened: x.opened || a.date, retainer: 0, funded: true, letter: null, ref: String(x.number) }; }
    for (const x of r('invoices')) s.inv[x.invoice] = { n: x.invoice, matter: mt[low(x.matter)], through: x.date, status: 'posted', lines: [], opening: { fees: x.fees, costs: x.costs }, paid: x.paid, date: x.date, drafted: x.date, coll: [] };
    s.n.inv = Math.max(1000, ...r('invoices').map(x => x.invoice));
    for (const x of r('time')) { const id = 'T' + (++s.n.t); s.time[id] = { id, matter: mt[low(x.matter)], tk: tk[low(x.timekeeper)], date: x.date, hours: x.hours, rate: x.rate, narrative: x.narrative, task: String(x.task || '').toUpperCase(), act: String(x.activity || '').toUpperCase(), inv: null }; }
    for (const x of r('costs')) { const id = 'C' + (++s.n.c); s.cost[id] = { id, matter: mt[low(x.matter)], date: x.date, amount: x.amount, bill: x.amount, narrative: x.description, code: String(x.code || '').toUpperCase(), inv: null }; }
    for (const x of r('bills')) { const id = 'B-' + (++s.n.bill); s.bills[id] = { id, vendor: x.vendor, number: String(x.number), date: x.date, due: x.due, amount: x.amount, matter: null, acct: 5130, desc: x.description, status: 'approved', by: ev.role, opening: true }; }
    post(s, { ...ev, date: a.date }, 'Opening balance', r('ledger').map(x => [+x.account, x.debit, x.credit]));
    r('trust').forEach((x, i) => s.trustTx.push({ je: 'OB-' + (i + 1), date: x.date || a.date, matter: mt[low(x.matter)], amount: x.amount, desc: x.description || 'Opening balance', cleared: !/^n/i.test(x.cleared || '') }));
    s.bank = { date: a.date, balance: s.trustTx.reduce((t, x) => t + (x.cleared ? x.amount : 0), 0) }; if (s.bank.balance < 0) no('The cleared trust items add up to less than zero, so the bank balance cannot be right.'); if (!trustRec(s).ok) no('Trust does not agree after the import.');
    const n = c.counts, say = (v, w) => v ? `${v} ${v > 1 ? w + 's' : w}` : ''; return `Imported ${keep.name} as of ${a.date}: ${[say(n.clients, 'client'), say(n.matters, 'matter'), say(n.timekeepers, 'timekeeper'), n.invoices && `${say(n.invoices, 'open invoice')} for ${usd(c.totals.ar)}`, n.trust && `${usd(c.totals.tr)} in trust`, n.time && `${usd(c.totals.wt)} of unbilled time`].filter(Boolean).join(', ')}. Every balance agrees with the opening trial balance`;
  },
  'tk.add'(s, a) {
    const name = why(a.name, 'What is the timekeeper\'s name?').slice(0, 80); if (!/[a-z]/i.test(name)) no('The name needs at least one letter.');
    if (Object.values(s.tks).some(t => norm(t.name) === norm(name))) no(`${name} is already a timekeeper.`);
    if (!(Number.isSafeInteger(a.rate) && a.rate > 0)) no('What is their standard hourly rate?');
    const w = name.toUpperCase().match(/[A-Z]+/g), first = w[0][0] + (w.length > 1 ? w.at(-1)[0] : w[0][1] || 'X'); let id = first; for (let n = 2; Object.hasOwn(s.tks, id); n++) id = first + n;
    s.tks[id] = { name, title: String(a.title || 'Associate').slice(0, 40), rate: a.rate }; return `Added ${name}, ${s.tks[id].title.toLowerCase()}, at ${usd(a.rate)} an hour`;
  },
  'tk.edit'(s, a) {
    const t = (Object.hasOwn(s.tks, a.tk) && s.tks[a.tk]) || no('Which timekeeper?'), out = [];
    if (a.rate != null && a.rate !== t.rate) { if (!(Number.isSafeInteger(a.rate) && a.rate > 0)) no('The rate has to be more than $0.00.'); out.push(`rate ${usd(t.rate)} to ${usd(a.rate)}`); t.rate = a.rate; }
    if (a.title && a.title !== t.title) { t.title = String(a.title).slice(0, 40); out.push('title to ' + t.title); }
    if (a.login != null) { const e = addresses(a.login)[0] || ''; if (e.toLowerCase() !== (t.login || '')) { if (e && Object.values(s.tks).some(x => x !== t && x.login === e.toLowerCase())) no('That login is already linked to another timekeeper.'); t.login = e.toLowerCase(); out.push(e ? 'login linked' : 'login unlinked'); } }
    if (a.active != null && !!a.active === !!t.inactive) { if (!a.active && Object.values(s.tks).filter(x => !x.inactive).length < 2) no('The firm needs at least one active timekeeper.'); t.inactive = !a.active; out.push(a.active ? 'now active' : 'now inactive'); }
    if (!out.length) no('There is nothing to change.'); return `Changed ${t.name}: ${out.join(', ')}. Time already logged keeps its rate`;
  },
  'client.edit'(s, a) {
    const c = (Object.hasOwn(s.clients, a.client) && s.clients[a.client]) || no('Which client?'), out = [];
    for (const [k, l] of [['rateCap', 'rate cap'], ['minNarr', 'shortest narrative'], ['costCap', 'cost cap'], ['threshold', 'partner approval threshold']]) if (a[k] != null && a[k] !== c[k]) { if (!(Number.isSafeInteger(a[k]) && a[k] > 0)) no(`The ${l} has to be above zero.`); const f = v => k === 'minNarr' ? v + ' characters' : usd(v); out.push(`${l} ${f(c[k])} to ${f(a[k])}`); c[k] = a[k]; }
    if (a.contact != null && String(a.contact).trim() !== (c.contact || '')) { c.contact = String(a.contact).trim().slice(0, 120); out.push('contact updated'); }
    if (!out.length) no('There is nothing to change.'); return `Changed ${c.name}: ${out.join(', ')}. Drafts are rechecked against the new rules`;
  },
  'matter.close'(s, a, ev) {
    needM(s, a.matter); notClosed(s, a.matter); const m = a.matter, left = [], b = trustBal(s, m), iv = Object.values(s.inv).filter(i => i.matter === m), ar = iv.reduce((x, i) => x + invoice(s, i.n).balance, 0);
    if ([...Object.values(s.time), ...Object.values(s.cost)].some(l => l.matter === m && !l.inv)) left.push('unbilled time or costs');
    if (iv.some(i => ['draft', 'approved'].includes(i.status))) left.push('an invoice in progress');
    if (ar) left.push(`${usd(ar)} outstanding on invoices`); if (b) left.push(`${usd(b)} in trust`);
    if (Object.values(s.bills).some(x => x.matter === m && x.status === 'entered')) left.push('a vendor bill waiting for approval');
    if (left.length) no(`${m} cannot close yet. It still has ${left.length > 1 ? left.slice(0, -1).join(', ') + ' and ' + left.at(-1) : left[0]}.`);
    s.matters[m].closed = ev.date; return `Closed matter ${m}` + (String(a.note || '').trim() ? ': ' + String(a.note).trim().slice(0, 300) : '');
  },
  'matter.reopen'(s, a) {
    needM(s, a.matter); if (!s.matters[a.matter].closed) no(`${a.matter} is already open.`); const n = why(a.note, 'Why is it being reopened?');
    delete s.matters[a.matter].closed; return `Reopened matter ${a.matter}: ${n}`;
  },
  'inv.courtesy'(s, a) {
    const i = need(s, a.inv); if (i.status !== 'draft') no(`Invoice ${i.n} is ${i.status}. A courtesy discount goes on a draft. Use a write-off on a posted invoice.`);
    if (!a.pct && !a.amount) { if (!i.courtesy) no('Enter a percentage or an amount.'); delete s.inv[i.n].courtesy; return `Removed the courtesy discount from invoice ${i.n}`; }
    if (a.pct && a.amount) no('Use a percentage or an amount, not both.');
    if (a.pct && !(a.pct > 0 && a.pct <= 100 && Math.abs(a.pct * 100 - Math.round(a.pct * 100)) < 1e-6)) no('The percentage has to be from 0.01 to 100.');
    if (a.amount) amt(a.amount); const r = why(a.reason, 'A courtesy discount needs a reason.'), left = i.fees - i.disc.amount;
    if (a.amount > left) no(`Only ${usd(left)} of fees are left to discount on invoice ${i.n}.`);
    s.inv[i.n].courtesy = a.pct ? { pct: a.pct, reason: r } : { amount: a.amount, reason: r }; const c = invoice(s, i.n).cour; if (!c) no('There are no fees left to discount.');
    return `Took ${usd(c)} off invoice ${i.n} as a courtesy: ${r}`;
  },
  'ar.writeoff'(s, a, ev) {
    const i = need(s, a.inv); if (i.status !== 'posted') no(`Invoice ${i.n} is ${i.status}, so there is nothing to write off.`); amt(a.amount); if (a.amount > i.balance) no(`Invoice ${i.n} only has ${usd(i.balance)} outstanding.`);
    const r = why(a.reason, 'A write-off needs a reason.');
    post(s, ev, `Write-off on invoice ${i.n}: ${r}`, [[5300, a.amount, 0], [1200, 0, a.amount]], 'wo:' + i.n); s.inv[i.n].woff = (s.inv[i.n].woff || 0) + a.amount; settle(s, i.n, a.amount);
    return `Wrote off ${usd(a.amount)} on invoice ${i.n}: ${r}`;
  },
  'ar.note'(s, a, ev) {
    const i = need(s, a.inv); if (!['posted', 'paid'].includes(i.status)) no(`Invoice ${i.n} is ${i.status}. Collection notes go on posted invoices.`); const text = why(a.text, 'What should the note say?');
    if (a.follow && (!isDate(a.follow) || a.follow < ev.date)) no('The follow-up date has to be today or later.');
    s.notes.push({ inv: i.n, date: ev.date, role: ev.role, text, follow: a.follow || null }); return `Added a collection note to invoice ${i.n}` + (a.follow ? `, follow up ${a.follow}` : '');
  },
  'bank.statement'(s, a, ev) {
    if (!isDate(a.date) || a.date > ev.date) no('The statement date has to be today or earlier.'); if (a.date < s.bank.date) no(`The last statement was ${s.bank.date}. This one cannot be earlier.`);
    if (!Number.isSafeInteger(a.balance) || a.balance < 0) no('What is the ending balance on the statement?');
    const items = [...new Set(Array.isArray(a.items) ? a.items : [])].map(id => s.trustTx.find(t => t.je === id && !t.cleared) || no(`${id} is not waiting to clear.`));
    const late = items.find(t => t.date > a.date); if (late) no(`${late.je} is dated after the statement, so it cannot have cleared yet.`);
    const sum = s.bank.balance + items.reduce((x, t) => x + t.amount, 0), off = a.balance - sum;
    if (off) no(`The statement is off by ${usd(off)}. The last balance plus the items marked cleared comes to ${usd(sum)}.`);
    if (!items.length && a.date === s.bank.date) no('Nothing has changed since the last statement.');
    for (const t of items) t.cleared = true; s.recs.push({ date: a.date, balance: a.balance, items: items.length, on: ev.date, role: ev.role }); s.bank = { date: a.date, balance: a.balance };
    return `Reconciled the ${a.date} trust statement at ${usd(a.balance)}, ${items.length} ${items.length === 1 ? 'item' : 'items'} cleared`;
  },
  'ap.bill'(s, a, ev) {
    const vendor = why(a.vendor, 'Who is the bill from?').slice(0, 80), number = why(a.number, 'What is the vendor\'s invoice number?').slice(0, 40); amt(a.amount);
    if (!isDate(a.date) || a.date > ev.date) no('The bill date has to be today or earlier.'); if (!isDate(a.due) || a.due < a.date) no('The due date has to be on or after the bill date.');
    const dup = Object.values(s.bills).find(b => b.status !== 'rejected' && norm(b.vendor) === norm(vendor) && b.number.toLowerCase() === number.toLowerCase()); if (dup) no(`${dup.vendor} invoice ${dup.number} was already entered as ${dup.id}.`);
    const m = Object.hasOwn(s.matters, String(a.charge)) ? a.charge : null; if (m) isOpen(s, m); else if (!EXPENSE.includes(+a.charge)) no('Choose an expense account or the matter to charge.');
    const id = 'B-' + (++s.n.bill); s.bills[id] = { id, vendor, number, date: a.date, due: a.due, amount: a.amount, matter: m, acct: m ? 1300 : +a.charge, desc: why(a.desc, 'What is the bill for?').slice(0, 300), status: 'entered', by: ev.role };
    return `Entered bill ${id} from ${vendor} for ${usd(a.amount)}, due ${a.due}`;
  },
  'ap.approve'(s, a, ev) {
    const b = needB(s, a.bill); if (b.status !== 'entered') no(`Bill ${b.id} is already ${b.status}.`);
    if (b.matter) { isOpen(s, b.matter); const c = 'C' + (++s.n.c); s.cost[c] = { id: c, matter: b.matter, date: b.date, amount: b.amount, bill: b.amount, narrative: `${b.vendor}: ${b.desc}`.slice(0, 300), code: '', inv: null }; b.cost = c; }
    post(s, ev, `Bill ${b.id}, ${b.vendor} ${b.number}`, [[b.acct, b.amount, 0], [2000, 0, b.amount]], 'bill:' + b.id); b.status = 'approved';
    return `Approved bill ${b.id} from ${b.vendor} for ${usd(b.amount)}` + (b.cost ? `. It is now cost ${b.cost} on ${b.matter}` : '') + (b.by === ev.role ? '. The same person entered and approved it' : '');
  },
  'ap.reject'(s, a) { const b = needB(s, a.bill); if (b.status !== 'entered') no(`Bill ${b.id} is already ${b.status}.`); const n = why(a.note, 'Why is it being rejected?'); b.status = 'rejected'; b.note = n; return `Rejected bill ${b.id}: ${n}`; },
  'ap.pay'(s, a, ev) {
    const b = needB(s, a.bill); if (b.status !== 'approved') no(b.status === 'entered' ? `Bill ${b.id} has to be approved before it can be paid.` : `Bill ${b.id} is already ${b.status}.`);
    post(s, ev, `Payment of ${b.id}, ${b.vendor}`, [[2000, b.amount, 0], [1010, 0, b.amount]], 'bpay:' + b.id); b.status = 'paid'; return `Paid bill ${b.id}, ${usd(b.amount)} to ${b.vendor}`;
  },
  'intake.request'(s, a, ev) {
    const txt = (v, n) => String(v || '').trim().slice(0, n), name = txt(a.name, 80), matter = txt(a.matter, 100);
    const adverse = [...new Set((Array.isArray(a.adverse) ? a.adverse : []).map(x => txt(x, 80)).filter(Boolean))].slice(0, 20);
    if (a.client ? !Object.hasOwn(s.clients, a.client) : !name) no(a.client ? 'I could not find that client.' : 'What is the new client\'s name?');
    if (!a.client && !/[a-z]/i.test(name)) no('The client name needs at least one letter.');
    if (!matter) no('What is the matter called?');
    if (!s.tks[a.lead]) no('Who is the lead timekeeper?');
    const dup = !a.client && Object.values(s.clients).find(c => norm(c.name) === norm(name)); if (dup) no(`${dup.name} is already a client. Choose it from the client list instead.`);
    if (a.client && Object.values(s.matters).some(m => m.client === a.client && norm(m.name) === norm(matter))) no(`${s.clients[a.client].name} already has a matter called ${matter}.`);
    const caps = { ...DEFAULTS, ...(a.caps || {}) };
    if (!a.client) for (const k in DEFAULTS) if (!(Number.isSafeInteger(caps[k]) && caps[k] > 0)) no('Each billing guideline has to be a whole number above zero.');
    const id = 'IN-' + (++s.n.in);
    s.intake[id] = { id, client: a.client || null, name: a.client ? '' : name, contact: txt(a.contact, 120), matter, practice: txt(a.practice, 60), adverse, lead: a.lead, caps: { rateCap: caps.rateCap, minNarr: caps.minNarr, costCap: caps.costCap, threshold: caps.threshold }, needCredit: !!a.needCredit, credit: null, retainer: a.retainer ? amt(a.retainer) : 0, letter: null, status: 'review', date: ev.date, by: ev.role };
    const h = intakeHits(s, s.intake[id]).length;
    return `Submitted intake ${id}: ${matter} for ${a.client ? s.clients[a.client].name : name}. Conflict check found ${h || 'no'} possible ${h === 1 ? 'match' : 'matches'}`;
  },
  'intake.update'(s, a, ev) {
    const i = needIn(s, a.id), out = [], u = {}; if (i.status !== 'review') no(`${i.id} was already ${i.status}.`);
    const boss = () => ['partner', 'admin'].includes(ev.role) || no('Only the billing partner can change what a matter requires.'), why = String(a.note || '').trim().slice(0, 300);
    if (a.letter) { const by = String(a.letter.by || '').trim().slice(0, 100); if (!by) no('Who signed the engagement letter?'); if (!isDate(a.letter.date) || a.letter.date > ev.date) no('The signing date has to be today or earlier.'); u.letter = { by, date: a.letter.date }; out.push(`engagement letter signed by ${by} on ${a.letter.date}`); }
    if (a.credit) { if (!['passed', 'failed'].includes(a.credit)) no('A credit check either passed or did not pass.'); if (!i.needCredit) no(`${i.id} does not require a credit check.`); u.credit = a.credit; out.push(`credit check ${a.credit === 'passed' ? 'passed' : 'did not pass'}`); }
    if (a.needCredit != null && !!a.needCredit !== i.needCredit) { boss(); if (!a.needCredit && !why) no('Give a reason for waiving the credit check.'); u.needCredit = !!a.needCredit; if (a.needCredit) u.credit = null; out.push(a.needCredit ? 'credit check now required' : `credit check waived: ${why}`); }
    if (a.retainer != null && a.retainer !== i.retainer) { boss(); if (a.retainer !== 0) amt(a.retainer); else if (!why) no('Give a reason for waiving the retainer.'); u.retainer = a.retainer; out.push(a.retainer ? `retainer set to ${usd(a.retainer)}` : `retainer waived: ${why}`); }
    if (!out.length) no('There is nothing to change.');
    Object.assign(i, u); return `Updated intake ${i.id}: ${out.join('; ')}`;
  },
  'intake.approve'(s, a, ev) {
    const i = needIn(s, a.id); if (i.status !== 'review') no(`${i.id} was already ${i.status}.`);
    const gaps = intakeNeeds(i); if (gaps.length && !(ev.saved && !(ev.rules >= 2))) no(`${i.id} cannot open yet. It still needs ${gaps.join(' and ')}.`);
    const h = intakeHits(s, i), note = String(a.note || '').trim().slice(0, 500);
    if (h.length && note.length < 10) no(`The conflict check found ${h.length} possible ${h.length === 1 ? 'match' : 'matches'}. Explain why it is cleared before opening the matter.`);
    const dup = !i.client && Object.keys(s.clients).find(k => norm(s.clients[k].name) === norm(i.name)); if (dup) no(`${s.clients[dup].name} became a client after this request. Decline it and submit one for the existing client.`);
    if (i.client && Object.values(s.matters).some(m => m.client === i.client && norm(m.name) === norm(i.matter))) no(`${s.clients[i.client].name} already has a matter called ${i.matter}.`);
    let k = i.client; if (!k) { k = newCode(s, i.name); s.clients[k] = { name: i.name, contact: i.contact, ...i.caps }; }
    const n = Math.max(0, ...Object.keys(s.matters).filter(m => s.matters[m].client === k).map(m => +m.slice(4))) + 1, id = k + '-' + String(n).padStart(3, '0');
    s.matters[id] = { client: k, name: i.matter, words: i.practice, adverse: i.adverse, lead: i.lead, practice: i.practice, opened: ev.date, retainer: i.retainer || 0, funded: !i.retainer, letter: i.letter };
    Object.assign(i, { status: 'opened', opened: id, note, hits: h });
    return `Opened matter ${id}: ${i.matter} for ${s.clients[k].name}` + (h.length ? `. Conflicts cleared: ${note}` : '. No conflicts found') + (i.retainer ? `. Waiting on a ${usd(i.retainer)} retainer` : '');
  },
  'intake.decline'(s, a) {
    const i = needIn(s, a.id); if (i.status !== 'review') no(`${i.id} was already ${i.status}.`);
    const note = String(a.note || '').trim().slice(0, 500); if (!note) no('Give a reason for declining.');
    Object.assign(i, { status: 'declined', note, hits: intakeHits(s, i) }); return `Declined intake ${i.id}: ${note}`;
  },
  'open'(s, a, ev) { post(s, ev, 'Opening balance', [[1010, 25000000, 0], [3000, 0, 25000000]]); return 'Opening balance'; },
  'time.log'(s, a, ev) {
    needM(s, a.matter); isOpen(s, a.matter, ev.role); if (!s.tks[a.tk]) no('Which timekeeper is this for?');
    linked(s, ev); if (tkOf(s, ev.role, ev.email) && tkOf(s, ev.role, ev.email) !== a.tk) no('You can only log your own time.');
    if (!(a.hours > 0 && a.hours <= 24) || Math.abs(a.hours * 10 - Math.round(a.hours * 10)) > 1e-6) no('Hours must be in tenths, from 0.1 to 24.');
    if (!isDate(a.workDate)) no('That work date is not valid.');
    if (a.workDate > ev.date) no('Time cannot be logged for a future date.');
    const day = Object.values(s.time).filter(t => t.tk === a.tk && t.date === a.workDate).reduce((x, t) => x + t.hours, 0);
    if (day + a.hours > 24) no(`${s.tks[a.tk].name} would have more than 24 hours on ${a.workDate}.`);
    if (typeof a.narrative !== 'string' || !a.narrative.trim()) no('A time entry needs a narrative.');
    if (s.tks[a.tk].inactive) no(`${s.tks[a.tk].name} is inactive and cannot log time.`);
    const id = 'T' + (++s.n.t);
    s.time[id] = { id, matter: a.matter, tk: a.tk, date: a.workDate, hours: Math.round(a.hours * 10) / 10, rate: s.tks[a.tk].rate, narrative: a.narrative.trim().slice(0, 600), task: code(a.task, 'task'), act: code(a.act, 'activity'), inv: null };
    return `Logged ${id}: ${a.hours} h on ${a.matter} for ${s.tks[a.tk].name}`;
  },
  'cost.log'(s, a, ev) {
    needM(s, a.matter); isOpen(s, a.matter); amt(a.amount); if (!isDate(a.costDate) || a.costDate > ev.date) no('That cost date is not valid.');
    if (!String(a.desc || '').trim()) no('A cost needs a description.');
    const id = 'C' + (++s.n.c);
    s.cost[id] = { id, matter: a.matter, date: a.costDate, amount: a.amount, bill: a.amount, narrative: String(a.desc).trim().slice(0, 300), code: code(a.code, 'expense'), inv: null };
    post(s, ev, `${id} ${s.cost[id].narrative}`, [[1300, a.amount, 0], [1010, 0, a.amount]], id);
    return `Recorded cost ${id}: ${usd(a.amount)} on ${a.matter}`;
  },
  'line.edit'(s, a, ev) {
    if (!Array.isArray(a.edits) || !a.edits.length) no('There is nothing to change.');
    linked(s, ev); const me = tkOf(s, ev.role, ev.email), out = [], next = a.edits.map(e => {
      const l = line(s, e.id) || no(`There is no line ${e.id}.`);
      if (SELF.includes(ev.role) && ((me && l.tk !== me) || (l.inv && (!s.inv[l.inv] || s.inv[l.inv].status === 'draft')))) no('You can only edit your own time before it is on an invoice.');
      if (l.inv && s.inv[l.inv].status !== 'draft') no(`${l.id} is on invoice ${l.inv}, which is ${s.inv[l.inv].status}. Only draft invoices can be edited.`);
      const u = { ...l };
      if (e.rate != null) { if (l.id[0] !== 'T' || !(Number.isSafeInteger(e.rate) && e.rate > 0)) no('That rate is not valid.'); if (e.rate > s.tks[l.tk].rate) no(`${s.tks[l.tk].name}'s standard rate is ${usd(s.tks[l.tk].rate)}. A line cannot go above it.`); u.rate = e.rate; out.push(`${l.id} rate ${usd(l.rate)} to ${usd(e.rate)}`); }
      if (e.hours != null) { if (l.id[0] !== 'T' || !(e.hours > 0 && e.hours <= 24) || Math.abs(e.hours * 10 - Math.round(e.hours * 10)) > 1e-6) no('Hours must be in tenths, from 0.1 to 24.'); u.hours = Math.round(e.hours * 10) / 10; out.push(`${l.id} hours ${l.hours} to ${u.hours}`); }
      if (e.narrative != null) { if (!String(e.narrative).trim()) no('A narrative cannot be blank.'); u.narrative = String(e.narrative).trim().slice(0, 600); out.push(`${l.id} narrative changed from "${l.narrative}"`); }
      if (e.bill != null) { if (l.id[0] !== 'C' || !(Number.isSafeInteger(e.bill) && e.bill >= 0 && e.bill <= l.amount)) no('The billed amount must be between $0.00 and the original cost.'); u.bill = e.bill; out.push(`${l.id} billed ${usd(l.bill)} to ${usd(e.bill)}`); }
      for (const [k, w] of [['task', 'task'], ['act', 'activity'], ['code', 'expense']]) if (e[k] != null) { if ((l.id[0] === 'C') !== (k === 'code')) no(`${l.id} does not take ${w === 'expense' ? 'an' : 'a'} ${w} code.`); u[k] = code(e[k], w); out.push(`${l.id} ${w} code ${u[k] || 'cleared'}`); }
      return u;
    });
    if (!out.length) no('There is nothing to change.');
    for (const u of next) (u.id[0] === 'T' ? s.time : s.cost)[u.id] = u;
    return 'Edited ' + out.join('; ');
  },
  'inv.draft'(s, a, ev) {
    needM(s, a.matter); if (!isDate(a.through)) no('That cutoff date is not valid.');
    const open = Object.values(s.inv).find(i => i.matter === a.matter && (i.status === 'draft' || i.status === 'approved'));
    if (open) no(`${a.matter} already has invoice ${open.n} in ${open.status} status. Finish or discard that one first.`);
    const ls = [...Object.values(s.time), ...Object.values(s.cost)].filter(l => l.matter === a.matter && !l.inv && l.date <= a.through).sort((x, y) => x.id[0] === y.id[0] ? x.date.localeCompare(y.date) : x.id[0] === 'T' ? -1 : 1);
    if (!ls.length) no(`${a.matter} has no unbilled time or costs through ${a.through}.`);
    const n = ++s.n.inv;
    s.inv[n] = { n, matter: a.matter, through: a.through, status: 'draft', lines: ls.map(l => l.id), paid: 0, date: null, drafted: ev.date };
    for (const l of ls) l.inv = n;
    return `Drafted invoice ${n} for ${a.matter}, ${ls.length} lines`;
  },
  'inv.discard'(s, a) {
    const i = need(s, a.inv); if (i.status !== 'draft' && i.status !== 'approved') no(`Invoice ${i.n} is ${i.status}, so it cannot be discarded. A posted invoice has to be reversed.`);
    for (const l of i.lines) l.inv = null; s.inv[i.n].status = 'discarded'; s.inv[i.n].lines = [];
    return `Discarded draft ${i.n}. Its lines are unbilled again`;
  },
  'inv.approve'(s, a, ev) {
    const i = need(s, a.inv); if (i.status !== 'draft') no(`Invoice ${i.n} is ${i.status}, not draft.`);
    if (i.violations.length) no(`Invoice ${i.n} still has ${i.violations.length} guideline ${i.violations.length === 1 ? 'issue' : 'issues'} to fix.`);
    if (i.needsPartner && !['partner', 'admin'].includes(ev.role)) no(`${usd(i.total)} is over ${clientOf(s, i.matter).name}'s ${usd(clientOf(s, i.matter).threshold)} threshold, so the billing partner has to approve it.`);
    const terms = s.matters[i.matter].discount;
    // Terms and tiers are locked at approval, so later changes never move an approved invoice.
    const disc = billingDiscount(terms?.billing, volume(s, i, terms?.billing?.basis, ev.date.slice(0, 4), terms?.billing?.since), i.fees);
    Object.assign(s.inv[i.n], { status: 'approved', approvedBy: ev.role, approvedOn: ev.date, disc, coll: structuredClone(terms?.collection || []) });
    const z = invoice(s, i.n), total = z.total;
    if (z.needsPartner && !['partner', 'admin'].includes(ev.role)) no('This invoice is over the client\'s threshold, so the billing partner has to approve it.');
    return `Approved invoice ${i.n} at ${usd(total)}` + (disc.amount + z.cour ? ` after a ${usd(disc.amount + z.cour)} discount` : '');
  },
  'inv.post'(s, a, ev) {
    const i = need(s, a.inv); if (i.status !== 'approved') no(i.status === 'draft' ? `Invoice ${i.n} has to be approved before it can post.` : `Invoice ${i.n} is already ${i.status}.`);
    const id = post(s, ev, `Invoice ${i.n}, ${clientOf(s, i.matter).name}`, [[1200, i.total, 0], [4900, i.disc.amount + i.cour, 0], [5200, i.writeoff, 0], [4000, 0, i.fees], [1300, 0, i.costs + i.writeoff]], 'inv:' + i.n);
    Object.assign(s.inv[i.n], { status: 'posted', date: ev.date, je: id }); settle(s, i.n, 0);
    return `Posted invoice ${i.n} for ${usd(i.total)}` + (i.approvedBy === ev.role ? '. The same person approved and posted it' : '');
  },
  'pay.receive'(s, a, ev) {
    const i = need(s, a.inv); if (i.status !== 'posted') no(`Invoice ${i.n} is ${i.status}, so it cannot take a payment.`); amt(a.amount);
    if (a.amount > i.balance) no(`Invoice ${i.n} only has ${usd(i.balance)} outstanding.`);
    const d = checkPay(s, i.n, a.amount, ev.date);
    post(s, ev, `Payment on invoice ${i.n}`, [[1010, a.amount, 0], [4910, d, 0], [1200, 0, a.amount + d]], 'pay:' + i.n); settle(s, i.n, a.amount, d);
    return `Received ${usd(a.amount)} on invoice ${i.n}` + (d ? `, settled in full with a ${usd(d)} prompt payment discount` : '');
  },
  'pay.trust'(s, a, ev) {
    const i = need(s, a.inv); if (i.status !== 'posted') no(i.status === 'paid' ? `Invoice ${i.n} is already paid.` : `Invoice ${i.n} is ${i.status}. Trust money can only pay a posted invoice.`); amt(a.amount);
    const b = trustBal(s, i.matter);
    if (a.amount > b) no(`${i.matter} only has ${usd(b)} in trust. Paying ${usd(a.amount)} would use another client's money.`);
    if (a.amount > i.balance) no(`Invoice ${i.n} only has ${usd(i.balance)} outstanding. The rest has to stay in trust.`);
    const d = checkPay(s, i.n, a.amount, ev.date);
    const id = post(s, ev, `Trust applied to invoice ${i.n}`, [[2100, a.amount, 0], [1020, 0, a.amount], [1010, a.amount, 0], [4910, d, 0], [1200, 0, a.amount + d]], 'pay:' + i.n);
    s.trustTx.push({ je: id, date: ev.date, matter: i.matter, amount: -a.amount, desc: `Transfer for invoice ${i.n}`, cleared: false }); settle(s, i.n, a.amount, d);
    return `Paid ${usd(a.amount)} on invoice ${i.n} from ${i.matter} trust` + (d ? `, settled in full with a ${usd(d)} prompt payment discount` : '');
  },
  'trust.deposit'(s, a, ev) {
    needM(s, a.matter); notClosed(s, a.matter); amt(a.amount);
    const id = post(s, ev, `Trust deposit, ${a.matter}`, [[1020, a.amount, 0], [2100, 0, a.amount]]);
    s.trustTx.push({ je: id, date: ev.date, matter: a.matter, amount: a.amount, desc: a.memo || 'Deposit', cleared: !!(a.cleared && ev.seed) });
    const w = awaiting(s, a.matter), full = w && trustBal(s, a.matter) >= w; if (full) s.matters[a.matter].funded = true;
    return `Deposited ${usd(a.amount)} to ${a.matter} trust` + (full ? `. The retainer is in, so ${a.matter} is open for time and costs` : '');
  },
  'trust.disburse'(s, a, ev) {
    needM(s, a.matter); notClosed(s, a.matter); amt(a.amount); if (!String(a.payee || '').trim()) no('Who is being paid?');
    const b = trustBal(s, a.matter); if (a.amount > b) no(`${a.matter} only has ${usd(b)} in trust. Paying ${usd(a.amount)} would use another client's money.`);
    const id = post(s, ev, `Trust check to ${a.payee}, ${a.matter}`, [[2100, a.amount, 0], [1020, 0, a.amount]]);
    s.trustTx.push({ je: id, date: ev.date, matter: a.matter, amount: -a.amount, desc: `Check to ${a.payee}`, cleared: !!(a.cleared && ev.seed) });
    return `Paid ${usd(a.amount)} from ${a.matter} trust to ${a.payee}`;
  },
  'je.reverse'(s, a, ev) {
    const j = s.je.find(x => x.id === a.je) || no(`There is no entry ${a.je}.`);
    if (j.reversed) no(`${j.id} was already reversed.`); if (j.reverses) no(`${j.id} is itself a reversal.`); if (j.memo === 'Opening balance') no('The opening balance cannot be reversed.');
    if (!String(a.reason || '').trim()) no('A reversal needs a reason.');
    const [k, r] = (j.ref || '').split(':'), t = s.trustTx.find(x => x.je === j.id);
    const touch = ['inv', 'pay', 'wo'].includes(k) ? s.inv[r].matter : /^C\d/.test(k) ? s.cost[k]?.matter : k === 'bill' ? s.bills[r].matter : t?.matter; if (touch) notClosed(s, touch);
    if (k === 'bill') { const b = s.bills[r]; if (b.status !== 'approved') no(`Bill ${r} is ${b.status}. Reverse its payment first.`); if (b.cost && s.cost[b.cost].inv) no(`${b.cost} from this bill is on invoice ${s.cost[b.cost].inv}. Take care of that invoice first.`); }
    if (k === 'inv' && s.inv[r].paid) no(`Invoice ${r} has payments on it. Reverse those first.`);
    if (/^C\d/.test(k) && s.cost[k].inv) no(`${k} is on invoice ${s.cost[k].inv}. Take care of that invoice first.`);
    if (t && t.amount > 0 && trustBal(s, t.matter) < t.amount) no(`Some of that deposit has been spent. Reversing it would overdraw ${t.matter} trust.`);
    const id = post(s, ev, `Reversal of ${j.id}: ${String(a.reason).trim().slice(0, 200)}`, j.lines.map(l => [l.a, l.cr, l.dr]));
    s.je[s.je.length - 1].reverses = j.id; j.reversed = id;
    if (t) s.trustTx.push({ je: id, date: ev.date, matter: t.matter, amount: -t.amount, desc: `Reversal of ${j.id}`, cleared: false });
    if (t && s.matters[t.matter].retainer && trustBal(s, t.matter) < s.matters[t.matter].retainer && ![...Object.values(s.time), ...Object.values(s.cost)].some(x => x.matter === t.matter)) s.matters[t.matter].funded = false;
    if (k === 'inv') { for (const x of s.inv[r].lines) line(s, x).inv = null; Object.assign(s.inv[r], { status: 'reversed', lines: [] }); }
    if (k === 'pay') { const amount = j.lines.find(l => l.a === 1200).cr; s.inv[r].paid -= amount; s.inv[r].payDisc = (s.inv[r].payDisc || 0) - (j.lines.find(l => l.a === 4910)?.dr || 0); s.inv[r].status = 'posted'; }
    if (k === 'wo') { const x = j.lines.find(l => l.a === 1200).cr; s.inv[r].paid -= x; s.inv[r].woff -= x; s.inv[r].status = 'posted'; }
    if (k === 'bill') { const b = s.bills[r]; if (b.cost) delete s.cost[b.cost]; b.cost = null; b.status = 'entered'; }
    if (k === 'bpay') s.bills[r].status = 'approved';
    if (/^C\d/.test(k)) delete s.cost[k];
    return `Reversed ${j.id}`;
  },
};
function settle(s, n, a, d = 0) { s.inv[n].paid += a + d; s.inv[n].payDisc = (s.inv[n].payDisc || 0) + d; if (invoice(s, n).balance === 0) s.inv[n].status = 'paid'; }

function apply(s, ev) {
  if (!Object.hasOwn(DO, ev.type) || (ev.type === 'open' && !ev.seed)) no('I do not have an action for that.');
  if (!ROLES[ev.role]) no('That role does not exist.');
  if (!ev.seed && !CAN[ev.type].includes(ev.role)) no(`${ROLES[ev.role].name}s cannot do that.`);
  const j = ev.type === 'firm.start' ? 0 : s.je.length, text = DO[ev.type](s, ev.args || {}, ev);
  s.audit.push({ type: ev.type, date: ev.date, at: ev.at || null, role: ev.role, ...(ev.user ? { user: ev.user } : {}), text, je: s.je.slice(j).map(x => x.id) });
  return { text, je: s.je.slice(j) };
}
// Work on a copy so a refused event can never leave a half-finished change.
function attempt(s, ev) {
  const c = structuredClone(s);
  try { return { ok: true, state: c, ...apply(c, ev) }; }
  catch (e) { if (e instanceof Rule) return { ok: false, error: e.message }; throw e; }
}
function replay(events) {
  let s = structuredClone(SEEDED), skipped = 0;
  // Saved history has already passed the rules, so it can run straight through. If anything is refused, start over the careful way.
  try { for (const ev of events) apply(s, { ...ev, args: structuredClone(ev.args), seed: false, saved: true }); s.skipped = 0; return s; } catch { s = structuredClone(SEEDED); }
  for (const ev of events) { const r = attempt(s, { ...ev, seed: false, saved: true }); if (r.ok) s = r.state; else skipped++; }
  s.skipped = skipped; return s;
}

const SEED = (() => {
  const e = [], add = (date, role, type, args) => e.push({ date, role, type, args, seed: true });
  const t = (matter, tk, workDate, hours, narrative) => add(workDate, 'billing', 'time.log', { matter, tk, workDate, hours, narrative });
  const c = (matter, costDate, amount, desc) => add(costDate, 'billing', 'cost.log', { matter, costDate, amount, desc });
  add('2026-10-01', 'controller', 'open', {});
  add('2026-10-06', 'trust', 'trust.deposit', { matter: 'ACM-001', amount: 2000000, memo: 'Retainer', cleared: true });
  add('2026-10-14', 'trust', 'trust.deposit', { matter: 'HAL-001', amount: 4000000, memo: 'Retainer', cleared: true });
  t('HAL-001', 'MO', '2026-10-15', 6, 'Negotiate royalty tiers with licensee counsel and revise term sheet');
  t('HAL-001', 'MO', '2026-10-21', 6, 'Review field-of-use restrictions and draft counterproposal');
  t('HAL-001', 'DR', '2026-10-20', 9, 'Draft patent license agreement, sections one through eight');
  t('HAL-001', 'DR', '2026-10-27', 9, 'Revise license agreement to reflect negotiated royalty tiers');
  add('2026-10-31', 'billing', 'inv.draft', { matter: 'HAL-001', through: '2026-10-31' });
  add('2026-10-31', 'partner', 'inv.approve', { inv: 1041 });
  add('2026-10-31', 'billing', 'inv.post', { inv: 1041 });
  add('2026-11-03', 'trust', 'trust.deposit', { matter: 'CAS-001', amount: 250000, memo: 'Retainer', cleared: true });
  t('CAS-001', 'MO', '2026-11-05', 2.4, 'Advise on co-tenancy clause exposure across retail lease portfolio');
  t('CAS-001', 'DR', '2026-11-12', 5.2, 'Abstract key terms for eleven retail leases and flag renewal deadlines');
  c('CAS-001', '2026-11-13', 12000, 'County recording fees');
  add('2026-11-20', 'billing', 'pay.receive', { inv: 1041, amount: 1000000 });
  add('2026-11-24', 'trust', 'trust.disburse', { matter: 'HAL-001', amount: 320000, payee: 'Patent valuation expert', cleared: true });
  add('2026-11-30', 'billing', 'inv.draft', { matter: 'CAS-001', through: '2026-11-30' });
  add('2026-11-30', 'billing', 'line.edit', { edits: [{ id: 'T5', rate: 55000 }] });
  add('2026-11-30', 'billing', 'inv.approve', { inv: 1042 });
  add('2026-11-30', 'billing', 'inv.post', { inv: 1042 });
  t('ACM-001', 'DR', '2026-11-09', 6.2, 'Draft responses to first set of interrogatories in supplier dispute');
  t('ACM-001', 'MO', '2026-11-12', 3.5, 'Prepare for and attend meet and confer on document production scope');
  t('ACM-001', 'JA', '2026-11-16', 4, 'Index and code supplier correspondence for document production');
  t('ACM-001', 'DR', '2026-11-18', 2, 'Review docs');
  c('ACM-001', '2026-11-19', 41250, 'Deposition transcript, plant manager');
  t('ACM-002', 'DR', '2026-12-02', 1.6, 'Revise remote work section of employee handbook for client review');
  t('ACM-002', 'JA', '2026-12-04', 2.2, 'Compare current handbook against state leave law requirements');
  t('HAL-001', 'MO', '2026-12-08', 5.5, 'Negotiate audit rights and sublicensing terms with licensee counsel');
  t('HAL-001', 'DR', '2026-12-10', 9.3, 'Draft sublicensing addendum and circulate comments to client');
  t('CAS-001', 'JA', '2026-12-11', 3, 'Update lease abstract database with amended renewal option terms');
  t('CAS-001', 'DR', '2026-12-14', 1.2, 'Call with client');
  t('ACM-001', 'DR', '2026-12-15', 4.4, 'Outline deposition of supplier logistics director and select exhibits');
  for (const [name, pages] of L.RECORDS) add('2026-12-16', 'legal', 'doc.add', { matter: 'MER-001', name, pages });
  add('2026-12-17', 'trust', 'trust.disburse', { matter: 'HAL-001', amount: 115000, payee: 'Court reporter' });
  add('2026-12-18', 'trust', 'trust.deposit', { matter: 'ACM-002', amount: 500000, memo: 'Retainer' });
  add('2026-12-21', 'billing', 'intake.request', { name: 'Northgate Logistics', contact: 'Sam Ortega, General Counsel', matter: 'Warehouse services agreement', practice: 'Commercial contracts', adverse: ['Pell Harbor Storage'], lead: 'MO', needCredit: true, retainer: 500000 });
  add('2026-12-01', 'partner', 'matter.discount', { matter: 'HAL-001', billing: { kind: 'tiers', basis: 'client', method: 'whole', tiers: [{ over: 1000000, pct: 5 }, { over: 2000000, pct: 10 }] }, collection: [{ days: 10, pct: 3 }, { days: 30, pct: 1 }] });
  return e;
})();
const SEEDED = (() => { const s = blank(); for (const e of SEED) apply(s, e); return s; })();

/* Reports */
function trialBalance(s) {
  const rows = Object.keys(ACCOUNTS).map(a => { const b = acct(s, a); return { a, name: ACCOUNTS[a][0], dr: b > 0 ? b : 0, cr: b < 0 ? -b : 0 }; });
  return { rows, dr: rows.reduce((x, r) => x + r.dr, 0), cr: rows.reduce((x, r) => x + r.cr, 0) };
}
function trustRec(s) {
  const out = s.trustTx.filter(t => !t.cleared), transit = out.filter(t => t.amount > 0), checks = out.filter(t => t.amount < 0), sum = l => l.reduce((a, t) => a + t.amount, 0);
  const bank = s.bank.balance + sum(transit) + sum(checks), book = acct(s, 1020), gl = -acct(s, 2100);
  const matters = Object.keys(s.matters).map(m => ({ m, bal: trustBal(s, m) })), sub = matters.reduce((a, x) => a + x.bal, 0);
  return { statement: s.bank, transit, checks, bank, book, gl, sub, matters, ok: bank === book && book === gl && gl === sub && matters.every(x => x.bal >= 0) };
}
function unbilled(s, by) {
  const g = {};
  for (const l of [...Object.values(s.time), ...Object.values(s.cost)]) {
    if (l.inv && ['posted', 'paid'].includes(s.inv[l.inv].status)) continue;
    const k = by === 'client' ? clientOf(s, l.matter).name : by === 'matter' ? l.matter + ' ' + s.matters[l.matter].name : l.tk ? s.tks[l.tk].name : null;
    if (!k) continue; const r = g[k] = g[k] || { name: k, hours: 0, amount: 0 };
    r.hours = Math.round((r.hours + (l.hours || 0)) * 100) / 100; r.amount += lineAmt(l);
  }
  return Object.values(g).sort((a, b) => b.amount - a.amount);
}
function aging(s, today) {
  return Object.values(s.inv).filter(i => i.status === 'posted').map(i => { const v = invoice(s, i.n); return { n: i.n, client: clientOf(s, i.matter).name, age: Math.max(0, days(i.date, today)), balance: v.balance }; }).sort((a, b) => b.age - a.age);
}

// The reporting perimeter: a date range and a client, by timekeeper. Billed means on a posted invoice.
function report(s, { from, to, client }) {
  const g = {}; for (const l of Object.values(s.time)) {
    if ((from && l.date < from) || (to && l.date > to) || (client && s.matters[l.matter].client !== client)) continue;
    const r = g[l.tk] = g[l.tk] || { name: s.tks[l.tk].name, hours: 0, fees: 0, billed: 0, unbilled: 0 }, a = lineAmt(l), b = l.inv && ['posted', 'paid'].includes(s.inv[l.inv].status);
    r.hours = Math.round((r.hours + l.hours) * 100) / 100; r.fees += a; r[b ? 'billed' : 'unbilled'] += a;
  }
  const rows = Object.values(g).sort((a, b) => b.fees - a.fees), t = { hours: 0, fees: 0, billed: 0, unbilled: 0 }; for (const r of rows) for (const k in t) t[k] += r[k]; t.hours = Math.round(t.hours * 100) / 100;
  return { rows, total: t };
}
// The finished chronology. Nothing leaves before an attorney approves it, and redaction runs again on the way out.
function chronFile(s, id, person, build = L.docx) {
  const c = chron(s, id); if (!c || c.status !== 'approved') return null; const m = s.matters[c.matter], x = m.ctx || {}, names = [s.clients[m.client].name], h = t => L.redact(t, s.playbooks.redaction.hide.filter(k => k !== 'name'), names);
  return build({ title: 'Medical chronology', lines: [`${s.clients[m.client].name}, ${c.matter}, ${m.name}`, [x.caseType, x.jurisdiction, x.incident && 'Incident date ' + x.incident].filter(Boolean).join(', '), `Approved by ${person} on ${c.approved.date}. Prepared with the Medical chronology playbook, version ${c.playbook}.`, ...(s.firm.sample ? ['Sample data. Every person, provider and event is fictional.'] : [])].filter(Boolean), sections: [
    { h: 'Chronology', table: [['Date', 'Provider or source', 'Event', 'Record quote', 'Source'], c.facts.map(f => [f.date, f.provider || s.docs[f.doc].name, h(f.summary) + (f.cleared ? ` (Attorney note: ${f.cleared.note})` : ''), h(f.quote), `${f.doc}, p. ${f.page}`]), [1300, 2300, 4300, 4280, 1500]] },
    { h: 'Missing records and gaps', items: c.gaps.length ? c.gaps.map(g => `${g.text} ${g.note?.note || ''}`) : ['None found.'] },
    { h: 'Records reviewed', table: [['Record', 'Name', 'Type', 'Provider', 'Pages'], c.docs.map(d => { const r = s.docs[d]; return [d, r.name, L.TYPES[r.type], r.provider, String(r.pages.length)]; }), [1300, 4380, 3000, 4000, 1000]] }] });
}
const fill = (t, v) => t.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => v[k] ?? m);
function letterFile(s, id, person, build = L.docx) {
  const l = letter(s, id); if (!l || !l.terms) return null; const m = s.matters[l.matter], x = m.ctx || {}, names = [s.clients[m.client].name], h = t => L.redact(t, s.playbooks.redaction.hide.filter(k => k !== 'name'), names), part = k => l.paras.filter(p => p.part === k).map(p => h(p.text).replaceAll('[CLIENT]', names[0]) + ` (${[...new Set(p.cites.map(n => { const f = l.facts.find(y => y.n === n); return `${s.docs[f.doc].name}, p. ${f.page}`; }))].join('; ')})`);
  const v = { date: L.long(l.approved?.date || ''), recipient: l.terms.recipient, client: names[0], adverse: (m.adverse || []).join(' and ') || 'the responsible party', incident_date: L.long(x.incident || ''), jurisdiction: x.jurisdiction || '', amount: usd(l.terms.amount), deadline: L.long(l.terms.deadline), attorney: person, firm: s.firm.name }, blocks = [];
  if (l.status !== 'approved') blocks.push({ t: 'p', text: 'DRAFT. Not approved.' }); else if (s.firm.sample) blocks.push({ t: 'p', text: 'Sample data. Every person, provider and event is fictional.' });
  for (const g of (l.template || s.templates.demand).text.replace(/^(#.*)$/gm, '\n$1\n').split(/\n\s*\n/)) { const t = g.trim(); if (!t) continue;
    if (t[0] === '#') blocks.push({ t: 'h', text: fill(t.replace(/^#+\s*/, ''), v) }); else if (/^\{\{\s*(facts|treatment)\s*\}\}$/.test(t)) blocks.push(...part(t.match(/facts|treatment/)[0]).map(text => ({ t: 'p', text })));
    else if (/^\{\{\s*bills\s*\}\}$/.test(t)) blocks.push(l.bills ? { t: 'table', head: ['Provider', 'Amount billed'], rows: [...Object.entries(l.bills.by).map(([k, c]) => [k, usd(c)]), ['Total', usd(l.bills.total)]], w: [6900, 3180] } : { t: 'p', text: 'Medical expenses will be provided separately.' });
    else blocks.push({ t: 'p', text: fill(t, { ...v, facts: part('facts').join('\n'), treatment: part('treatment').join('\n'), bills: l.bills ? usd(l.bills.total) : '' }) }); }
  return build({ portrait: true, blocks });
}
const csv = rows => rows.map(r => r.map(x => { const t = String(x ?? ''); return `"${(/^[=+\-@]/.test(t) && !/^-?[\d.,]+$/.test(t) ? "'" : '') + t.replace(/"/g, '""')}"`; }).join(',')).join('\r\n') + '\r\n';
// Everything another system needs, in one file. Only approved and released documents go in.
function caseFile(s, m, person) {
  const c = s.matters[m], w = lastOf(s.chrons, m, 'approved'), l = lastOf(s.letters, m, 'approved'), b = lastOf(s.mbs, m, 'final'), files = [], idx = [['File', 'What it is', 'Approved']];
  for (const [x, n, f] of [[w, 'medical-chronology', chronFile], [l, 'demand-letter', letterFile]]) if (x && s.released[x.id]) for (const [ext, build] of [['docx', L.docx], ['pdf', L.pdf]]) { files.push([`${n}.${ext}`, f(s, x.id, person, build)]); idx.push([`${n}.${ext}`, n.replace('-', ' ') + ' ' + x.id, x.approved.date]); }
  if (b) { const r = billReview(s, b.id); files.push(['medical-bills.csv', csv([['Charge', 'Provider', 'Date', 'Service', 'Amount', 'Included', 'Note', 'Source'], ...r.charges.map(x => [x.n, x.provider, x.date, x.desc, (x.amount / 100).toFixed(2), x.out ? 'No' : 'Yes', x.decision?.note || '', `${x.doc} p. ${x.page}`])])]); idx.push(['medical-bills.csv', 'Bill review ' + b.id, b.done.date]); }
  files.push(['discovery-checklist.csv', csv([['Item', 'Status', 'Note', 'Records'], ...checklist(s, m).map(x => [x.label, x.status, x.note, x.docs.join(' ')])])]); idx.push(['discovery-checklist.csv', 'Discovery checklist', '']);
  files.unshift(['matter.csv', csv([['Matter ID', 'Client', 'Matter', 'Type', 'Jurisdiction', 'Incident date', 'Adverse parties', 'Lead', 'Opened', 'Closed'], [m, s.clients[c.client].name, c.name, c.ctx?.caseType, c.ctx?.jurisdiction, c.ctx?.incident, (c.adverse || []).join('; '), s.tks[c.lead]?.name, c.opened || '', c.closed || '']])]); files.unshift(['index.csv', csv(idx)]); return { names: files.map(f => f[0]), data: L.zip(files) };
}
// LEDES 1998B: 24 fields separated by pipes, each record ending in [].
const LEDES = 'INVOICE_DATE|INVOICE_NUMBER|CLIENT_ID|LAW_FIRM_MATTER_ID|INVOICE_TOTAL|BILLING_START_DATE|BILLING_END_DATE|INVOICE_DESCRIPTION|LINE_ITEM_NUMBER|EXP/FEE/INV_ADJ_TYPE|LINE_ITEM_NUMBER_OF_UNITS|LINE_ITEM_ADJUSTMENT_AMOUNT|LINE_ITEM_TOTAL|LINE_ITEM_DATE|LINE_ITEM_TASK_CODE|LINE_ITEM_EXPENSE_CODE|LINE_ITEM_ACTIVITY_CODE|TIMEKEEPER_ID|LINE_ITEM_DESCRIPTION|LAW_FIRM_ID|LINE_ITEM_UNIT_COST|TIMEKEEPER_NAME|TIMEKEEPER_CLASSIFICATION|CLIENT_MATTER_ID';
function ledes(s, n) {
  const i = invoice(s, n); if (!i || i.opening || !['posted', 'paid'].includes(i.status)) return null;
  const d = x => x.replace(/-/g, ''), m = c => (c / 100).toFixed(2), tx = t => String(t).replace(/[|\[\]\r\n]+/g, ' ').trim(), rows = [], name = x => { const w = x.trim().split(/\s+/); return w.length > 1 ? w.at(-1) + ', ' + w.slice(0, -1).join(' ') : x; };
  const cls = t => ({ partner: 'PT', associate: 'AS', counsel: 'OC', paralegal: 'PL' })[String(t).toLowerCase()] || 'OT', start = i.lines.map(l => l.date).sort()[0];
  const row = f => rows.push([d(i.date), n, i.matter.slice(0, 3), i.matter, m(i.total), d(start), d(i.through < start ? start : i.through), tx(s.matters[i.matter].name), rows.length + 1, ...f, ''].join('|') + '[]');
  for (const l of i.lines) if (l.id[0] === 'T') row(['F', l.hours.toFixed(2), '0.00', m(lineAmt(l)), d(l.date), l.task || '', '', l.act || '', l.tk, tx(l.narrative), 'None', m(l.rate), tx(name(s.tks[l.tk].name)), cls(s.tks[l.tk].title)]);
    else row(['E', '1.00', m(l.bill - l.amount), m(l.bill), d(l.date), '', l.code || '', '', '', tx(l.narrative), 'None', m(l.amount), '', '']);
  if (i.disc.amount + i.cour) row(['IF', '', m(-i.disc.amount - i.cour), m(-i.disc.amount - i.cour), d(i.date), '', '', '', '', 'Discount on fees', 'None', '', '', '']);
  return { text: ['LEDES1998B[]', LEDES + '[]', ...rows].join('\r\n') + '\r\n', missing: i.lines.filter(l => l.id[0] === 'T' ? !l.task || !l.act : !l.code).map(l => l.id) };
}

/* Turning a request (from the AI or the built-in parser) into something checked. */
// Discounts actually given, by matter, from what has posted.
function discountsGiven(s) {
  return Object.keys(s.matters).map(m => { const iv = Object.values(s.inv).filter(i => i.matter === m && ['posted', 'paid'].includes(i.status)).map(i => invoice(s, i.n)); return { m, terms: sayTerms(s.matters[m].discount), fees: iv.reduce((a, i) => a + i.fees, 0), billing: iv.reduce((a, i) => a + i.disc.amount + i.cour, 0), collection: iv.reduce((a, i) => a + (i.payDisc || 0), 0) }; });
}
const WRITES = {
  classify_records: 'doc.classify', edit_context: 'ctx.edit', edit_playbook: 'pb.edit', edit_entry: 'chron.fact', add_entry: 'chron.fact', remove_entry: 'chron.fact', clear_entry: 'chron.clear', answer_alert: 'chron.gap', decide_charge: 'mb.item', answer_total: 'mb.note', finish_bill_review: 'mb.finish', edit_paragraph: 'let.para', add_paragraph: 'let.para', remove_paragraph: 'let.para', clear_paragraph: 'let.clear', set_demand: 'let.terms', submit_letter: 'let.submit', return_letter: 'let.return', approve_letter: 'let.approve', update_checklist: 'disc.set', edit_template: 'tpl.edit', release_file: 'file.release',
  submit_chronology: 'chron.submit', return_chronology: 'chron.return', approve_chronology: 'chron.approve',
  set_discount: 'matter.discount', start_firm: 'firm.start', import_data: 'firm.import', add_timekeeper: 'tk.add', edit_timekeeper: 'tk.edit', edit_guidelines: 'client.edit', close_matter: 'matter.close', reopen_matter: 'matter.reopen', courtesy_discount: 'inv.courtesy',
  write_off: 'ar.writeoff', collection_note: 'ar.note', record_statement: 'bank.statement', enter_bill: 'ap.bill', approve_bill: 'ap.approve', reject_bill: 'ap.reject', pay_bill: 'ap.pay',
  log_time: 'time.log', log_cost: 'cost.log', new_matter: 'intake.request', update_intake: 'intake.update', approve_intake: 'intake.approve', decline_intake: 'intake.decline', draft_invoice: 'inv.draft', edit_line: 'line.edit', fix_violations: 'line.edit', approve_invoice: 'inv.approve', discard_draft: 'inv.discard',
  post_invoice: 'inv.post', pay_from_trust: 'pay.trust', receive_payment: 'pay.receive', trust_deposit: 'trust.deposit', trust_disburse: 'trust.disburse', reverse_entry: 'je.reverse',
};
const words = t => String(t || '').toLowerCase().match(/[a-z0-9]+/g) || [];
function findMatters(s, q) {
  const old = ` ${String(q || '').toLowerCase().replace(/[?,;:]|\.(?=\s|$)/g, ' ')} `, was = Object.keys(s.matters).filter(m => s.matters[m].ref && old.includes(` ${s.matters[m].ref.toLowerCase()} `)); if (was.length === 1) return was;
  const id = String(q || '').toUpperCase().match(/\b([A-Z]{3})[- ]?0*(\d{1,3})\b/);
  if (id && Object.hasOwn(s.clients, id[1])) { const m = id[1] + '-' + id[2].padStart(3, '0'); return s.matters[m] ? [m] : []; }
  const w = new Set(words(q)); let best = 0, hit = [];
  for (const m in s.matters) {
    const nm = clientOf(s, m).name, cl = sig(nm).some(x => w.has(x)) || (norm(nm) && ` ${norm(q)} `.includes(` ${norm(nm)} `)) ? 10 : 0;
    const sc = cl + [...new Set(sig(s.matters[m].name + ' ' + (s.matters[m].words || '')))].filter(x => w.has(x)).length;
    if (sc > best) { best = sc; hit = [m]; } else if (sc && sc === best) hit.push(m);
  }
  return hit;
}
// Only an existing client when every distinctive word matches, so "Acme Robotics" is not mistaken for Acme Industrial.
function findClient(s, q) { const w = sig(q); if (Object.hasOwn(s.clients, String(q || '').toUpperCase())) return String(q).toUpperCase(); const hit = Object.keys(s.clients).filter(k => { const n = words(s.clients[k].name); return norm(q) === norm(s.clients[k].name) || (w.length && words(norm(q)).every(x => n.includes(x))); }); return hit.length === 1 ? hit[0] : null; }
const findTk = (s, q) => { const w = words(q); return Object.keys(s.tks).find(k => k.toLowerCase() === String(q || '').toLowerCase() || words(s.tks[k].name).some(n => w.includes(n))); };
const cents = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) : null; };
const invNo = v => { const m = String(v ?? '').match(/\d+/); return m ? +m[0] : null; };

function resolve(s, role, step, today) {
  const a = step.args || {}, act = step.action, say = text => ({ kind: 'say', text });
  const pick = q => {
    const live = Object.keys(s.matters).filter(m => !s.matters[m].closed || ['matter', 'reopen_matter'].includes(act));
    if (!live.length) return { none: true };
    if (q == null || q === '') return { ask: live, text: 'Which matter is this for?' };
    const m = findMatters(s, q); if (m.length === 1) return { m: m[0] };
    return m.length ? { ask: m, text: 'That client has more than one matter. Which one?' } : { ask: live, text: `I could not match "${String(q).slice(0, 60)}" to a matter. Which one is it?` };
  };
  if (act === 'reset') return { kind: 'reset' };
  if (act === 'people') { const mode = ['add', 'signins', 'password'].includes(a.mode) ? a.mode : 'list'; return role !== 'admin' && mode !== 'password' ? { kind: 'denied', roles: ['admin'], step } : { kind: 'people', mode, who: String(a.who || '').slice(0, 100) }; }
  const NONE = say('There are no open matters yet. Type "open a new matter" to start one.');
  const client = q => { if (Object.hasOwn(s.clients, String(q || ''))) return q; const m = findMatters(s, q); return findClient(s, q) || (m.length ? s.matters[m[0]].client : null); };
  // Legal work: with no matter named, use the only one that holds records.
  const recs = Object.keys(s.matters).filter(m => !s.matters[m].closed && Object.values(s.docs).some(d => d.matter === m)), legal = () => { if (!a.matter && recs.length === 1) return { m: recs[0] }; return pick(a.matter); };
  const wid = () => { const n = invNo(a.id), all = Object.values(s.chrons); return n && s.chrons['W-' + n] ? 'W-' + n : !a.id && all.length ? all.at(-1).id : null; };
  if (['start_bill_review', 'start_letter', 'add_record', 'start_chronology', 'classify_records', 'edit_context'].includes(act)) {
    const t = { add_record: 'doc.add', start_chronology: 'chron.start', start_bill_review: 'mb.start', start_letter: 'let.start', classify_records: 'doc.classify', edit_context: 'ctx.edit' }[act]; if (!CAN[t].includes(role)) return { kind: 'denied', roles: CAN[t].filter(r => r !== 'admin'), step };
    const p = legal(); if (p.none) return NONE; if (!p.m) return { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' };
    if (act === 'edit_context') { const c = s.matters[p.m].ctx || {}; return { kind: 'propose', ev: { type: t, role, date: today, args: { matter: p.m, jurisdiction: a.jurisdiction || c.jurisdiction || '', caseType: a.case_type || c.caseType || '', incident: isDate(a.incident) ? a.incident : c.incident || '', facts: a.facts || c.facts || '', providers: Array.isArray(a.providers) ? a.providers.map(String) : c.providers || [] } } }; }
    return { kind: { add_record: 'upload', start_chronology: 'chronology', start_bill_review: 'billreview', start_letter: 'letter', classify_records: 'classify' }[act], matter: p.m };
  }
  if (Object.hasOwn(VIEWS, act)) {
    if (!VIEWS[act].includes(role)) return { kind: 'denied', roles: VIEWS[act].filter(r => r !== 'admin'), step };
    if (act === 'matter') { const p = pick(a.matter); if (p.none) return NONE; return p.m ? { kind: 'view', view: act, args: { matter: p.m } } : { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' }; }
    if (act === 'invoice') { const n = invNo(a.invoice); if (!n) return { kind: 'view', view: 'invoices', args: {} }; return s.inv[n] ? { kind: 'view', view: act, args: { invoice: n } } : say(`There is no invoice ${n}.`); }
    if (act === 'unbilled') return { kind: 'view', view: act, args: { by: ['client', 'matter'].includes(a.by) ? a.by : 'timekeeper' } };
    if (['documents', 'context', 'discovery', 'case_file'].includes(act)) { const p = legal(); if (p.none) return NONE; return p.m ? { kind: 'view', view: act, args: { matter: p.m } } : { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' }; }
    if (act === 'bill_review' || act === 'letter') { const o = act === 'letter' ? s.letters : s.mbs, k = (act === 'letter' ? 'L-' : 'M-') + invNo(a.id), id = o[k] ? k : !a.id ? Object.keys(o).at(-1) : null; return id ? { kind: 'view', view: act, args: { id } } : { kind: 'view', view: act === 'letter' ? 'letters' : 'medical_bills', args: {} }; }
    if (act === 'cover_email') { const id = String(a.id || '').toUpperCase(); return fileOf(s, id || 'x')?.status === 'approved' ? { kind: 'view', view: act, args: { id, to: String(a.to || '').slice(0, 300) } } : say('Which approved document is it for? Give me its number, like L-1.'); }
    if (act === 'document') { const id = 'D-' + invNo(a.doc); return s.docs[id] ? { kind: 'view', view: act, args: { doc: id, page: Math.min(Math.max(1, Math.round(+a.page) || 1), s.docs[id].pages.length), quote: String(a.quote || '') } } : say('Which record? Give me its number, like D-3.'); }
    if (act === 'chronology') { const w = wid(); return w ? { kind: 'view', view: act, args: { id: w } } : { kind: 'view', view: 'chronologies', args: {} }; }
    if (act === 'request') { const n = invNo(a.request); return n && s.intake['IN-' + n] ? { kind: 'view', view: act, args: { request: 'IN-' + n } } : { kind: 'view', view: 'intake', args: {} }; }
    if (act === 'conflicts') return String(a.name || '').trim() ? { kind: 'view', view: act, args: { name: String(a.name).trim().slice(0, 80) } } : say('Which name should I check?');
    if (act === 'invoices' || act === 'aging') return { kind: 'view', view: act, args: { client: client(a.client) } };
    if (act === 'guidelines') return { kind: 'view', view: act, args: { client: client(a.client) } };
    if (act === 'report') return { kind: 'view', view: act, args: { from: isDate(a.from) ? a.from : today.slice(0, 4) + '-01-01', to: isDate(a.to) ? a.to : today, client: client(a.client) } };
    if (act === 'ledes') { const n = invNo(a.invoice), i = s.inv[n]; if (!n) return say('Which invoice number?'); if (!i) return say(`There is no invoice ${n}.`); return ['posted', 'paid'].includes(i.status) ? { kind: 'view', view: act, args: { invoice: n } } : say(`Invoice ${n} is ${i.status}. Only a posted invoice can be exported.`); }
    return { kind: 'view', view: act, args: {} };
  }
  const type = Object.hasOwn(WRITES, act) && WRITES[act]; if (!type) return say('I do not have an action for that yet.');
  if (!CAN[type].includes(role)) return { kind: 'denied', roles: CAN[type].filter(r => r !== 'admin'), step };
  const ev = args => ({ kind: 'propose', ev: { type, role, date: today, args } });
  if (act === 'edit_playbook') { const q = String(a.playbook), k = /redact|phi|pii|privacy/i.test(q) ? 'redaction' : /demand|letter/i.test(q) ? 'demand' : /discover|checklist/i.test(q) ? 'discovery' : /bill/i.test(q) ? 'bills' : 'chronology', p = s.playbooks[k]; return ev(k === 'redaction' ? { id: k, hide: p.hide.filter(x => L.HIDE[x]), terms: p.hide.filter(x => !L.HIDE[x]).map(x => x.slice(5)) } : k === 'discovery' ? { id: k, items: [...p.items] } : k === 'demand' ? { id: k, text: p.text, needBills: p.needBills } : k === 'bills' ? { id: k, text: p.text } : { id: k, gapDays: Math.round(+a.gap_days) || p.gapDays, types: [...p.types], text: p.text }); }
  if (act === 'edit_template') { const k = /mail/i.test(String(a.template)) ? 'email' : 'demand'; return ev({ id: k, text: s.templates[k].text }); }
  if (act === 'release_file') { const id = String(a.id || '').toUpperCase(); return fileOf(s, id || 'x') ? ev({ id, checked: false }) : say('Which document? Give me its number, like W-1 or L-1.'); }
  if (act === 'update_checklist') { const p = legal(); if (p.none) return NONE; if (!p.m) return { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' }; const l = checklist(s, p.m), x = l.find(y => y.label === a.item) || l.find(y => a.item && L.flat(y.label).includes(L.flat(a.item))); return x ? ev({ matter: p.m, label: x.label, status: ['open', 'requested', 'received', 'none'].includes(a.status) ? a.status : x.status === 'open' ? 'requested' : x.status, note: String(a.note || x.note) }) : { kind: 'view', view: 'discovery', args: { matter: p.m } }; }
  if (type.startsWith('mb.') || type.startsWith('let.')) {
    const isL = type[0] === 'l', o = isL ? s.letters : s.mbs, k = (isL ? 'L-' : 'M-') + invNo(a.id), id = o[k] ? k : !a.id ? Object.keys(o).at(-1) : null; if (!id) return say(isL ? 'There is no demand letter yet. Type "draft a demand letter" to start one.' : 'There is no bill review yet. Type "review the medical bills" to start one.');
    const n = Math.round(+(a.charge ?? a.paragraph)) || null; if (act === 'decide_charge') return o[id].charges.some(c => c.n === n) ? ev({ id, n, act: a.decision === 'accept' ? 'accept' : 'exclude', note: String(a.note || '') }) : say('Which charge? Give me its number from the review.');
    if (act === 'answer_total') return a.key ? ev({ id, key: String(a.key), note: String(a.note || '') }) : { kind: 'view', view: 'bill_review', args: { id } };
    if (act === 'set_demand') { const t = o[id].terms || {}; return ev({ id, amount: cents(a.amount) || t.amount || null, deadline: isDate(a.deadline) ? a.deadline : t.deadline || '', recipient: String(a.recipient || t.recipient || '') }); }
    if (['edit_paragraph', 'remove_paragraph', 'clear_paragraph'].includes(act)) { const p = o[id].paras.find(x => x.n === n && !x.dropped); if (!p) return say('Which paragraph? Give me its number from the letter.'); return ev(act === 'edit_paragraph' ? { id, n, para: { part: p.part, text: a.text || p.text, cites: Array.isArray(a.cites) ? a.cites : p.cites } } : { id, n, ...(act === 'remove_paragraph' ? { drop: true } : {}), note: String(a.note || '') }); }
    if (act === 'add_paragraph') return ev({ id, para: { part: a.part === 'facts' ? 'facts' : 'treatment', text: String(a.text || ''), cites: Array.isArray(a.cites) ? a.cites : [] } });
    return ev(act === 'return_letter' ? { id, note: String(a.note || '') } : { id });
  }
  if (type.startsWith('chron.')) {
    const id = wid(); if (!id) return say('There is no chronology yet. Type "start a chronology" to draft one.'); const n = Math.round(+a.entry) || null, f = s.chrons[id].facts.find(x => x.n === n && !x.dropped);
    if (['edit_entry', 'remove_entry', 'clear_entry'].includes(act) && !f) return say('Which entry? Give me its number from the chronology.');
    if (act === 'edit_entry') return ev({ id, n, fact: { date: a.date || f.date, doc: a.doc || f.doc, page: +a.page || f.page, category: a.category || f.category, summary: a.summary || f.summary, quote: a.quote || f.quote } });
    if (act === 'add_entry') return ev({ id, fact: { date: isDate(a.date) ? a.date : '', doc: a.doc || s.chrons[id].docs[0], page: +a.page || 1, category: a.category || 'Treatment', summary: String(a.summary || ''), quote: String(a.quote || '') } });
    if (act === 'remove_entry') return ev({ id, n, drop: true, note: String(a.note || '') }); if (act === 'clear_entry') return ev({ id, n, note: String(a.note || '') });
    if (act === 'answer_alert') return a.key ? ev({ id, key: String(a.key), note: String(a.note || '') }) : { kind: 'view', view: 'chronology', args: { id } };
    return ev(act === 'return_chronology' ? { id, note: String(a.note || '') } : { id });
  }
  if (act === 'new_matter') {
    const k = findClient(s, a.client), caps = { ...DEFAULTS };
    for (const [f, t] of [['rate_cap', 'rateCap'], ['cost_cap', 'costCap'], ['approval_threshold', 'threshold']]) if (cents(a[f]) > 0) caps[t] = cents(a[f]);
    if (Number.isInteger(+a.min_narrative) && +a.min_narrative > 0) caps.minNarr = +a.min_narrative;
    const adverse = (Array.isArray(a.adverse) ? a.adverse : String(a.adverse || '').split(/[,;]/)).map(x => String(x).trim()).filter(Boolean);
    return ev({ client: k, name: k ? '' : String(a.client || '').slice(0, 80), contact: String(a.contact || ''), matter: String(a.matter_name || ''), practice: String(a.practice || ''), adverse, lead: findTk(s, a.lead) || Object.keys(s.tks).find(k => s.tks[k].title === 'Partner' && !s.tks[k].inactive) || Object.keys(s.tks)[0], caps, needCredit: a.credit_check === true, retainer: cents(a.retainer) > 0 ? cents(a.retainer) : 0 });
  }
  if (act === 'update_intake') {
    const id = 'IN-' + invNo(a.request); if (!Object.hasOwn(s.intake, id)) return { kind: 'view', view: 'intake', args: {} };
    const u = { id, note: String(a.note || '') };
    if (a.letter_signed_by || a.letter_signed === true) { if (!a.letter_signed_by) return { kind: 'view', view: 'request', args: { request: id } }; u.letter = { by: String(a.letter_signed_by), date: isDate(a.letter_date) ? a.letter_date : today }; }
    if (['passed', 'failed'].includes(a.credit_result)) u.credit = a.credit_result;
    if (typeof a.credit_required === 'boolean') u.needCredit = a.credit_required;
    if (a.retainer != null && cents(a.retainer) != null) u.retainer = Math.max(0, cents(a.retainer));
    return ev(u);
  }
  if (act === 'approve_intake' || act === 'decline_intake') { const id = 'IN-' + invNo(a.request); return Object.hasOwn(s.intake, id) ? ev({ id, note: String(a.note || '') }) : { kind: 'view', view: 'intake', args: {} }; }
  const inv = () => { const n = invNo(a.invoice); return n && s.inv[n] ? n : null; };
  if (['log_time', 'log_cost', 'draft_invoice', 'trust_deposit', 'trust_disburse', 'set_discount'].includes(act)) {
    const p = pick(a.matter); if (p.none) return NONE; if (!p.m) return { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' };
    const matter = p.m, d = isDate(a.date) ? a.date : today;
    if (act === 'set_discount') {
      const cur = s.matters[matter].discount || { billing: { kind: 'none', basis: 'matter', method: 'whole', tiers: [] }, collection: [] }, num = v => { const n = parseFloat(String(v ?? '').replace(/[%$,\s]/g, '')); return isFinite(n) ? n : NaN; };
      const L = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : null, bt = L(a.billing_tiers), pt = L(a.payment_tiers), b = structuredClone(cur.billing);
      if (a.billing_type === 'none') { b.kind = 'none'; b.tiers = []; }
      else if (bt?.length) { b.tiers = bt.map(t => ({ over: cents(t.over_fees ?? 0) ?? NaN, pct: num(t.percent) })).sort((x, y) => x.over - y.over); b.kind = b.tiers.length === 1 && b.tiers[0].over === 0 ? 'flat' : 'tiers'; }
      if (b.kind !== 'tiers') b.method = 'whole';
      if (['whole', 'bracket'].includes(a.billing_method)) b.method = a.billing_method;
      if (isDate(a.count_from)) b.since = a.count_from;
      if (a.billing_basis) b.basis = a.billing_basis === 'client_year' ? 'client' : 'matter';
      return ev({ matter, billing: b, collection: pt ? pt.map(t => ({ days: Math.round(num(t.within_days)), pct: num(t.percent) })).sort((x, y) => x.days - y.days) : structuredClone(cur.collection) });
    }
    if (act === 'log_time') { const tk = tkOf(s, role) || findTk(s, a.timekeeper); if (!tk) return { kind: 'choose', text: 'Whose time is this?', options: Object.keys(s.tks).filter(k => !s.tks[k].inactive), step, key: 'timekeeper' }; return ev({ matter, tk, workDate: d, hours: +a.hours || 0, narrative: String(a.narrative || ''), task: String(a.task_code || ''), act: String(a.activity_code || '') }); }
    if (act === 'log_cost') { const c = cents(a.amount); return c > 0 ? ev({ matter, costDate: d, amount: c, desc: String(a.description || '') }) : say('How much was the cost?'); }
    if (act === 'draft_invoice') return ev({ matter, through: isDate(a.through) ? a.through : today });
    const c = cents(a.amount); if (!(c > 0)) return say('What amount?');
    if (act === 'trust_deposit') return ev({ matter, amount: c, memo: String(a.memo || 'Deposit').slice(0, 120) });
    return String(a.payee || '').trim() ? ev({ matter, amount: c, payee: String(a.payee).slice(0, 120) }) : say('Who is being paid from trust?');
  }
  if (act === 'import_data') { const no = canImport(s); return no ? { kind: 'links', text: no, links: s.firm.sample ? [{ label: 'Set up my own firm', step: { action: 'start_firm', args: {} } }] : [] } : ev({ date: today, rows: {} }); }
  if (act === 'start_firm') return ev({ name: String(a.name || ''), cash: cents(a.cash) || 0, tkName: '', tkTitle: 'Partner', tkRate: null });
  if (act === 'add_timekeeper') return ev({ name: String(a.name || ''), title: ['Partner', 'Counsel', 'Associate', 'Paralegal'].find(t => t.toLowerCase() === String(a.title || '').toLowerCase()) || 'Associate', rate: cents(a.rate) });
  if (act === 'edit_timekeeper') { const k = findTk(s, a.timekeeper); if (!k) return { kind: 'choose', text: 'Which timekeeper?', options: Object.keys(s.tks), step, key: 'timekeeper' }; const t = s.tks[k]; return ev({ tk: k, rate: a.rate != null && cents(a.rate) ? cents(a.rate) : t.rate, title: a.title ? String(a.title) : t.title, active: typeof a.active === 'boolean' ? a.active : !t.inactive, login: t.login || '' }); }
  if (act === 'edit_guidelines') {
    const k = client(a.client); if (!k) return Object.keys(s.clients).length ? { kind: 'choose', text: 'Which client?', options: Object.keys(s.clients), step, key: 'client' } : say('There are no clients yet.');
    const c = s.clients[k], g = (v, d) => cents(v) > 0 ? cents(v) : d;
    return ev({ client: k, contact: a.contact != null ? String(a.contact) : c.contact || '', rateCap: g(a.rate_cap, c.rateCap), minNarr: +a.min_narrative > 0 ? Math.round(+a.min_narrative) : c.minNarr, costCap: g(a.cost_cap, c.costCap), threshold: g(a.approval_threshold, c.threshold) });
  }
  if (act === 'close_matter' || act === 'reopen_matter') { const p = pick(a.matter); if (p.none) return NONE; return p.m ? ev({ matter: p.m, note: String(a.note || '') }) : { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' }; }
  if (act === 'record_statement') return ev({ date: isDate(a.date) ? a.date : today, balance: a.balance != null ? cents(a.balance) : null, items: [] });
  if (act === 'enter_bill') { const m = a.matter ? findMatters(s, a.matter) : [], cat = { office: 5100, rent: 5100, technology: 5110, software: 5110, professional: 5120 }, w = words(a.category).find(x => cat[x]), d = isDate(a.date) ? a.date : today; return ev({ vendor: String(a.vendor || ''), number: String(a.number || ''), date: d, due: isDate(a.due) ? a.due : new Date(Date.parse(d) + 30 * 864e5).toISOString().slice(0, 10), amount: cents(a.amount), charge: m.length === 1 ? m[0] : w ? cat[w] : 5130, desc: String(a.description || '') }); }
  if (['approve_bill', 'reject_bill', 'pay_bill'].includes(act)) { const id = 'B-' + invNo(a.bill); return Object.hasOwn(s.bills, id) ? ev({ bill: id, ...(act === 'reject_bill' ? { note: String(a.note || '') } : {}) }) : { kind: 'view', view: 'payables', args: {} }; }
  if (act === 'edit_line') {
    const id = String(a.line || '').toUpperCase().replace(/[^TC0-9]/g, ''); if (!line(s, id)) return say('Which line? Give me its number, like T9 or C2.');
    const e = { id }; if (a.task_code) e.task = a.task_code; if (a.activity_code) e.act = a.activity_code; if (a.expense_code) e.code = a.expense_code; if (a.rate != null) e.rate = cents(a.rate); if (a.hours != null) e.hours = +a.hours; if (a.narrative) e.narrative = String(a.narrative); if (a.bill_amount != null) e.bill = cents(a.bill_amount);
    return ev({ edits: [e] });
  }
  if (act === 'reverse_entry') { const n = invNo(a.entry); return !n ? say('Which journal entry? Give me its number, like JE-12.') : ev({ je: 'JE-' + n, reason: String(a.reason || '') }); }
  const n = inv(); if (!n) return a.invoice ? say(`There is no invoice ${invNo(a.invoice) || a.invoice}.`) : say('Which invoice number?');
  if (act === 'courtesy_discount') return ev({ inv: n, pct: parseFloat(a.percent) || null, amount: cents(a.amount) || null, reason: String(a.reason || '') });
  if (act === 'write_off') return ev({ inv: n, amount: cents(a.amount) || invoice(s, n).balance, reason: String(a.reason || '') });
  if (act === 'collection_note') return ev({ inv: n, text: String(a.note || ''), follow: isDate(a.follow_up) ? a.follow_up : '' });
  if (act === 'fix_violations') {
    const edits = invoice(s, n).violations.filter(v => v.fix).map(v => v.fix);
    return edits.length ? ev({ edits }) : { kind: 'view', view: 'invoice', args: { invoice: n } };
  }
  if (act === 'pay_from_trust' || act === 'receive_payment') { const c = a.amount == null || a.amount === '' ? payoff(s, n, today).amount : cents(a.amount); return ev({ inv: n, amount: c }); }
  return ev({ inv: n });
}

/* Built-in parser: used when the AI is not available. */
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
function parse(text, role, today, s = SEEDED) {
  const t = text.trim(), l = t.toLowerCase(), has = r => r.test(l), S = (action, args = {}) => [{ action, args }];
  if (/\b(don'?t|do not|never|not yet)\b/.test(l)) return [];
  const inv = (l.match(/\b(?:invoice|inv)\s*#?\s*(\d{1,12})\b(?!-\d)/) || [])[1] || (l.match(/(?<![$\d.,-])\b\d{3,12}\b(?!-\d|[.,]\d)/g) || []).find(n => Object.hasOwn(s.inv, n)) || (l.match(/\b(1\d{3})\b(?!-\d)/) || [])[1], money = (l.replace(/\b(invoice|inv|bill)\s*#?\s*\d+/g, '').match(/\$\s?([\d,]+(?:\.\d+)?)\s*(k)?|\b(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d\d)\b/) || []);
  const amount = money[0] ? parseFloat((money[1] || money[3]).replace(/,/g, '')) * (money[2] ? 1000 : 1) : null;
  const line = (t.match(/\b([TC]\d+)\b/i) || [])[1], mo = MONTHS.findIndex(m => new RegExp('\\b' + (m === 'may' ? '(in|for|through) may' : m) + '\\b').test(l));
  let through; if (mo >= 0) { let y = +today.slice(0, 4); if (mo + 1 > +today.slice(5, 7)) y--; through = new Date(Date.UTC(y, mo + 1, 0)).toISOString().slice(0, 10); }
  if (has(/^reset(\s+(everything|all|it all|the sample|sample data|the sample data|my changes|this|firmops))?[.!]?$/)) return S('reset');
  if (has(/^(help|what can)/)) return S('help');
  if (has(/\bmy password\b/)) return S('people', { mode: 'password' }); if (has(/\b(sign-?ins?|sign in history|access log)\b/)) return S('people', { mode: 'signins' });
  if (has(/\b(logins?|users?|passwords?|staff)\b/) || has(/\b(show|list|manage|add|invite|remove)\b.*\b(people|person|employee)\b/) || has(/^invite\b/)) { const who = (l.match(/[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}/) || [])[0] || (t.match(/(?:reset|turn (?:off|on)|change|disable|remove)\s+(.+?)(?:'s)?\s+(?:login|password|roles?)/i) || [])[1] || ''; return S('people', has(/\b(add|invite|new|create)\b/) ? { mode: 'add', who } : { who }); }
  if (has(/\b(import|migrate|bring over|load)\b/) && has(/\b(data|firm|clients|balances|files|system)\b/)) return S('import_data');
  if (has(/\b(start|set ?up|create|use|add)\b.*\b(my|own|our|a new)\b.*\bfirm\b/)) return S('start_firm', { name: (t.match(/\b(?:called|named)\s+(.+?)[.]?$/i) || [])[1] || '' });
  const B = (l.match(/\bb-?(\d+)\b/) || l.match(/\bbill\s*#?\s*(\d{1,3})\b/) || [])[1], because = (t.match(/\b(?:because|reason:?|note:?)\s+(.+)$/i) || [])[1] || '';
  if (B && !line) { if (has(/\bapprove\b/)) return S('approve_bill', { bill: B }); if (has(/\breject\b/)) return S('reject_bill', { bill: B, note: because }); if (has(/\bpay\b/)) return S('pay_bill', { bill: B }); return S('payables'); }
  if (has(/\b(enter|add|record|log)\b.*\bbill from\b/) || has(/\b(enter|add|record)\b.*\bvendor (bill|invoice)\b/)) return S('enter_bill', { vendor: (t.match(/\bfrom\s+(.+?)(?:\s+(?:for|number|invoice|due|dated)\b|[,$]|$)/i) || [])[1] || '', amount, number: (t.match(/\b(?:number|invoice|no\.?|#)\s*#?([A-Z0-9-]*\d[A-Z0-9-]*)/i) || [])[1] || '', description: (t.match(/\bfor\s+(?!\$)(.+?)(?:,|$)/i) || [])[1] || '' });
  if (has(/\b(payables?|vendor bills?|bills to pay|accounts payable)\b/)) return S('payables');
  if (has(/\bbank statement\b/) || has(/\b(enter|record)\b.*\bstatement\b/)) return S('record_statement', { balance: amount, date: (l.match(/\d{4}-\d\d-\d\d/) || [])[0] });
  if (has(/\bledes\b/) || (inv && has(/\bexport\b/))) return S('ledes', { invoice: inv });
  if (inv && has(/\bwrite[- ]?off\b|\bwrite\b.*\boff\b/)) return S('write_off', { invoice: inv, amount, reason: because });
  if (inv && (has(/\bcourtesy\b/) || has(/\bdiscount\b/) || has(/%.*\boff\b/))) return S('courtesy_discount', { invoice: inv, percent: (l.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)/) || [])[1], amount, reason: because });
  if (inv && has(/\b(note|follow ?up|remind)\b/)) return S('collection_note', { invoice: inv, note: (t.match(/\bnote\b.*?(?::|that|saying)\s*(.+)$/i) || [])[1] || '', follow_up: (l.match(/\d{4}-\d\d-\d\d/) || [])[0] });
  if (has(/\b(reopen|re-open)\b/)) return S('reopen_matter', { matter: t, note: because });
  if (has(/^close\b/)) return S('close_matter', { matter: t, note: because });
  if (has(/\b(add|new|hire)\b.*\btimekeeper\b/)) return S('add_timekeeper', { name: ((t.match(/\btimekeeper\b[:,]?\s*(?:named|called)?\s*([A-Z][\w.' -]+?)(?=,|\s+(?:at|as)\b|\s*\$|$)/i) || [])[1] || '').trim(), title: (l.match(/\b(partner|counsel|associate|paralegal)\b/) || [])[1], rate: amount });
  if (has(/\btimekeepers\b/)) return S('timekeepers');
  if (!line && has(/\brate\b/) && !has(/\bcap\b/) && has(/\b(change|set|raise|update|edit)\b/) && findTk(s, t)) return S('edit_timekeeper', { timekeeper: t, rate: amount });
  if (!line && has(/\b(change|set|edit|update|raise|lower)\b/) && has(/\b(guidelines?|rate cap|cost cap|threshold|billing rules)\b/)) return S('edit_guidelines', { client: t, ...(has(/rate cap/) ? { rate_cap: amount } : has(/cost cap/) ? { cost_cap: amount } : has(/threshold/) ? { approval_threshold: amount } : {}) });
  if (has(/\breport\b/)) return S('report', { client: t.replace(/\breport\b/ig, ''), ...(through ? { from: through.slice(0, 8) + '01', to: through } : {}) });
  const W = (l.match(/\bw-?(\d+)\b/) || [])[1], DN = (l.match(/\bd-(\d+)\b/) || [])[1];
  const doc1 = W ? 'W-' + W : (l.match(/\bl-(\d+)\b/) || [])[1] ? 'L-' + l.match(/\bl-(\d+)\b/)[1] : '';
  if (has(/\brelease\b/) && (doc1 || has(/\b(document|file|letter|chronology)\b/))) return S('release_file', { id: doc1 }); if (has(/\bcover email\b/) || (has(/\be-?mail\b/) && doc1)) return S('cover_email', { id: doc1, to: (l.match(/[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}/g) || []).join(', ') }); if (has(/\b(case file|case package|export the case)\b/)) return S('case_file');
  if (has(/\bchronolog/) || W) { const g = W ? { id: W } : {}, n = (l.match(/\bentry\s*#?\s*(\d+)/) || [])[1]; if (n && has(/\bclear\b/)) return S('clear_entry', { ...g, entry: n, note: (t.match(/\bbecause\s+(.+)$/i) || [])[1] || '' }); if (n && has(/\b(remove|delete|drop)\b/)) return S('remove_entry', { ...g, entry: n, note: (t.match(/\bbecause\s+(.+)$/i) || [])[1] || '' }); if (n) return S('edit_entry', { ...g, entry: n }); if (has(/\bapprove\b/)) return S('approve_chronology', g); if (has(/\b(submit|send)\b/)) return S('submit_chronology', g); if (has(/\breturn\b/)) return S('return_chronology', { ...g, note: (t.match(/\bbecause\s+(.+)$/i) || [])[1] || '' }); if (has(/\bplaybook\b/)) return S('playbooks'); if (has(/\b(start|build|create|draft|make|prepare|generate|run)\b/)) return S('start_chronology', { matter: findMatters(s, t.replace(/\b(medical|chronology)\b/ig, '')).length ? t.replace(/\b(medical|chronology)\b/ig, '') : '' }); return S(W ? 'chronology' : 'chronologies', g); }
  if (DN) return S('document', { doc: DN, page: (l.match(/\bpage\s*(\d+)/) || [])[1] });
  const MB = (l.match(/\bm-(\d+)\b/) || [])[1], LT = (l.match(/\bl-(\d+)\b/) || [])[1], bec = (t.match(/\b(?:because|note:?)\s+(.+)$/i) || [])[1] || '';
  if (has(/\btemplates?\b/)) return S(has(/\b(edit|change|update)\b/) ? 'edit_template' : 'templates', { template: t });
  if (has(/\b(discovery|checklist)\b/) && !has(/\bplaybook\b/)) return S('discovery');
  if (MB || has(/\bmedical bills?\b/) || has(/\bbill review\b/)) { const g = MB ? { id: MB } : {}, c = (l.match(/\bcharge\s*#?\s*(\d+)/) || [])[1]; if (c && has(/\b(accept|exclude)\b/)) return S('decide_charge', { ...g, charge: c, decision: has(/\baccept\b/) ? 'accept' : 'exclude', note: bec }); if (has(/\bfinish\b/)) return S('finish_bill_review', g); if (has(/\b(start|review|check|verify|audit)\b/) && !MB && !has(/\bplaybook\b/)) return S('start_bill_review'); if (!has(/\bplaybook\b/)) return S(MB ? 'bill_review' : 'medical_bills', g); }
  if (LT || has(/\bdemand\b/)) { const g = LT ? { id: LT } : {}; if (has(/\bplaybook\b/)) return S(has(/\b(edit|change|update)\b/) ? 'edit_playbook' : 'playbooks', { playbook: 'demand' }); if (has(/\bapprove\b/)) return S('approve_letter', g); if (has(/\breturn\b/)) return S('return_letter', { ...g, note: bec }); if (has(/\b(submit|send)\b/)) return S('submit_letter', g); if (has(/\bset\b/) || (amount && has(/\bfor\b/))) return S('set_demand', { ...g, amount }); if (has(/\b(draft|start|write|create|prepare|generate)\b/)) return S('start_letter'); return S(LT ? 'letter' : 'letters', g); }
  if (has(/\bplaybooks?\b/)) return S(has(/\b(edit|change|update)\b/) ? 'edit_playbook' : 'playbooks', { playbook: t });
  if (has(/\bclassify\b/)) return S('classify_records'); if (has(/\b(add|upload)\b.*\b(records?|documents?)\b/)) return S('add_record'); if (has(/\b(medical records|documents|records)\b/)) return S('documents'); if (has(/\bcase (context|facts)\b/)) return S(has(/\b(edit|change|update)\b/) ? 'edit_context' : 'context');
  if (has(/^(home|menu|modules|all modules|start)\b/)) return S('home');
  const req = (l.match(/\bin[- ]?(\d+)\b/) || l.match(/\b(?:intake|request)\s*#?\s*(\d+)/) || [])[1], why = (t.match(/\b(?:because|reason:?|note:?)\s+(.+)$/i) || [])[1] || '';
  if (req && has(/\b(approve|open|clear)\b/)) return S('approve_intake', { request: req, note: why });
  if (req && has(/\b(decline|reject)\b/)) return S('decline_intake', { request: req, note: why });
  if (req && has(/\bcredit\b/)) { if (has(/\bwaive\b/)) return S('update_intake', { request: req, credit_required: false, note: why }); if (has(/\b(fail|failed|did not|didn'?t)\b/)) return S('update_intake', { request: req, credit_result: 'failed' }); if (has(/\b(pass|passed|cleared)\b/)) return S('update_intake', { request: req, credit_result: 'passed' }); }
  if (req && has(/\bretainer\b/)) { if (has(/\bwaive\b/)) return S('update_intake', { request: req, retainer: 0, note: why }); if (amount) return S('update_intake', { request: req, retainer: amount }); }
  if (req && has(/\bletter\b/) && has(/\bsigned\b/)) return S('update_intake', { request: req, letter_signed: true, letter_signed_by: (t.match(/\bsigned by\s+(.+?)(?:\s+(?:on|today|yesterday)\b|[.,]|$)/i) || [])[1] || '', letter_date: (l.match(/\d{4}-\d\d-\d\d/) || [])[0] });
  if (req) return S('request', { request: req });
  const cf = t.match(/\bconflicts?\b.*?\b(?:for|on|against|with)\s+(.+?)[?.]?$/i); if (cf) return S('conflicts', { name: cf[1] });
  if (has(/\b(open|new|start|create|add|set ?up|onboard)\b.*\b(matter|client|case)\b/) && !has(/\binvoice|\bunbilled/)) {
    const body = t.replace(/^.*?\b(matter|client|case)\b/i, ' '), end = '(?=\\s+(?:against|versus|vs\\.?|about|regarding|called|named)\\b|[:,]|$)', g = r => ((body.match(new RegExp(r + '\\s+(.+?)' + end, 'i')) || [])[1] || '').trim();
    const cl = g('\\bfor') || (/\bclient\b/i.test(t) && !/\bmatter\b/i.test(t) ? (body.match(new RegExp('^\\s*[:,]?\\s*(?:called|named)?\\s*(.+?)' + end, 'i')) || [])[1] || '' : '');
    return S('new_matter', { client: cl.trim(), adverse: g('\\b(?:against|versus|vs\\.?)'), matter_name: g('\\b(?:about|regarding|called|named)') || ((body.match(/:\s*(.+)$/) || [])[1] || '') });
  }
  if (has(/\bintake\b/)) return S('intake');
  if (has(/\bdiscounts?\b/) || has(/%.*\b(off|within \d+ days|(over|above|reach(es)?|at) \$?\d)/)) {
    if (inv) return [];
    const N = x => +x.replace(/,/g, ''), pay = [...l.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)[^%]*?\bwithin\s+(\d+)\s+days?/g)].map(x => ({ within_days: +x[2], percent: +x[1] }));
    const rest = l.replace(/(\d+(?:\.\d+)?)\s*(?:%|percent)[^%]*?\bwithin\s+(\d+)\s+days?/g, ' '), bill = [...rest.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)(?:[^%$\d]*?\b(?:over|above|after|past|at|reach(?:es|ing)?)\s*\$?\s*([\d,]+)\s*(k)?)?/g)].map(x => ({ percent: +x[1], over_fees: x[2] ? N(x[2]) * (x[3] ? 1000 : 1) : 0 }));
    const wipe = has(/\b(remove|delete|clear|no more)\b/);
    if (!pay.length && !bill.length && !wipe && !has(/\b(add|set|give|edit|change|create|offer|new|up)\b/)) return S('discounts');
    return S('set_discount', { matter: t.replace(/\b(discount|tier(ed)?|brackets?|billing|collections?|matter)s?\b/ig, ''), ...(wipe ? { billing_type: 'none', payment_tiers: [] } : {}), ...(bill.length ? { billing_tiers: bill } : {}), ...(pay.length ? { payment_tiers: pay } : {}), ...(has(/\b(client'?s?|year|annual)\b/) && bill.length ? { billing_basis: 'client_year' } : {}), ...(has(/\b(brackets?|marginal)\b/) ? { billing_method: 'bracket' } : has(/first dollar|retroactive/) ? { billing_method: 'whole' } : {}) });
  }
  if (has(/\b(what'?s|what is) (next|waiting|on my)|\bqueue\b|to ?do/)) return S('queue');
  const jeN = l.match(/\bje[- ]?(\d+)/);
  if (has(/\b(reverse|undo)\b/) && jeN) return S('reverse_entry', { entry: jeN[1], reason: (t.match(/\b(?:because|reason:?)\s+(.+)$/i) || [])[1] || '' });
  const hrs = l.match(/(\d*\.?\d+)\s*(h|hr|hrs|hour|hours)\b/);
  if (line && has(/\b(change|set|edit|update|cut|reduce|cap)\b/)) {
    const cd = (t.match(/\bto\s+([A-Z]{1,2}\d{3})\b/i) || [])[1]; if (cd && has(/\bcode\b/)) return S('edit_line', { line, [has(/\btask\b/) ? 'task_code' : has(/\bactivity\b/) ? 'activity_code' : 'expense_code']: cd });
    const nv = t.match(/narrative\s+(?:to|:)\s*["“]?(.+?)["”]?$/i); if (nv) return S('edit_line', { line, narrative: nv[1] });
    const v = (l.match(/\bto\s+\$?([\d,]+(?:\.\d+)?)/) || [])[1]; if (v) { const n = +v.replace(/,/g, ''); return S('edit_line', line[0].toUpperCase() === 'C' ? { line, bill_amount: n } : hrs || /hours/.test(l) ? { line, hours: n } : { line, rate: n }); }
  }
  if (has(/^(log|add|record|enter|bill)\b/) && hrs) {
    const d = has(/\byesterday\b/) ? new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10) : (l.match(/\d{4}-\d\d-\d\d/) || [today])[0];
    const nv = t.match(/\b(?:for|:)\s+(?:the\s+)?(.+)$/i); const n = nv ? nv[1].replace(/\s*\b(today|yesterday)\b\.?$/i, '') : '';
    return S('log_time', { matter: t, hours: +hrs[1], date: d, narrative: n && n[0].toUpperCase() + n.slice(1), timekeeper: t });
  }
  if (has(/\btrust\b/) && inv && has(/\b(pay|move|apply|transfer|use)\b/)) return S('pay_from_trust', { invoice: inv, amount });
  if (has(/\bdeposit(ed)?\b/) && amount) return S('trust_deposit', { matter: t, amount });
  if (has(/\btrust\b/) && has(/\b(pay|disburse|send|check)\b/) && amount) return S('trust_disburse', { matter: t, amount, payee: (t.match(/\bto\s+([A-Z][\w .&'-]+?)(?:\s+(?:from|for|out)\b|$)/) || [])[1] });
  if (has(/\b(log|add|record)\b/) && has(/\b(cost|expense|fee|filing|transcript|courier)\b/) && amount) return S('log_cost', { matter: t, amount, description: ((t.match(/\bfor\s+(.+)$/i) || [])[1] || '') });
  if (inv && has(/\b(receive|received|payment|paid|check)\b/) && !has(/\btrust\b/) && has(/\b(receive|received|record|apply)\b/)) return S('receive_payment', { invoice: inv, amount });
  if (inv && has(/\bfix\b/)) return S('fix_violations', { invoice: inv });
  if (inv && has(/\bapprove\b/)) return S('approve_invoice', { invoice: inv });
  if (inv && has(/\b(discard|delete|cancel)\b/)) return S('discard_draft', { invoice: inv });
  if (inv && has(/\bpost\b/)) return S('post_invoice', { invoice: inv });
  if (has(/\b(draft|create|generate|prepare|build)\b/) && has(/\b(invoice|bill|prebill)\b/)) return S('draft_invoice', { matter: t.replace(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/ig, ''), through });
  if (has(/\breconcil/)) return S('trust_rec');
  if (has(/\btrial balance\b/)) return S('trial_balance');
  if (has(/\b(journal|general ledger|gl)\b/)) return S('journal');
  if (has(/\b(aging|overdue|outstanding|unpaid|receivables?|ar)\b/)) return S('aging', { client: t });
  if (has(/\bunbilled\b|\bwip\b/)) return S('unbilled', { by: has(/client/) ? 'client' : has(/matter/) ? 'matter' : 'timekeeper' });
  if (has(/\btrust\b/)) return S('trust_balances');
  if (has(/\b(guideline|rules?|rate cap)/)) return S('guidelines', { client: t });
  if (has(/\b(audit|history|who changed)\b/)) return S('audit');
  if (has(/\bmy (time|hours|entries)\b/)) return S('my_time');
  if (has(/\b(clients|matters)\b/)) return S('clients');
  if (inv) return S('invoice', { invoice: inv });
  if (has(/\binvoices\b/)) return S('invoices', { client: t });
  if (has(/^(show|open|find|look up)\b/) && findMatters(s, t).length) return S('matter', { matter: t });
  return [];
}

/* What one person may hold. A self-hosted server sends this instead of the firm's full records, so a browser never
   receives anything its login could not open. Each part is empty, never missing, so every screen still works. */
const MONEY = ['billing', 'partner', 'trust', 'controller', 'admin'], SEES = {
  cases: VIEWS.documents, money: MONEY, payables: VIEWS.payables, bank: VIEWS.trust_rec, ledger: VIEWS.journal, rates: VIEWS.timekeepers, intake: VIEWS.intake, audit: VIEWS.audit, terms: VIEWS.matter,
};
const CASEWORK = /^(doc|chron|ctx|mb|let|disc|file|pb|tpl)\./;
function project(s, roles, email) {
  const see = k => roles.some(r => SEES[k].includes(r)), o = structuredClone(s), own = [...new Set(roles.map(r => tkOf(s, r, email)).filter(Boolean))]; o.viewer = email;
  if (!see('cases')) { Object.assign(o, { docs: {}, chrons: {}, mbs: {}, letters: {}, disc: {}, released: {}, emails: [], playbooks: structuredClone(L.PLAYBOOKS), templates: structuredClone(L.TEMPLATES) }); for (const m of Object.values(o.matters)) delete m.ctx; }
  if (!see('money')) {
    o.time = Object.fromEntries(Object.entries(o.time).filter(([, t]) => own.includes(t.tk)).map(([k, t]) => [k, { ...t, inv: t.inv ? (s.inv[t.inv].status === 'draft' ? 'draft' : 'billed') : null }]));
    Object.assign(o, { cost: {}, inv: {}, notes: [], trustTx: [] });
  }
  if (!see('terms')) for (const m of Object.values(o.matters)) { delete m.discount; delete m.letter; m.retainer = m.retainer && !m.funded ? 1 : 0; }
  if (!see('payables')) o.bills = {}; if (!see('ledger')) o.je = []; if (!see('bank')) { o.bank = { date: '', balance: 0 }; o.recs = []; } if (!see('intake')) o.intake = {};
  if (!see('rates')) for (const k in o.tks) { if (!own.includes(k)) delete o.tks[k].rate; if (o.tks[k].login !== email) delete o.tks[k].login; }
  if (!see('audit')) o.audit = []; else if (!see('cases')) o.audit = o.audit.filter(a => !CASEWORK.test(a.type));
  return o;
}
const E = { L, I, canImport, project,  addresses, chron, chronFile, billReview, letter, letterFile, checklist, caseFile, lastOf, fileOf, ROLES, ACCOUNTS, CLIENTS: CLIENTS0, MATTERS: MATTERS0, DEFAULTS, intakeNeeds, awaiting, payoff, sayTerms, cleanTerms, discountsGiven, billingDiscount, conflicts, intakeHits, findClient, TKS: TKS0, tkOf, report, ledes, billOpen, findTk, EXPENSE, CAN, VIEWS, WRITES, usd, isDate, attempt, replay, invoice, violations, lineAmt, line, clientOf, trustBal, trialBalance, trustRec, unbilled, aging, resolve, parse, findMatters, acct };
if (typeof module !== 'undefined') module.exports = E; else root.FirmOps = E;
})(typeof window !== 'undefined' ? window : globalThis);
