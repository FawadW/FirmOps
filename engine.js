/* FirmOps engine: every rule and every number lives here. No AI, no page code.
   State is rebuilt by replaying an append-only list of events. Money is integer cents. */
(function (root) {
const ROLES = {
  timekeeper: { name: 'Timekeeper', person: 'Dana Reyes', tk: 'DR' },
  billing: { name: 'Billing specialist', person: 'Theo Grant' },
  partner: { name: 'Billing partner', person: 'Miles Okafor', tk: 'MO' },
  trust: { name: 'Trust accountant', person: 'Lena Voss' },
  controller: { name: 'Controller', person: 'Ruth Adeyemi' },
  admin: { name: 'Administrator', person: 'Avery Quinn' },
};
const ACCOUNTS = {
  1010: ['Operating cash', 'asset'], 1020: ['Trust cash (IOLTA)', 'asset'], 1200: ['Accounts receivable', 'asset'],
  1300: ['Client costs advanced', 'asset'], 2100: ['Client trust liability', 'liability'], 3000: ['Partner capital', 'equity'],
  4000: ['Fee revenue', 'revenue'], 4900: ['Billing discounts', 'contra revenue'], 4910: ['Prompt payment discounts', 'contra revenue'], 5200: ['Client costs written off', 'expense'],
};
const CLIENTS0 = {
  ACM: { name: 'Acme Industrial', rateCap: 65000, minNarr: 40, costCap: 25000, threshold: 500000 },
  HAL: { name: 'Halvorsen Biotech', rateCap: 80000, minNarr: 30, costCap: 50000, threshold: 1500000 },
  CAS: { name: 'Castellan Realty', rateCap: 55000, minNarr: 50, costCap: 15000, threshold: 750000 },
};
const MATTERS0 = {
  'ACM-001': { client: 'ACM', name: 'Supplier contract dispute', words: 'litigation deposition discovery motion supplier', adverse: ['Northgate Components'], lead: 'MO' },
  'ACM-002': { client: 'ACM', name: 'Employment policies', words: 'handbook hr employee', adverse: [], lead: 'MO' },
  'HAL-001': { client: 'HAL', name: 'Patent licensing', words: 'license ip royalty', adverse: ['Veridane Therapeutics'], lead: 'MO' },
  'CAS-001': { client: 'CAS', name: 'Retail lease portfolio', words: 'leases landlord tenant', adverse: [], lead: 'MO' },
};
const TKS = {
  DR: { name: 'Dana Reyes', title: 'Associate', rate: 47500 },
  MO: { name: 'Miles Okafor', title: 'Partner', rate: 72500 },
  JA: { name: 'June Albright', title: 'Paralegal', rate: 24000 },
};
// Who may record what. Checked on every event, not just in the interface.
const CAN = {
  'time.log': ['timekeeper', 'billing', 'partner'], 'cost.log': ['billing', 'controller'],
  'inv.draft': ['billing'], 'line.edit': ['timekeeper', 'billing', 'partner'], 'inv.discard': ['billing', 'partner'],
  'inv.approve': ['billing', 'partner'], 'inv.post': ['billing', 'controller'], 'pay.receive': ['billing', 'controller'],
  'intake.request': ['timekeeper', 'billing', 'partner'], 'matter.discount': ['partner'], 'intake.update': ['billing', 'partner'], 'intake.approve': ['partner'], 'intake.decline': ['partner'],
  'pay.trust': ['trust'], 'trust.deposit': ['trust'], 'trust.disburse': ['trust'], 'je.reverse': ['controller'],
};
const VIEWS = {
  queue: Object.keys(ROLES), help: Object.keys(ROLES), guidelines: Object.keys(ROLES), my_time: ['timekeeper', 'partner'],
  matter: ['billing', 'partner', 'trust', 'controller'], invoice: ['billing', 'partner', 'trust', 'controller'],
  invoices: ['billing', 'partner', 'trust', 'controller'], unbilled: ['billing', 'partner', 'controller'],
  aging: ['billing', 'partner', 'controller'], trust_balances: ['billing', 'partner', 'trust', 'controller'],
  trust_rec: ['trust', 'controller'], trial_balance: ['controller'], journal: ['controller', 'trust'], audit: ['partner', 'controller'],
};
const DEFAULTS = { rateCap: 72500, minNarr: 30, costCap: 50000, threshold: 1000000 };
VIEWS.discounts = ['billing', 'partner', 'controller'];
VIEWS.home = VIEWS.clients = VIEWS.queue; VIEWS.intake = VIEWS.request = VIEWS.conflicts = ['timekeeper', 'billing', 'partner'];
for (const t of [CAN, VIEWS]) for (const k in t) if (!t[k].includes('admin')) t[k] = [...t[k], 'admin'];
class Rule extends Error {}
const no = m => { throw new Rule(m); };
const usd = c => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const amt = a => (Number.isSafeInteger(a) && a > 0) ? a : no('The amount has to be more than $0.00.');

const blank = () => ({ clients: structuredClone(CLIENTS0), matters: structuredClone(MATTERS0), intake: {}, time: {}, cost: {}, inv: {}, je: [], trustTx: [], audit: [], n: { in: 0, t: 0, c: 0, inv: 1040, je: 0 }, bank: { date: '2026-12-18', balance: 5930000 } });
const clientOf = (s, m) => s.clients[s.matters[m].client];
const lineAmt = l => l.id[0] === 'T' ? Math.round(l.hours * l.rate) : l.bill;
const line = (s, id) => s.time[id] || s.cost[id];
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const pctOf = (cents, pct) => Math.round(cents * Math.round(pct * 100) / 10000);
/* Discounts. Terms live on the matter. Fees only: client costs are passed through at cost.
   Volume counts fees before discounts on approved and posted invoices.
   'whole': reaching a tier applies its percentage to every fee on this matter in the period, back to the first
   dollar, so the invoice that reaches it also carries a catch-up for earlier invoices. Nothing is ever clawed back.
   'bracket': each percentage applies only to the fees inside its tier. */
function volume(s, i, basis, year) {
  const f = x => x.lines.filter(l => l[0] === 'T').reduce((b, l) => b + lineAmt(s.time[l]), 0), v = { prior: 0, own: 0, given: 0 };
  for (const x of Object.values(s.inv)) {
    if (x.n === i.n || !['approved', 'posted', 'paid'].includes(x.status)) continue;
    if (basis === 'client' ? s.matters[x.matter].client !== s.matters[i.matter].client || (x.date || x.approvedOn || '').slice(0, 4) !== year : x.matter !== i.matter) continue;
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
  return { billing: { kind: b.kind, basis: b.basis === 'client' ? 'client' : 'matter', method: b.method === 'whole' ? 'whole' : 'bracket', tiers }, collection: coll };
}
function sayTerms(d) {
  const b = d?.billing, c = d?.collection || [], out = [];
  if (b?.tiers.length) out.push(b.kind === 'flat' ? `${b.tiers[0].pct}% off all fees` : (b.method === 'whole' ? b.tiers.map(t => t.over ? `${t.pct}% off all fees, back to the first dollar, once they reach ${usd(t.over)}` : `${t.pct}% off all fees`) : b.tiers.map((t, k) => `${t.pct}% off fees ${b.tiers[k + 1] ? `from ${usd(t.over)} to ${usd(b.tiers[k + 1].over)}` : `over ${usd(t.over)}`}`)).join(', ') + (b.basis === 'client' ? ', counting all of the client\'s matters this calendar year' : ', counting fees billed on this matter to date'));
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
  const fees = lines.filter(l => l.id[0] === 'T').reduce((a, l) => a + lineAmt(l), 0);
  const costs = lines.filter(l => l.id[0] === 'C').reduce((a, l) => a + l.bill, 0);
  const writeoff = lines.filter(l => l.id[0] === 'C').reduce((a, l) => a + l.amount - l.bill, 0);
  const disc = i.disc || (i.status === 'draft' ? billingDiscount(s.matters[i.matter].discount?.billing, volume(s, i, s.matters[i.matter].discount?.billing?.basis, (i.drafted || i.through).slice(0, 4)), fees) : { amount: 0, parts: [], prior: 0 });
  const netFees = fees - disc.amount, coll = i.coll || (i.status === 'draft' ? s.matters[i.matter].discount?.collection : null) || [];
  const total = netFees + costs, live = i.status === 'posted' || i.status === 'paid';
  const v = lines.flatMap(l => violations(s, l).map(x => ({ ...x, line: l.id })));
  return { ...i, lines, fees, disc, netFees, coll, costs, writeoff, total, balance: live ? total - i.paid : 0, violations: v, needsPartner: total > clientOf(s, i.matter).threshold };
}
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
const GENERIC = new Set('the and of for a an inc llc llp ltd corp co company group holdings partners services international global national industries industrial solutions systems usa new'.split(' '));
const sig = t => (String(t || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2 && !GENERIC.has(w));
const norm = t => (String(t || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !/^(the|inc|llc|llp|ltd|corp|co)$/.test(w)).join(' ');
function conflicts(s, names, skip) {
  const book = [];
  for (const k in s.clients) book.push({ name: s.clients[k].name, role: 'client', where: 'Current client', code: k });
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
  return opts.find(c => !s.clients[c]) || no('There are no client codes left for that name.');
}
// What still stands between a request and an open matter. The letter is always required; the rest is set per matter.
const intakeNeeds = i => [!i.letter && 'a signed engagement letter', i.needCredit && i.credit !== 'passed' && (i.credit === 'failed' ? 'a passed credit check (the last one did not pass)' : 'a passed credit check')].filter(Boolean);
const awaiting = (s, m) => s.matters[m].retainer && !s.matters[m].funded ? s.matters[m].retainer : 0;
const isOpen = (s, m) => { const r = awaiting(s, m); if (r) no(`${m} is waiting on its ${usd(r)} retainer. It has ${usd(trustBal(s, m))} in trust so far, and opens for time and costs once the full amount is in.`); };
const needIn = (s, id) => (Object.hasOwn(s.intake, id) && s.intake[id]) || no(`There is no intake request ${id}.`);
const DO = {
  'matter.discount'(s, a) {
    needM(s, a.matter); const t = cleanTerms(a), old = s.matters[a.matter].discount;
    if (JSON.stringify(old || { billing: { kind: 'none', basis: t.billing.basis, method: t.billing.method, tiers: [] }, collection: [] }) === JSON.stringify(t)) no('Those are already the discount terms on this matter.');
    s.matters[a.matter].discount = t; const say = sayTerms(t);
    return say.length ? `Set discounts on ${a.matter}: ${say.join('; ')}` : `Removed discounts from ${a.matter}`;
  },
  'intake.request'(s, a, ev) {
    const txt = (v, n) => String(v || '').trim().slice(0, n), name = txt(a.name, 80), matter = txt(a.matter, 100);
    const adverse = [...new Set((Array.isArray(a.adverse) ? a.adverse : []).map(x => txt(x, 80)).filter(Boolean))].slice(0, 20);
    if (a.client ? !Object.hasOwn(s.clients, a.client) : !name) no(a.client ? 'I could not find that client.' : 'What is the new client\'s name?');
    if (!a.client && !/[a-z]/i.test(name)) no('The client name needs at least one letter.');
    if (!matter) no('What is the matter called?');
    if (!TKS[a.lead]) no('Who is the lead timekeeper?');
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
    needM(s, a.matter); isOpen(s, a.matter); if (!TKS[a.tk]) no('Which timekeeper is this for?');
    if (ROLES[ev.role].tk && ROLES[ev.role].tk !== a.tk) no('You can only log your own time.');
    if (!(a.hours > 0 && a.hours <= 24) || Math.abs(a.hours * 10 - Math.round(a.hours * 10)) > 1e-6) no('Hours must be in tenths, from 0.1 to 24.');
    if (!isDate(a.workDate)) no('That work date is not valid.');
    if (a.workDate > ev.date) no('Time cannot be logged for a future date.');
    const day = Object.values(s.time).filter(t => t.tk === a.tk && t.date === a.workDate).reduce((x, t) => x + t.hours, 0);
    if (day + a.hours > 24) no(`${TKS[a.tk].name} would have more than 24 hours on ${a.workDate}.`);
    if (typeof a.narrative !== 'string' || !a.narrative.trim()) no('A time entry needs a narrative.');
    const id = 'T' + (++s.n.t);
    s.time[id] = { id, matter: a.matter, tk: a.tk, date: a.workDate, hours: Math.round(a.hours * 10) / 10, rate: TKS[a.tk].rate, narrative: a.narrative.trim().slice(0, 600), inv: null };
    return `Logged ${id}: ${a.hours} h on ${a.matter} for ${TKS[a.tk].name}`;
  },
  'cost.log'(s, a, ev) {
    needM(s, a.matter); isOpen(s, a.matter); amt(a.amount); if (!isDate(a.costDate) || a.costDate > ev.date) no('That cost date is not valid.');
    if (!String(a.desc || '').trim()) no('A cost needs a description.');
    const id = 'C' + (++s.n.c);
    s.cost[id] = { id, matter: a.matter, date: a.costDate, amount: a.amount, bill: a.amount, narrative: String(a.desc).trim().slice(0, 300), inv: null };
    post(s, ev, `${id} ${s.cost[id].narrative}`, [[1300, a.amount, 0], [1010, 0, a.amount]], id);
    return `Recorded cost ${id}: ${usd(a.amount)} on ${a.matter}`;
  },
  'line.edit'(s, a, ev) {
    if (!Array.isArray(a.edits) || !a.edits.length) no('There is nothing to change.');
    const out = [], next = a.edits.map(e => {
      const l = line(s, e.id) || no(`There is no line ${e.id}.`);
      if (l.inv && s.inv[l.inv].status !== 'draft') no(`${l.id} is on invoice ${l.inv}, which is ${s.inv[l.inv].status}. Only draft invoices can be edited.`);
      if (ev.role === 'timekeeper' && (l.tk !== ROLES.timekeeper.tk || l.inv)) no('You can only edit your own time before it is on an invoice.');
      const u = { ...l };
      if (e.rate != null) { if (l.id[0] !== 'T' || !(Number.isSafeInteger(e.rate) && e.rate > 0)) no('That rate is not valid.'); if (e.rate > TKS[l.tk].rate) no(`${TKS[l.tk].name}'s standard rate is ${usd(TKS[l.tk].rate)}. A line cannot go above it.`); u.rate = e.rate; out.push(`${l.id} rate ${usd(l.rate)} to ${usd(e.rate)}`); }
      if (e.hours != null) { if (l.id[0] !== 'T' || !(e.hours > 0 && e.hours <= 24) || Math.abs(e.hours * 10 - Math.round(e.hours * 10)) > 1e-6) no('Hours must be in tenths, from 0.1 to 24.'); u.hours = Math.round(e.hours * 10) / 10; out.push(`${l.id} hours ${l.hours} to ${u.hours}`); }
      if (e.narrative != null) { if (!String(e.narrative).trim()) no('A narrative cannot be blank.'); u.narrative = String(e.narrative).trim().slice(0, 600); out.push(`${l.id} narrative changed from "${l.narrative}"`); }
      if (e.bill != null) { if (l.id[0] !== 'C' || !(Number.isSafeInteger(e.bill) && e.bill >= 0 && e.bill <= l.amount)) no('The billed amount must be between $0.00 and the original cost.'); u.bill = e.bill; out.push(`${l.id} billed ${usd(l.bill)} to ${usd(e.bill)}`); }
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
    const disc = billingDiscount(terms?.billing, volume(s, i, terms?.billing?.basis, ev.date.slice(0, 4)), i.fees), total = i.netFees + i.disc.amount - disc.amount + i.costs;
    if (total > clientOf(s, i.matter).threshold && !['partner', 'admin'].includes(ev.role)) no('This invoice is over the client\'s threshold, so the billing partner has to approve it.');
    Object.assign(s.inv[i.n], { status: 'approved', approvedBy: ev.role, approvedOn: ev.date, disc, coll: structuredClone(terms?.collection || []) });
    return `Approved invoice ${i.n} at ${usd(total)}` + (disc.amount ? ` after a ${usd(disc.amount)} discount` : '');
  },
  'inv.post'(s, a, ev) {
    const i = need(s, a.inv); if (i.status !== 'approved') no(i.status === 'draft' ? `Invoice ${i.n} has to be approved before it can post.` : `Invoice ${i.n} is already ${i.status}.`);
    const id = post(s, ev, `Invoice ${i.n}, ${clientOf(s, i.matter).name}`, [[1200, i.total, 0], [4900, i.disc.amount, 0], [5200, i.writeoff, 0], [4000, 0, i.fees], [1300, 0, i.costs + i.writeoff]], 'inv:' + i.n);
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
    needM(s, a.matter); amt(a.amount);
    const id = post(s, ev, `Trust deposit, ${a.matter}`, [[1020, a.amount, 0], [2100, 0, a.amount]]);
    s.trustTx.push({ je: id, date: ev.date, matter: a.matter, amount: a.amount, desc: a.memo || 'Deposit', cleared: !!(a.cleared && ev.seed) });
    const w = awaiting(s, a.matter), full = w && trustBal(s, a.matter) >= w; if (full) s.matters[a.matter].funded = true;
    return `Deposited ${usd(a.amount)} to ${a.matter} trust` + (full ? `. The retainer is in, so ${a.matter} is open for time and costs` : '');
  },
  'trust.disburse'(s, a, ev) {
    needM(s, a.matter); amt(a.amount); if (!String(a.payee || '').trim()) no('Who is being paid?');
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
    if (k === 'inv' && s.inv[r].paid) no(`Invoice ${r} has payments on it. Reverse those first.`);
    if (/^C\d/.test(k) && s.cost[k].inv) no(`${k} is on invoice ${s.cost[k].inv}. Take care of that invoice first.`);
    if (t && t.amount > 0 && trustBal(s, t.matter) < t.amount) no(`Some of that deposit has been spent. Reversing it would overdraw ${t.matter} trust.`);
    const id = post(s, ev, `Reversal of ${j.id}: ${String(a.reason).trim().slice(0, 200)}`, j.lines.map(l => [l.a, l.cr, l.dr]));
    s.je[s.je.length - 1].reverses = j.id; j.reversed = id;
    if (t) s.trustTx.push({ je: id, date: ev.date, matter: t.matter, amount: -t.amount, desc: `Reversal of ${j.id}`, cleared: false });
    if (t && s.matters[t.matter].retainer && trustBal(s, t.matter) < s.matters[t.matter].retainer && ![...Object.values(s.time), ...Object.values(s.cost)].some(x => x.matter === t.matter)) s.matters[t.matter].funded = false;
    if (k === 'inv') { for (const x of s.inv[r].lines) line(s, x).inv = null; Object.assign(s.inv[r], { status: 'reversed', lines: [] }); }
    if (k === 'pay') { const amount = j.lines.find(l => l.a === 1200).cr; s.inv[r].paid -= amount; s.inv[r].payDisc = (s.inv[r].payDisc || 0) - (j.lines.find(l => l.a === 4910)?.dr || 0); s.inv[r].status = 'posted'; }
    if (/^C\d/.test(k)) delete s.cost[k];
    return `Reversed ${j.id}`;
  },
};
function settle(s, n, a, d = 0) { s.inv[n].paid += a + d; s.inv[n].payDisc = (s.inv[n].payDisc || 0) + d; if (invoice(s, n).balance === 0) s.inv[n].status = 'paid'; }

function apply(s, ev) {
  if (!Object.hasOwn(DO, ev.type) || (ev.type === 'open' && !ev.seed)) no('I do not have an action for that.');
  if (!ROLES[ev.role]) no('That role does not exist.');
  if (!ev.seed && !CAN[ev.type].includes(ev.role)) no(`${ROLES[ev.role].name}s cannot do that.`);
  const j = s.je.length, text = DO[ev.type](s, ev.args || {}, ev);
  s.audit.push({ date: ev.date, at: ev.at || null, role: ev.role, text, je: s.je.slice(j).map(x => x.id) });
  return { text, je: s.je.slice(j) };
}
// Work on a copy so a refused event can never leave a half-finished change.
function attempt(s, ev) {
  const c = structuredClone(s);
  try { return { ok: true, state: c, ...apply(c, ev) }; }
  catch (e) { if (e instanceof Rule) return { ok: false, error: e.message }; throw e; }
}
function replay(events) {
  let s = SEEDED, skipped = 0;
  s = structuredClone(s);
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
    const k = by === 'client' ? clientOf(s, l.matter).name : by === 'matter' ? l.matter + ' ' + s.matters[l.matter].name : l.tk ? TKS[l.tk].name : null;
    if (!k) continue; const r = g[k] = g[k] || { name: k, hours: 0, amount: 0 };
    r.hours = Math.round((r.hours + (l.hours || 0)) * 10) / 10; r.amount += lineAmt(l);
  }
  return Object.values(g).sort((a, b) => b.amount - a.amount);
}
function aging(s, today) {
  return Object.values(s.inv).filter(i => i.status === 'posted').map(i => { const v = invoice(s, i.n); return { n: i.n, client: clientOf(s, i.matter).name, age: Math.max(0, days(i.date, today)), balance: v.balance }; }).sort((a, b) => b.age - a.age);
}

/* Turning a request (from the AI or the built-in parser) into something checked. */
// Discounts actually given, by matter, from what has posted.
function discountsGiven(s) {
  return Object.keys(s.matters).map(m => { const iv = Object.values(s.inv).filter(i => i.matter === m && ['posted', 'paid'].includes(i.status)).map(i => invoice(s, i.n)); return { m, terms: sayTerms(s.matters[m].discount), fees: iv.reduce((a, i) => a + i.fees, 0), billing: iv.reduce((a, i) => a + i.disc.amount, 0), collection: iv.reduce((a, i) => a + (i.payDisc || 0), 0) }; });
}
const WRITES = {
  set_discount: 'matter.discount',
  log_time: 'time.log', log_cost: 'cost.log', new_matter: 'intake.request', update_intake: 'intake.update', approve_intake: 'intake.approve', decline_intake: 'intake.decline', draft_invoice: 'inv.draft', edit_line: 'line.edit', fix_violations: 'line.edit', approve_invoice: 'inv.approve', discard_draft: 'inv.discard',
  post_invoice: 'inv.post', pay_from_trust: 'pay.trust', receive_payment: 'pay.receive', trust_deposit: 'trust.deposit', trust_disburse: 'trust.disburse', reverse_entry: 'je.reverse',
};
const words = t => String(t || '').toLowerCase().match(/[a-z0-9]+/g) || [];
function findMatters(s, q) {
  const id = String(q || '').toUpperCase().match(/\b([A-Z]{3})[- ]?0*(\d{1,3})\b/);
  if (id && Object.hasOwn(s.clients, id[1])) { const m = id[1] + '-' + id[2].padStart(3, '0'); return s.matters[m] ? [m] : []; }
  const w = new Set(words(q)); let best = 0, hit = [];
  for (const m in s.matters) {
    const cl = sig(clientOf(s, m).name).some(x => w.has(x)) ? 10 : 0;
    const sc = cl + [...new Set(sig(s.matters[m].name + ' ' + (s.matters[m].words || '')))].filter(x => w.has(x)).length;
    if (sc > best) { best = sc; hit = [m]; } else if (sc && sc === best) hit.push(m);
  }
  return hit;
}
// Only an existing client when every distinctive word matches, so "Acme Robotics" is not mistaken for Acme Industrial.
function findClient(s, q) { const w = sig(q); if (Object.hasOwn(s.clients, String(q || '').toUpperCase())) return String(q).toUpperCase(); if (!w.length) return null; const hit = Object.keys(s.clients).filter(k => { const n = words(s.clients[k].name); return norm(q) === norm(s.clients[k].name) || words(norm(q)).every(x => n.includes(x)); }); return hit.length === 1 ? hit[0] : null; }
const findTk = q => { const w = words(q); return Object.keys(TKS).find(k => k.toLowerCase() === String(q || '').toLowerCase() || words(TKS[k].name).some(n => w.includes(n))); };
const cents = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) : null; };
const invNo = v => { const m = String(v ?? '').match(/\d+/); return m ? +m[0] : null; };

function resolve(s, role, step, today) {
  const a = step.args || {}, act = step.action, say = text => ({ kind: 'say', text });
  const pick = q => {
    if (q == null || q === '') return { ask: Object.keys(s.matters), text: 'Which matter is this for?' };
    const m = findMatters(s, q); if (m.length === 1) return { m: m[0] };
    return m.length ? { ask: m, text: 'That client has more than one matter. Which one?' } : { ask: Object.keys(s.matters), text: `I could not match "${String(q).slice(0, 60)}" to a matter. Which one is it?` };
  };
  if (act === 'reset') return { kind: 'reset' };
  if (Object.hasOwn(VIEWS, act)) {
    if (!VIEWS[act].includes(role)) return { kind: 'denied', roles: VIEWS[act].filter(r => r !== 'admin'), step };
    if (act === 'matter') { const p = pick(a.matter); return p.m ? { kind: 'view', view: act, args: { matter: p.m } } : { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' }; }
    if (act === 'invoice') { const n = invNo(a.invoice); if (!n) return { kind: 'view', view: 'invoices', args: {} }; return s.inv[n] ? { kind: 'view', view: act, args: { invoice: n } } : say(`There is no invoice ${n}.`); }
    if (act === 'unbilled') return { kind: 'view', view: act, args: { by: ['client', 'matter'].includes(a.by) ? a.by : 'timekeeper' } };
    if (act === 'request') { const n = invNo(a.request); return n && s.intake['IN-' + n] ? { kind: 'view', view: act, args: { request: 'IN-' + n } } : { kind: 'view', view: 'intake', args: {} }; }
    if (act === 'conflicts') return String(a.name || '').trim() ? { kind: 'view', view: act, args: { name: String(a.name).trim().slice(0, 80) } } : say('Which name should I check?');
    if (act === 'guidelines') { const m = findMatters(s, a.client); return { kind: 'view', view: act, args: { client: m.length ? s.matters[m[0]].client : null } }; }
    return { kind: 'view', view: act, args: {} };
  }
  const type = Object.hasOwn(WRITES, act) && WRITES[act]; if (!type) return say('I do not have an action for that yet.');
  if (!CAN[type].includes(role)) return { kind: 'denied', roles: CAN[type].filter(r => r !== 'admin'), step };
  const ev = args => ({ kind: 'propose', ev: { type, role, date: today, args } });
  if (act === 'new_matter') {
    const k = findClient(s, a.client), caps = { ...DEFAULTS };
    for (const [f, t] of [['rate_cap', 'rateCap'], ['cost_cap', 'costCap'], ['approval_threshold', 'threshold']]) if (cents(a[f]) > 0) caps[t] = cents(a[f]);
    if (Number.isInteger(+a.min_narrative) && +a.min_narrative > 0) caps.minNarr = +a.min_narrative;
    const adverse = (Array.isArray(a.adverse) ? a.adverse : String(a.adverse || '').split(/[,;]/)).map(x => String(x).trim()).filter(Boolean);
    return ev({ client: k, name: k ? '' : String(a.client || '').slice(0, 80), contact: String(a.contact || ''), matter: String(a.matter_name || ''), practice: String(a.practice || ''), adverse, lead: findTk(a.lead) || 'MO', caps, needCredit: a.credit_check === true, retainer: cents(a.retainer) > 0 ? cents(a.retainer) : 0 });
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
    const p = pick(a.matter); if (!p.m) return { kind: 'choose', text: p.text, options: p.ask, step, key: 'matter' };
    const matter = p.m, d = isDate(a.date) ? a.date : today;
    if (act === 'set_discount') {
      const cur = s.matters[matter].discount || { billing: { kind: 'none', basis: 'matter', method: 'whole', tiers: [] }, collection: [] }, num = v => { const n = parseFloat(String(v ?? '').replace(/[%$,\s]/g, '')); return isFinite(n) ? n : NaN; };
      const L = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : null, bt = L(a.billing_tiers), pt = L(a.payment_tiers), b = structuredClone(cur.billing);
      if (a.billing_type === 'none') { b.kind = 'none'; b.tiers = []; }
      else if (bt?.length) { b.tiers = bt.map(t => ({ over: cents(t.over_fees ?? 0) ?? NaN, pct: num(t.percent) })).sort((x, y) => x.over - y.over); b.kind = b.tiers.length === 1 && b.tiers[0].over === 0 ? 'flat' : 'tiers'; }
      if (b.kind !== 'tiers') b.method = 'whole';
      if (['whole', 'bracket'].includes(a.billing_method)) b.method = a.billing_method;
      if (a.billing_basis) b.basis = a.billing_basis === 'client_year' ? 'client' : 'matter';
      return ev({ matter, billing: b, collection: pt ? pt.map(t => ({ days: Math.round(num(t.within_days)), pct: num(t.percent) })).sort((x, y) => x.days - y.days) : structuredClone(cur.collection) });
    }
    if (act === 'log_time') { const tk = ROLES[role].tk || findTk(a.timekeeper); if (!tk) return { kind: 'choose', text: 'Whose time is this?', options: Object.keys(TKS), step, key: 'timekeeper' }; return ev({ matter, tk, workDate: d, hours: +a.hours || 0, narrative: String(a.narrative || '') }); }
    if (act === 'log_cost') { const c = cents(a.amount); return c > 0 ? ev({ matter, costDate: d, amount: c, desc: String(a.description || '') }) : say('How much was the cost?'); }
    if (act === 'draft_invoice') return ev({ matter, through: isDate(a.through) ? a.through : today });
    const c = cents(a.amount); if (!(c > 0)) return say('What amount?');
    if (act === 'trust_deposit') return ev({ matter, amount: c, memo: String(a.memo || 'Deposit').slice(0, 120) });
    return String(a.payee || '').trim() ? ev({ matter, amount: c, payee: String(a.payee).slice(0, 120) }) : say('Who is being paid from trust?');
  }
  if (act === 'edit_line') {
    const id = String(a.line || '').toUpperCase().replace(/[^TC0-9]/g, ''); if (!line(s, id)) return say('Which line? Give me its number, like T9 or C2.');
    const e = { id }; if (a.rate != null) e.rate = cents(a.rate); if (a.hours != null) e.hours = +a.hours; if (a.narrative) e.narrative = String(a.narrative); if (a.bill_amount != null) e.bill = cents(a.bill_amount);
    return ev({ edits: [e] });
  }
  if (act === 'reverse_entry') { const n = invNo(a.entry); return !n ? say('Which journal entry? Give me its number, like JE-12.') : ev({ je: 'JE-' + n, reason: String(a.reason || '') }); }
  const n = inv(); if (!n) return a.invoice ? say(`There is no invoice ${invNo(a.invoice) || a.invoice}.`) : say('Which invoice number?');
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
  const inv = (l.match(/\b(1\d{3})\b/) || [])[1], money = (l.replace(/\b(invoice|inv|bill)\s*#?\s*\d+/g, '').match(/\$\s?([\d,]+(?:\.\d+)?)\s*(k)?|\b(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d\d)\b/) || []);
  const amount = money[0] ? parseFloat((money[1] || money[3]).replace(/,/g, '')) * (money[2] ? 1000 : 1) : null;
  const line = (t.match(/\b([TC]\d+)\b/i) || [])[1], mo = MONTHS.findIndex(m => new RegExp('\\b' + (m === 'may' ? '(in|for|through) may' : m) + '\\b').test(l));
  let through; if (mo >= 0) { let y = +today.slice(0, 4); if (mo + 1 > +today.slice(5, 7)) y--; through = new Date(Date.UTC(y, mo + 1, 0)).toISOString().slice(0, 10); }
  if (has(/^reset\b/)) return S('reset');
  if (has(/^(help|what can)/)) return S('help');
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
  if (has(/\b(aging|overdue|outstanding|receivable|ar)\b/)) return S('aging');
  if (has(/\bunbilled\b|\bwip\b/)) return S('unbilled', { by: has(/client/) ? 'client' : has(/matter/) ? 'matter' : 'timekeeper' });
  if (has(/\btrust\b/)) return S('trust_balances');
  if (has(/\b(guideline|rules?|rate cap)/)) return S('guidelines', { client: t });
  if (has(/\b(audit|history|who changed)\b/)) return S('audit');
  if (has(/\bmy (time|hours|entries)\b/)) return S('my_time');
  if (has(/\b(clients|matters)\b/)) return S('clients');
  if (inv) return S('invoice', { invoice: inv });
  if (has(/\binvoices\b/)) return S('invoices');
  if (has(/^(show|open|find|look up)\b/) && findMatters(s, t).length) return S('matter', { matter: t });
  return [];
}

const E = { ROLES, ACCOUNTS, CLIENTS: CLIENTS0, MATTERS: MATTERS0, DEFAULTS, intakeNeeds, awaiting, payoff, sayTerms, cleanTerms, discountsGiven, billingDiscount, conflicts, intakeHits, findClient, TKS, CAN, VIEWS, WRITES, usd, isDate, attempt, replay, invoice, violations, lineAmt, line, clientOf, trustBal, trialBalance, trustRec, unbilled, aging, resolve, parse, findMatters, acct };
if (typeof module !== 'undefined') module.exports = E; else root.FirmOps = E;
})(typeof window !== 'undefined' ? window : globalThis);
