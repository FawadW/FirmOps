/* Reads the files a firm exports from its old system, and checks them before anything is recorded.
   Everything here is plain checking: no file is trusted, and no balance is adjusted to make it fit. */
(root => {
'use strict';
const KINDS = {
  timekeepers: { file: 'timekeepers.csv', need: ['code', 'name', 'rate'], opt: ['title', 'login'], about: 'Everyone who bills time' },
  clients: { file: 'clients.csv', need: ['code', 'name'], opt: ['contact', 'rate_cap', 'min_narrative', 'cost_cap', 'approval_threshold'], about: 'Client list and billing guidelines' },
  matters: { file: 'matters.csv', need: ['number', 'client', 'name', 'lead'], opt: ['practice', 'opened', 'adverse'], about: 'Open matters. Lead is a timekeeper code. Separate adverse parties with semicolons' },
  invoices: { file: 'open-invoices.csv', need: ['invoice', 'matter', 'date', 'fees', 'costs'], opt: ['paid'], about: 'Invoices that still have a balance. Fees are after discounts' },
  trust: { file: 'trust.csv', need: ['matter', 'amount'], opt: ['date', 'description', 'cleared'], about: 'Client money by matter. Put "no" under cleared for deposits and checks the bank has not shown yet' },
  time: { file: 'unbilled-time.csv', need: ['matter', 'timekeeper', 'date', 'hours', 'rate', 'narrative'], opt: ['task', 'activity'], about: 'Time not billed yet' },
  costs: { file: 'unbilled-costs.csv', need: ['matter', 'date', 'amount', 'description'], opt: ['code'], about: 'Client costs not billed yet' },
  bills: { file: 'open-bills.csv', need: ['vendor', 'number', 'date', 'due', 'amount', 'description'], opt: [], about: 'Approved vendor bills the firm still owes' },
  ledger: { file: 'trial-balance.csv', need: ['account', 'debit', 'credit'], opt: ['name'], about: 'Opening balances on the cutover date, using FirmOps account numbers' },
};
const MUST = ['timekeepers', 'clients', 'matters', 'ledger'];
const rowsOf = text => {
  const out = []; let row = [], cell = '', q = false; const t = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; } else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; } else cell += c; }
  if (cell || row.length) { row.push(cell); out.push(row); } return { rows: out, open: q };
};
const real = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const date = v => { const t = String(v || '').trim(), m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/), d = m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : t; return t ? (real(d) ? d : 'bad') : ''; };
const money = v => { let t = String(v ?? '').trim(); if (!t || t === '-') return 0; const neg = /^\(.*\)$/.test(t) || /^\$?\s*-/.test(t); t = t.replace(/[()$\s-]/g, ''); if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{1,2})?$/.test(t) || !/\d/.test(t)) return null; const [a, b = ''] = t.replace(/,/g, '').split('.'), c = +(a || 0) * 100 + +b.padEnd(2, '0'); return Number.isSafeInteger(c) ? (neg ? -c : c) : null; };
const num = v => { const t = String(v ?? '').trim().replace(/,/g, ''); return /^\d+(\.\d+)?$/.test(t) ? +t : null; };
const SHAPE = { rate: money, fees: money, costs: money, paid: money, amount: money, debit: money, credit: money, rate_cap: money, cost_cap: money, approval_threshold: money, min_narrative: v => String(v ?? '').trim() ? num(v) : 0, hours: num, date, due: date, opened: date, invoice: v => /^\d{1,12}$/.test(String(v).trim()) ? +v : null };
const kindOf = name => { const n = String(name).toLowerCase().replace(/\.[a-z]+$/, '').replace(/[^a-z]+/g, '-'); return Object.keys(KINDS).find(k => n.includes(KINDS[k].file.slice(0, -4))) || null; };
function parse(files) {
  const a = {}, problems = [];
  for (const f of files) {
    const k = kindOf(f.name); if (!k) { problems.push({ file: f.name, text: `This file name is not one FirmOps knows. Use ${Object.values(KINDS).map(x => x.file).join(', ')}.` }); continue; }
    if (a[k]) { problems.push({ file: f.name, text: 'This file was added twice.' }); continue; } const S = KINDS[k], { rows, open } = rowsOf(f.text), head = (rows[0] || []).map(h => h.trim().toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '')), miss = S.need.filter(h => !head.includes(h));
    if (open) problems.push({ file: S.file, text: 'A quotation mark was opened and never closed.' }); if (miss.length) { problems.push({ file: S.file, text: `Missing the ${miss.join(', ')} column${miss.length > 1 ? 's' : ''}.` }); continue; }
    a[k] = []; rows.slice(1).forEach((r, i) => { if (!r.some(c => c.trim())) return; const o = { row: i + 2 }; for (const h of [...S.need, ...S.opt]) { const v = head.includes(h) ? r[head.indexOf(h)] ?? '' : ''; o[h] = SHAPE[h] ? SHAPE[h](v) : String(v).trim().slice(0, 600); } a[k].push(o); });
  }
  return { rows: a, problems };
}
const same = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), usd = c => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/* Checks typed rows. The server runs this again on whatever the page sends. */
function check(a, accounts) {
  const P = [], R = k => Array.isArray(a?.rows?.[k]) ? a.rows[k] : [], bad = (k, r, text) => P.push({ file: KINDS[k].file, row: r?.row || 0, text }), set = {}, cut = a?.date;
  const str = (v, n = 600) => typeof v === 'string' && v.trim() && v.length <= n, int = v => Number.isSafeInteger(v), day = v => typeof v === 'string' && real(v);
  if (!day(cut)) P.push({ file: '', row: 0, text: 'Choose the cutover date.' }); for (const k of MUST) if (!R(k).length) P.push({ file: KINDS[k].file, row: 0, text: 'This file is required and has no rows yet.' });
  for (const k in KINDS) if (R(k).length > 20000) bad(k, null, 'This file has more than 20,000 rows.'); if (P.some(x => /20,000/.test(x.text))) return { problems: P, ties: [], counts: {} };
  const one = (k, f, by = x => String(x).toLowerCase()) => { const s = set[k + f] = new Set(); for (const r of R(k)) { if (!str(r[f], 100) && !int(r[f])) { bad(k, r, `The ${f} is missing or not valid.`); continue; } const v = by(r[f]); if (s.has(v)) bad(k, r, `"${r[f]}" is listed more than once under ${f}.`); s.add(v); } return s; };
  const tk = one('timekeepers', 'code'), cl = one('clients', 'code'), mt = one('matters', 'number'); one('timekeepers', 'name', same); one('clients', 'name', same); one('invoices', 'invoice');
  const has = (k, r, f, s, what) => { if (!s.has(String(r[f] ?? '').toLowerCase())) bad(k, r, `${what} "${String(r[f] ?? '').slice(0, 60)}" is not in its file.`); }, past = (k, r, f) => { if (!day(r[f])) bad(k, r, `The ${f} date is missing or not valid.`); else if (r[f] > cut) bad(k, r, `The ${f} date is after the cutover date.`); }, pos = (k, r, f) => { if (!int(r[f]) || r[f] <= 0) bad(k, r, `The ${f} has to be more than $0.00.`); };
  for (const r of R('timekeepers')) { pos('timekeepers', r, 'rate'); if (str(r.name) && !/[a-z]/i.test(r.name)) bad('timekeepers', r, 'The name needs at least one letter.'); if (r.login && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(r.login)) bad('timekeepers', r, 'The login is not an email address.'); }
  const lg = R('timekeepers').map(r => String(r.login || '').toLowerCase()).filter(Boolean); if (new Set(lg).size < lg.length) bad('timekeepers', null, 'Two timekeepers have the same login.');
  for (const r of R('clients')) { if (str(r.name) && !/[a-z]/i.test(r.name)) bad('clients', r, 'The name needs at least one letter.'); for (const f of ['rate_cap', 'min_narrative', 'cost_cap', 'approval_threshold']) if (r[f] !== 0 && !(int(r[f]) && r[f] > 0)) bad('clients', r, `The ${f} is not valid.`); }
  const per = {}; for (const r of R('matters')) { has('matters', r, 'client', cl, 'Client'); has('matters', r, 'lead', tk, 'Timekeeper'); if (!str(r.name)) bad('matters', r, 'The matter name is missing.'); if (r.opened) past('matters', r, 'opened'); const c = String(r.client).toLowerCase(), n = per[c] ??= { n: 0, names: new Set() }; if (++n.n === 1000) bad('matters', r, 'A client can have up to 999 matters.'); if (n.names.has(same(r.name))) bad('matters', r, `This client already has a matter called "${r.name}".`); n.names.add(same(r.name)); }
  let ar = 0, tr = 0, wc = 0, ap = 0, wt = 0; const bal = {};
  for (const r of R('invoices')) { has('invoices', r, 'matter', mt, 'Matter'); past('invoices', r, 'date'); if (![r.fees, r.costs, r.paid].every(v => int(v) && v >= 0)) { bad('invoices', r, 'Fees, costs and paid have to be amounts of $0.00 or more.'); continue; } const b = r.fees + r.costs - r.paid; if (b <= 0) bad('invoices', r, 'This invoice has no balance left. List only invoices that are still owed.'); ar += b; }
  for (const r of R('trust')) { has('trust', r, 'matter', mt, 'Matter'); if (r.date) past('trust', r, 'date'); if (r.cleared && !/^(yes|no|y|n)$/i.test(r.cleared)) bad('trust', r, 'Cleared has to be yes or no.'); if (!int(r.amount) || !r.amount) { bad('trust', r, 'The amount is missing or not valid.'); continue; } tr += r.amount; const m = String(r.matter).toLowerCase(); bal[m] = (bal[m] || 0) + r.amount; }
  for (const m in bal) if (bal[m] < 0) P.push({ file: KINDS.trust.file, row: 0, text: `Matter ${m} has ${usd(bal[m])} in trust. A client's trust balance cannot be below zero.` });
  for (const r of R('time')) { has('time', r, 'matter', mt, 'Matter'); has('time', r, 'timekeeper', tk, 'Timekeeper'); past('time', r, 'date'); pos('time', r, 'rate'); if (!(typeof r.hours === 'number' && r.hours > 0 && r.hours <= 24 && Math.abs(r.hours * 100 - Math.round(r.hours * 100)) < 1e-6)) bad('time', r, 'Hours have to be from 0.01 to 24.'); else wt += Math.round(r.hours * (r.rate || 0)); if (!str(r.narrative)) bad('time', r, 'The narrative is missing.'); for (const f of ['task', 'activity']) if (r[f] && !/^[A-Z]{1,2}\d{3}$/i.test(r[f])) bad('time', r, `The ${f} code should look like L330 or A103.`); }
  for (const r of R('costs')) { has('costs', r, 'matter', mt, 'Matter'); past('costs', r, 'date'); pos('costs', r, 'amount'); if (!str(r.description)) bad('costs', r, 'The description is missing.'); if (r.code && !/^[A-Z]{1,2}\d{3}$/i.test(r.code)) bad('costs', r, 'The code should look like E115.'); wc += r.amount || 0; }
  const vb = new Set(); for (const r of R('bills')) { past('bills', r, 'date'); if (!day(r.due)) bad('bills', r, 'The due date is missing or not valid.'); pos('bills', r, 'amount'); for (const f of ['vendor', 'number', 'description']) if (!str(r[f])) bad('bills', r, `The ${f} is missing.`); const k = same(r.vendor) + '|' + String(r.number).toLowerCase(); if (vb.has(k)) bad('bills', r, `${r.vendor} invoice ${r.number} is listed more than once.`); vb.add(k); ap += r.amount || 0; }
  const gl = {}; let dr = 0, cr = 0; for (const r of R('ledger')) { const n = String(r.account); if (!Object.hasOwn(accounts, n)) bad('ledger', r, `Account "${n.slice(0, 40)}" is not a FirmOps account. Use ${Object.keys(accounts).join(', ')}.`); if (![r.debit, r.credit].every(v => int(v) && v >= 0) || (r.debit && r.credit)) { bad('ledger', r, 'Each account needs one amount, as a debit or a credit.'); continue; } if (Object.hasOwn(gl, n)) bad('ledger', r, `Account ${n} is listed more than once.`); gl[n] = r.debit - r.credit; dr += r.debit; cr += r.credit; }
  const g = n => gl[n] || 0, ties = [['Debits and credits', dr, cr], ['Open invoices and account 1200', ar, g(1200)], ['Unbilled costs and account 1300', wc, g(1300)], ['Client trust balances and account 2100', tr, -g(2100)], ['Client trust balances and account 1020', tr, g(1020)], ['Open vendor bills and account 2000', ap, -g(2000)]].map(([what, x, y]) => ({ what, x, y, off: x - y }));
  return { problems: P, ties, counts: Object.fromEntries(Object.keys(KINDS).map(k => [k, R(k).length])), totals: { ar, tr, wc, ap, wt } };
}
/* A folder of blank files, and a small worked example whose balances agree. */
const EXAMPLE = {
  timekeepers: [['PB', 'Priya Bell', '450.00', 'Partner', 'priya@example.com'], ['SO', 'Sam Ortiz', '275.00', 'Associate', '']],
  clients: [['1001', 'Harbor Point Bakery', 'owner@example.com', '500', '30', '250', '7500'], ['1002', 'Nolan Freight', '', '', '', '', '']],
  matters: [['1001-01', '1001', 'Lease dispute', 'PB', 'Real estate', '3/2/2026', 'Quay Street Properties'], ['1002-01', '1002', 'Carrier agreement', 'SO', 'Commercial', '', '']],
  invoices: [['20415', '1001-01', '11/30/2026', '4,500.00', '120.00', '1,000.00']], trust: [['1001-01', '5,000.00', '10/1/2026', 'Retainer', 'yes'], ['1001-01', '-750.00', '12/18/2026', 'Check 1188', 'no']],
  time: [['1001-01', 'PB', '12/10/2026', '1.25', '450.00', 'Review landlord response and outline settlement terms', 'L120', 'A104'], ['1002-01', 'SO', '12/14/2026', '2.0', '275.00', 'Draft revisions to the carrier agreement indemnity section', '', '']],
  costs: [['1002-01', '12/15/2026', '85.50', 'Courier delivery of signed agreement', 'E107']], bills: [['Metro Reporting', 'MR-552', '12/12/2026', '1/11/2027', '640.00', 'Hearing transcript']],
  ledger: [['1010', '62,000.00', '', 'Operating cash'], ['1020', '4,250.00', '', 'Trust cash'], ['1200', '3,620.00', '', 'Accounts receivable'], ['1300', '85.50', '', 'Client costs advanced'], ['2000', '', '640.00', 'Accounts payable'], ['2100', '', '4,250.00', 'Client trust liability'], ['3000', '', '65,065.50', 'Partner capital']],
};
const line = r => r.map(x => /[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x).join(',') + '\r\n', colsOf = k => [...KINDS[k].need, ...KINDS[k].opt];
const example = () => Object.keys(KINDS).map(k => ({ name: KINDS[k].file, text: line(k === 'ledger' ? ['account', 'debit', 'credit', 'name'] : colsOf(k)) + EXAMPLE[k].map(line).join('') }));
function kit(accounts) {
  const how = `HOW TO BRING A FIRM INTO FIRMOPS\r\n\r\n1. Pick a cutover date, normally a month end.\r\n2. Fill in the files in the "blank" folder from the old system's reports as of that date.\r\n3. In FirmOps, set up the firm, then type "Import our data" and choose all the files at once.\r\n4. FirmOps lists every problem by file and row, and will not import until every balance agrees.\r\n5. After the import, compare the trial balance, open invoices and trust balances with the old system.\r\n\r\nYou can import again until someone records new work.\r\n\r\nFILES\r\n${Object.values(KINDS).map(k => `${k.file}: ${k.about}. Required columns: ${k.need.join(', ')}.${k.opt.length ? ' Optional: ' + k.opt.join(', ') + '.' : ''}`).join('\r\n')}\r\n\r\nDates can be 2026-12-31 or 12/31/2026. Amounts can have $ and commas.\r\n\r\nBALANCES THAT HAVE TO AGREE\r\nDebits equal credits\r\nOpen invoices equal account 1200\r\nUnbilled costs equal account 1300\r\nVendor bills equal account 2000\r\nTrust balances equal accounts 1020 and 2100\r\n\r\nACCOUNTS\r\n${Object.entries(accounts).map(([n, x]) => `${n}  ${x[0]}`).join('\r\n')}\r\n`;
  return [['READ-ME-FIRST.txt', how], ...Object.keys(KINDS).map(k => ['blank/' + KINDS[k].file, line(colsOf(k))]), ...example().map(f => ['example/' + f.name, f.text])];
}
const I = { KINDS, parse, check, kit, example, kindOf, usd };
if (typeof module !== 'undefined') module.exports = I; else root.FirmImport = I;
})(typeof window !== 'undefined' ? window : globalThis);
