/* FirmOps legal work: playbooks, records, citation checks, redaction and the Word file. No AI and no page code here.
   The AI reads and drafts. Everything in this file decides whether what it wrote can be used. */
(function (root) {
const TYPES = { police: 'Police report', ems: 'EMS record', hospital: 'Hospital record', imaging: 'Imaging report', clinic: 'Clinic notes', therapy: 'Therapy notes', bill: 'Medical bill', other: 'Other' };
const CATS = ['Incident', 'Treatment', 'Diagnosis', 'Imaging', 'Medication', 'Referral', 'Work status', 'Other'];
const HIDE = { ssn: 'Social Security numbers', dob: 'Dates of birth', phone: 'Phone numbers', email: 'Email addresses', address: 'Street addresses', mrn: 'Record and account numbers', name: 'The client\'s name' };
const PLAYBOOKS = {
  chronology: { id: 'chronology', name: 'Medical chronology', version: 1, use: 'Loaded when you start a chronology', types: ['police', 'ems', 'hospital', 'imaging', 'clinic', 'therapy'], gapDays: 30,
    text: 'One entry per visit, test, diagnosis, referral or work restriction. State what the record says in neutral words. Do not give opinions on cause, fault or severity unless the provider wrote them. Include complaints that were denied and prior conditions, even when unhelpful to the client.' },
  redaction: { id: 'redaction', name: 'PHI and PII redaction', version: 1, use: 'Loaded whenever records go to the AI or a file leaves FirmOps', hide: Object.keys(HIDE), text: '' },
  bills: { id: 'bills', name: 'Medical bill review', version: 1, use: 'Loaded when you start a bill review', text: 'List each charge once, with the date of service, what it was for and the amount billed. Leave out payments, adjustments, balances forward and totals.' },
  demand: { id: 'demand', name: 'Demand letter', version: 1, use: 'Loaded when you draft a demand letter', needBills: true, text: 'Write in plain, firm, professional language. State the crash facts first, then treatment in date order. Use only approved chronology entries. Do not exaggerate, predict a verdict, name an amount, or say anything about fault that the records do not say. Do not hide a prior condition that appears in the entries.' },
  discovery: { id: 'discovery', name: 'Discovery checklist', version: 1, use: 'Loaded when you open the discovery checklist', items: ['Police or incident report | police', 'EMS records | ems', 'Hospital records | hospital', 'Imaging reports | imaging', 'Treating provider notes | clinic', 'Therapy notes | therapy', 'Medical bills | bill', 'Photos of the scene and vehicles', 'Wage and employment records', 'Insurance policy information', 'Prior medical records', 'Witness names and statements'] },
};
const TEMPLATES = {
  demand: { id: 'demand', name: 'Demand letter', version: 1, need: ['facts', 'treatment', 'bills', 'amount', 'deadline'], text: '{{date}}\n\n{{recipient}}\n\nRe: {{client}}, claim against {{adverse}}\nDate of incident: {{incident_date}}\n\nThis firm represents {{client}} for injuries from the incident on {{incident_date}}. This letter sets out the facts, treatment and medical expenses, and makes a demand to resolve the claim.\n\n# Facts\n{{facts}}\n\n# Injuries and treatment\n{{treatment}}\n\n# Medical expenses\n{{bills}}\n\n# Demand\nOn behalf of {{client}}, we demand {{amount}} to resolve this claim. This demand stays open through {{deadline}}. The records cited above are available on request.\n\nSincerely,\n\n{{attorney}}\n{{firm}}' },
  email: { id: 'email', name: 'Cover email', version: 1, need: ['document'], text: 'Subject: {{document}}, {{matter}}\n\nHello,\n\nPlease find attached the {{document}} for {{matter}}. Please confirm that you received it.\n\nThank you,\n{{attorney}}\n{{firm}}' },
};
const FIELDS = { demand: ['date', 'recipient', 'client', 'adverse', 'incident_date', 'jurisdiction', 'facts', 'treatment', 'bills', 'amount', 'deadline', 'attorney', 'firm'], email: ['document', 'matter', 'client', 'attorney', 'firm'] };
const P = a => a.join('\n');
const RECORDS = [
  ['Crash report 26-04417', [
    P(['COUNTY POLICE CRASH REPORT', 'Report number: 26-04417', 'Date of crash: 03/04/2026', 'Time: 7:42 AM', 'Location: Route 9 at Mill Road', 'Vehicle 1: 2021 sedan, driver Rosa Merino', 'Vehicle 2: Box truck owned by Tri-County Freight Lines, driver Alan Pruitt', 'Narrative: Vehicle 1 was stopped at a red light when Vehicle 2 struck it from behind.', 'Damage: Rear bumper and trunk of Vehicle 1 crushed. Vehicle 1 was towed.']),
    P(['Page 2 of report 26-04417', 'Date: 03/04/2026', 'Statement: Driver of Vehicle 2 stated he looked down at a delivery screen before the impact.', 'Injury: Driver of Vehicle 1 reported neck pain and left shoulder pain at the scene.', 'Citation: Driver of Vehicle 2 cited for following too closely.'])]],
  ['EMS run sheet', [P(['VALLEY EMS PATIENT CARE REPORT', 'Patient: Rosa Merino    DOB: 08/19/1984', 'Date of service: 03/04/2026', 'Complaint: Neck pain rated 7 of 10 and left shoulder pain after a rear-end collision.', 'Findings: Alert and oriented. No loss of consciousness reported.', 'Treatment: Cervical collar applied. Transported to Eastlake Regional Hospital.'])]],
  ['Eastlake Regional ED chart', [
    P(['EASTLAKE REGIONAL HOSPITAL', 'EMERGENCY DEPARTMENT RECORD', 'Patient: Rosa Merino    DOB: 08/19/1984    SSN: 900-12-3456', 'MRN: 5520918', 'Address: 118 Linden Street, Apt 4', 'Phone: (555) 010-0142', 'Date of service: 03/04/2026', 'Complaint: Neck pain, left shoulder pain and headache after a motor vehicle collision this morning.', 'History: Patient reports occasional low back pain in 2023, resolved without treatment.']),
    P(['EASTLAKE REGIONAL HOSPITAL', 'Date of service: 03/04/2026', 'Findings: CT of the head and cervical spine showed no fracture and no bleeding.', 'Findings: Tenderness over the left trapezius with reduced range of motion in the left shoulder.', 'Assessment: Cervical strain and left shoulder sprain.']),
    P(['EASTLAKE REGIONAL HOSPITAL', 'Date of service: 03/04/2026', 'Medication: Ibuprofen 600 mg every 8 hours and cyclobenzaprine 5 mg at bedtime.', 'Work status: Off work until 03/11/2026.', 'Plan: Discharged home. Follow up with primary care within one week.'])]],
  ['Fairlane Family Medicine notes', [
    P(['FAIRLANE FAMILY MEDICINE', 'Patient: Rosa Merino', 'Date of service: 03/10/2026', 'Complaint: Continued neck stiffness and left shoulder pain, worse with lifting.', 'Assessment: Cervical strain, left shoulder pain, possible rotator cuff injury.', 'Plan: MRI of the left shoulder ordered. Physical therapy twice a week for eight weeks.', 'Work status: Light duty, no lifting over 10 pounds.']),
    P(['FAIRLANE FAMILY MEDICINE', 'Date of service: 04/02/2026', 'Findings: MRI results reviewed with patient.', 'Referral: Referred to Summit Orthopedics for evaluation of a partial rotator cuff tear.', 'Work status: Light duty continued.']),
    P(['FAIRLANE FAMILY MEDICINE', 'Date of service: 07/14/2026', 'Complaint: Left shoulder pain rated 4 of 10. Neck pain has resolved.', 'History: Patient states she saw Summit Orthopedics in June and was offered an injection.', 'Work status: Released to full duty.'])]],
  ['Crestview Imaging MRI', [P(['CRESTVIEW IMAGING', 'Patient: Rosa Merino    DOB: 08/19/1984', 'Date of exam: 03/24/2026', 'Exam: MRI of the left shoulder without contrast.', 'Findings: Partial-thickness tear of the supraspinatus tendon measuring 6 mm.', 'Impression: Partial rotator cuff tear, left shoulder. Mild bursitis.'])]],
  ['Motion First therapy notes', [
    P(['MOTION FIRST PHYSICAL THERAPY', 'Visit date: 03/16/2026', 'Assessment: Initial evaluation. Left shoulder flexion 95 degrees. Neck rotation limited.', 'Visit date: 04/06/2026', 'Treatment: Strengthening and manual therapy. Left shoulder flexion improved to 120 degrees.']),
    P(['MOTION FIRST PHYSICAL THERAPY', 'Visit date: 05/04/2026', 'Treatment: Strengthening continued. Patient reports pain 4 of 10 after activity.', 'Visit date: 05/20/2026', 'Assessment: Discharged from therapy after 16 visits. Left shoulder flexion 150 degrees.'])]],
  ['Eastlake Regional statement', [P(['EASTLAKE REGIONAL HOSPITAL', 'PATIENT STATEMENT', 'Account number: 77310045', 'Date of service: 03/04/2026', 'Emergency department visit, level 4: $2,140.00', 'CT head and cervical spine: $3,260.00', 'Total charges: $5,400.00'])]],
  ['Fairlane Family Medicine statement', [P(['FAIRLANE FAMILY MEDICINE', 'PATIENT STATEMENT', 'Date of service: 03/10/2026', 'Office visit: $185.00', 'Date of service: 04/02/2026', 'Office visit: $185.00', 'Date of service: 04/02/2026', 'Office visit: $185.00', 'Date of service: 07/14/2026', 'Office visit: $185.00', 'Total charges: $740.00'])]],
  ['Motion First therapy statement', [P(['MOTION FIRST PHYSICAL THERAPY', 'PATIENT STATEMENT', 'Date of service: 03/16/2026', 'Initial evaluation: $240.00', 'Date of service: 04/06/2026', 'Therapy session: $165.00', 'Date of service: 05/04/2026', 'Therapy session: $165.00', 'Date of service: 05/20/2026', 'Therapy session: $165.00', 'Date of service: 06/08/2026', 'Therapy session: $165.00', 'Total charges: $1,000.00'])]],
  ['Crestview Imaging statement', [P(['CRESTVIEW IMAGING', 'PATIENT STATEMENT', 'Date of service: 03/24/2026', 'MRI left shoulder without contrast: $1,450.00', 'Total charges: $1,450.00'])]],
];
const CONTEXT = { jurisdiction: 'Virginia', caseType: 'Motor vehicle injury', incident: '2026-03-04', facts: 'Client was rear-ended by a Tri-County Freight Lines box truck while stopped at a red light on Route 9.', providers: ['Valley EMS', 'Eastlake Regional Hospital', 'Fairlane Family Medicine', 'Crestview Imaging', 'Motion First Physical Therapy', 'Summit Orthopedics'] };

/* Redaction */
const PAT = {
  ssn: [/\b\d{3}-\d{2}-\d{4}\b/g, '[SSN]'], email: [/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, '[EMAIL]'],
  dob: [/\b(DOB|D\.O\.B\.|Date of birth|Birth ?date|Born)\b\s*[:#]?\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+ \d{1,2},? \d{4})/gi, '$1: [DOB]'],
  phone: [/(?:\+?1[ .-]?)?(?:\(\d{3}\)\s*|\b\d{3}[ .-])\d{3}[ .-]\d{4}\b/g, '[PHONE]'],
  address: [/\b\d{1,6}\s+(?:[A-Z][\w.']*\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Boulevard|Blvd|Way|Place|Pl|Terrace|Circle)\b\.?(?:,?\s*(?:Apt|Unit|Suite|#)\s*\w+)?/g, '[ADDRESS]'],
  mrn: [/\b(MRN|Medical record (?:number|no\.?)|Account (?:number|no\.?)|Policy (?:number|no\.?)|Member ID)\b\s*[:#]?\s*[A-Z0-9-]*\d[A-Z0-9-]*/gi, '$1: [NUMBER]'],
};
function redact(text, hide, names = []) {
  let t = String(text);
  for (const k of ['ssn', 'dob', 'mrn', 'phone', 'email', 'address']) if (hide.includes(k)) t = t.replace(PAT[k][0], PAT[k][1]);
  if (hide.includes('mrn')) t = t.replace(/\b\d{7,}\b/g, '[NUMBER]');
  for (const h of hide) if (h.startsWith('term:') && h.length > 6) t = t.replace(new RegExp(h.slice(5).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi'), '[HIDDEN]');
  if (hide.includes('name')) for (const n of names) { const w = String(n).trim().split(/\s+/).filter(x => x.length > 1).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (w.length > 1) t = t.replace(new RegExp('\\b' + w.join('[\\s,]+') + '\\b', 'gi'), '[CLIENT]').replace(new RegExp('\\b(?:Mr|Mrs|Ms|Mx)\\.? ' + w.at(-1) + '\\b', 'gi'), '[CLIENT]'); }
  return t;
}

// What a person has to look at before a file leaves: what was hidden, and what still looks private.
function privacy(text, hide) {
  const hid = {}; for (const [k, [re]] of Object.entries(PAT)) { const n = hide.includes(k) ? (String(text).match(re) || []).length : 0; if (n) hid[k] = n; }
  const left = [], t = redact(text, hide.filter(k => k !== 'name'), []), look = [[/\b\d{3}[- ]\d{2}[- ]\d{4}\b/g, 'looks like a Social Security number'], [/\b\d{6,}\b/g, 'long number'], [/\b[\w.+-]+@[\w-]+\.\w+/g, 'email address'], [/\b\d{1,2}[/-]\d{1,2}[/-](?:19\d\d|\d{2}\b(?!\d))/g, 'may be a birth date'], [/\b(?:born|birth|social security|passport|driver'?s license)\b[^.]{0,30}/gi, 'personal detail']];
  for (const [re, why] of look) for (const m of t.matchAll(re)) if (!/\[(DOB|SSN|NUMBER)\]/.test(m[0])) left.push({ text: m[0].trim(), why }); return { hid, left: left.slice(0, 30) };
}

/* Citation checks */
const flat = t => String(t || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').trim();
const MON = 'january february march april may june july august september october november december'.split(' ');
const valid = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
function datesOn(text) {
  const out = new Set(), add = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const v = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (valid(v)) out.add(v); };
  for (const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/g)) add(m[3], m[1], m[2]);
  for (const m of text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)) add(m[1], m[2], m[3]);
  for (const m of text.matchAll(/\b([A-Z][a-z]{2,8})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/g)) { const i = MON.findIndex(x => x.startsWith(m[1].toLowerCase())); if (i >= 0) add(m[3], i + 1, m[2]); }
  return out;
}
// hard: the source does not say it, so nobody can wave it through. soft: an attorney can clear it with a reason.
function problems(f, doc, hide, names) {
  const out = [], pg = doc?.pages[f.page - 1];
  if (!doc) return [{ hard: true, text: 'The cited record is not in this matter.' }];
  if (pg == null) return [{ hard: true, text: `${doc.id} has ${doc.pages.length} ${doc.pages.length === 1 ? 'page' : 'pages'}, so page ${f.page} does not exist.` }];
  const both = [flat(pg), flat(redact(pg, hide, names))], q = flat(f.quote);
  if (q.length < 12) out.push({ hard: true, text: 'The quote is too short to prove anything.' });
  else if (!both.some(t => t.includes(q))) { const at = doc.pages.findIndex(t => flat(t).includes(q) || flat(redact(t, hide, names)).includes(q)); out.push({ hard: true, text: at >= 0 ? `The quote is on page ${at + 1}, not page ${f.page}.` : 'The quote is not in the cited record.' }); }
  if (!valid(f.date)) out.push({ hard: true, text: 'The date is missing or not valid.' });
  else if (!datesOn(pg).has(f.date)) out.push({ text: `The date ${f.date} is not written on the cited page.` });
  const page = both[0], nums = (flat(f.summary).replace(/\b\d{4}-\d\d-\d\d\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, ' ').match(/\d[\d,]*(?:\.\d+)?/g) || []).filter(n => !(page.match(/\d[\d,]*(?:\.\d+)?/g) || []).includes(n));
  if (nums.length) out.push({ text: `${[...new Set(nums)].join(', ')} ${nums.length > 1 ? 'are' : 'is'} in the entry but not on the cited page.` });
  for (const side of ['left', 'right', 'bilateral']) if (new RegExp(`\\b${side}\\b`).test(flat(f.summary)) && !new RegExp(`\\b${side}\\b`).test(page)) out.push({ text: `The entry says "${side}" but the cited page does not.` });
  return out;
}

/* Missing records */
const key = t => flat(t).replace(/[^a-z0-9 ]/g, '').replace(/\b(the|inc|llc|pc|pllc)\b/g, '').replace(/\s+/g, ' ').trim();
const same = (a, b) => { a = key(a); b = key(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };
function gaps(ctx, docs, facts, used, gapDays) {
  const out = [];
  for (const p of ctx.providers || []) if (!docs.some(d => d.type && d.type !== 'bill' && same(d.provider, p))) {
    const m = facts.filter(f => flat(f.summary + ' ' + f.quote).includes(flat(p))).map(f => `${f.doc} p. ${f.page}`);
    out.push({ key: 'provider:' + key(p), text: `No treatment records from ${p}.` + (m.length ? ` Mentioned in ${[...new Set(m)].join(' and ')}.` : '') });
  }
  const visits = [...new Set(facts.filter(f => valid(f.date) && !['Incident', 'Other'].includes(f.category)).map(f => f.date))].sort();
  visits.forEach((d, i) => { if (!i) return; const n = Math.round((Date.parse(d) - Date.parse(visits[i - 1])) / 864e5); if (n > gapDays) out.push({ key: `gap:${visits[i - 1]}:${d}`, text: `${n} days without treatment, ${visits[i - 1]} to ${d}.` }); });
  for (const d of docs) if (!d.type) out.push({ key: 'type:' + d.id, text: `${d.id} ${d.name} has not been classified, so it was not read.` });
  for (const d of docs) if (d.type && !used.includes(d.id) && d.type !== 'bill') out.push({ key: 'left:' + d.id, text: `${d.id} ${d.name} was not included in this chronology.` });
  return out;
}

/* Built-in reader, for when the AI is not available. It only understands labeled lines. */
function guessType(doc) {
  const t = flat(doc.name + ' ' + doc.pages.join(' ')), has = r => r.test(t);
  const type = has(/crash report|police|incident report/) && !has(/patient care report/) ? 'police' : has(/\bems\b|patient care report|ambulance service/) ? 'ems' : has(/patient statement|total charges|amount due|invoice/) ? 'bill' : has(/\bimaging\b/) && has(/impression/) ? 'imaging' : has(/physical therapy|occupational therapy|chiropract/) && !has(/family medicine|primary care provider/) ? 'therapy' : has(/emergency department|hospital|inpatient/) && !has(/family medicine/) ? 'hospital' : has(/clinic|medicine|office visit|orthop|physician/) ? 'clinic' : 'other';
  const line = (doc.pages[0] || '').split('\n').map(x => x.trim()).find(Boolean) || '', provider = line.replace(/\b(patient care report|crash report|emergency department record|medical records?)\b.*$/i, '').trim();
  return { id: doc.id, type, provider: provider.replace(/[A-Z]{2,}/g, w => w.length <= 3 && !/^(OF|AND|THE)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()).slice(0, 80) };
}
const LAB = { narrative: 'Incident', statement: 'Incident', injury: 'Incident', citation: 'Incident', complaint: 'Treatment', findings: 'Treatment', treatment: 'Treatment', plan: 'Treatment', history: 'Treatment', assessment: 'Diagnosis', impression: 'Diagnosis', diagnosis: 'Diagnosis', medication: 'Medication', referral: 'Referral', 'work status': 'Work status' };
function readPlain(doc) {
  const out = []; let date = '';
  doc.pages.forEach((p, i) => { for (const l of p.split('\n')) {
    const m = l.match(/^\s*([A-Za-z ]{3,24}):\s*(.+)$/); if (!m) continue; const k = m[1].trim().toLowerCase();
    if (/^(date|date of (service|exam|crash|visit)|visit date)$/.test(k)) { date = [...datesOn(m[2])][0] || date; continue; }
    if (LAB[k] && date) out.push({ date, page: i + 1, category: doc.type === 'imaging' ? 'Imaging' : LAB[k], summary: m[2].trim(), quote: m[2].trim() });
  } });
  return out;
}

/* Medical bills */
const moneyOn = t => (String(t).match(/\$?\s?\d[\d,]*\.\d\d\b/g) || []).map(x => Math.round(parseFloat(x.replace(/[$,\s]/g, '')) * 100));
function readBill(doc) {
  const out = []; let date = '';
  doc.pages.forEach((p, i) => { for (const l of p.split('\n')) { const m = l.match(/^\s*(.+?):?\s+\$\s?([\d,]+\.\d\d)\s*$/), d = [...datesOn(l)][0]; if (d) date = d; if (!m || /\b(total|balance|payment|paid|adjust|amount due|subtotal|deductible)\b/i.test(m[1])) continue; out.push({ date, page: i + 1, desc: m[1].replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/, '').replace(/[:\s]+$/, '').trim(), amount: Math.round(parseFloat(m[2].replace(/,/g, '')) * 100), quote: l.trim() }); } });
  return out;
}
const totalOn = doc => { let t = null; for (const l of doc.pages.join('\n').split('\n')) if (/\btotal charges?\b/i.test(l)) t = moneyOn(l).at(-1) ?? t; return t; };
function billProblems(c, all, docs, incident, hide, names) {
  const out = [], d = docs.find(x => x.id === c.doc), pg = d?.pages[c.page - 1], q = flat(c.quote); if (pg == null) return [{ hard: true, text: 'The cited page does not exist.' }];
  if (q.length < 6 || ![flat(pg), flat(redact(pg, hide, names))].some(t => t.includes(q))) out.push({ hard: true, text: 'The quoted line is not on the cited page.' }); else if (!moneyOn(c.quote).includes(c.amount)) out.push({ hard: true, text: 'The amount is not in the quoted line.' });
  if (!valid(c.date) || !datesOn(pg).has(c.date)) out.push({ hard: true, text: 'The date of service is not on the cited page.' });
  const twin = all.find(x => x.n < c.n && !(x.decision?.act === 'exclude') && x.date === c.date && x.amount === c.amount && key(x.desc) === key(c.desc) && same(docs.find(y => y.id === x.doc)?.provider, d.provider)); if (twin) out.push({ text: `Same provider, date, service and amount as charge ${twin.n}. It may be billed twice.` });
  const rec = docs.filter(x => x.type && x.type !== 'bill' && same(x.provider, d.provider)); if (!rec.length) out.push({ text: `There are no treatment records from ${d.provider}.` }); else if (valid(c.date) && !rec.some(x => x.pages.some(t => datesOn(t).has(c.date)))) out.push({ text: `No treatment record from ${d.provider} shows a visit on ${c.date}.` });
  if (incident && c.date < incident) out.push({ text: 'The service was before the incident.' }); return out;
}

/* Demand letters: every paragraph has to stand on approved chronology entries */
function paraProblems(p, facts) {
  const c = p.cites.map(n => facts.find(f => f.n === n)), out = []; if (!p.cites.length) return [{ hard: true, text: 'This paragraph cites no chronology entry.' }]; if (c.some(x => !x)) return [{ hard: true, text: 'It cites an entry that is not in the approved chronology.' }];
  if (/\$\s?\d|\bdollars?\b/i.test(p.text)) out.push({ hard: true, text: 'Amounts belong only in the expenses and demand sections.' });
  const src = flat(c.map(f => f.summary + ' ' + f.quote).join(' ')), dates = new Set(c.flatMap(f => [f.date, ...datesOn(f.summary + ' ' + f.quote)])); for (const d of datesOn(p.text)) if (!dates.has(d)) out.push({ text: `The date ${d} is not in the cited entries.` });
  const strip = flat(p.text).replace(/\b[a-z]{3,9}\.? \d{1,2},? \d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{4}-\d\d-\d\d\b/g, ' '), nums = [...new Set((strip.match(/\d[\d,]*(?:\.\d+)?/g) || []).filter(n => !(src.match(/\d[\d,]*(?:\.\d+)?/g) || []).includes(n)))]; if (nums.length) out.push({ text: `${nums.join(', ')} ${nums.length > 1 ? 'are' : 'is'} not in the cited entries.` });
  for (const s of ['left', 'right', 'bilateral']) if (new RegExp(`\\b${s}\\b`).test(flat(p.text)) && !new RegExp(`\\b${s}\\b`).test(src)) out.push({ text: `It says "${s}" but the cited entries do not.` });
  for (const w of ['possible', 'suspected', 'mild', 'partial']) if (new RegExp(`\\b${w}`).test(src) && c.length === 1 && !new RegExp(`\\b${w}`).test(flat(p.text))) out.push({ text: `The entry says "${w}" and this paragraph leaves it out.` }); return out;
}
const long = d => valid(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : d;
function plainLetter(facts) {
  const by = {}; for (const f of facts) if (f.category !== 'Other') (by[f.date + '|' + (f.category === 'Incident' ? 'facts' : 'treatment') + '|' + f.provider] ??= []).push(f);
  return Object.entries(by).map(([k, l]) => { const [d, part, who] = k.split('|'), t = x => x.summary.trim().replace(/[^.!?]$/, '$&.'); return { part, text: part === 'facts' ? `On ${long(d)}, the police report states: ${l.map(t).join(' ')}` : `On ${long(d)}, ${who || 'the provider'} recorded: ${l.map(t).join(' ')}`, cites: l.map(x => x.n) }; });
}

/* Word file, written by hand so nothing outside the page is needed */
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const te = new TextEncoder(), parts = [], dir = []; let off = 0; const n2 = v => [v & 255, v >>> 8 & 255], n4 = v => [...n2(v & 65535), ...n2(v >>> 16)];
  for (const [name, text] of files) { const nm = te.encode(name), d = typeof text === 'string' ? te.encode(text) : text, h = [...n2(20), ...n2(0x800), ...n2(0), ...n2(0), ...n2(0x21), ...n4(crc(d)), ...n4(d.length), ...n4(d.length), ...n2(nm.length), ...n2(0)]; parts.push(Uint8Array.from([0x50, 0x4b, 3, 4, ...h]), nm, d); dir.push([Uint8Array.from([0x50, 0x4b, 1, 2, ...n2(20), ...h, ...n2(0), ...n2(0), ...n2(0), ...n4(0), ...n4(off)]), nm]); off += 30 + nm.length + d.length; }
  let size = 0; for (const [h, nm] of dir) { parts.push(h, nm); size += h.length + nm.length; }
  parts.push(Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...n2(files.length), ...n2(files.length), ...n4(size), ...n4(off), 0, 0]));
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out;
}
const X = t => String(t ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const blocksOf = ({ title, lines = [], sections, blocks }) => blocks || [{ t: 'title', text: title }, ...lines.map(text => ({ t: 'p', text })), ...sections.flatMap(s => [{ t: 'h', text: s.h }, ...(s.table ? [{ t: 'table', head: s.table[0], rows: s.table[1], w: s.table[2] }] : s.items.map(text => ({ t: 'p', text })))])];
function docx(spec) {
  const wide = !spec.portrait;
  const r = (t, b) => `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${X(t)}</w:t></w:r>`, p = (t, st, b) => `<w:p>${st ? `<w:pPr><w:pStyle w:val="${st}"/></w:pPr>` : ''}${r(t, b)}</w:p>`;
  const table = (head, rows, w) => { const cell = (t, i, b) => `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${b ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDE7"/>' : ''}</w:tcPr>${p(t, 'Cell', b)}</w:tc>`; return `<w:tbl><w:tblPr><w:tblW w:w="${w.reduce((a, b) => a + b)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="B9B5A8"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${head.map((h, i) => cell(h, i, true)).join('')}</w:tr>${rows.map(x => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${x.map((c, i) => cell(c, i)).join('')}</w:tr>`).join('')}</w:tbl>`; };
  const body = blocksOf(spec).map(b => b.t === 'title' ? p(b.text, 'Title') : b.t === 'h' ? p(b.text, 'Heading1') : b.t === 'table' ? table(b.head, b.rows, b.w) + p('') : String(b.text).split('\n').map(x => p(x)).join('')).join('');
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', st = (id, name, ppr, rpr) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/>'}<w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`, D = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    ['[Content_Types].xml', D + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'],
    ['_rels/.rels', D + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels', D + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>'],
    ['word/styles.xml', `${D}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>${st('Normal', 'Normal', '<w:spacing w:after="100"/>', '')}${st('Title', 'Title', '<w:spacing w:after="160"/>', '<w:b/><w:color w:val="14213D"/><w:sz w:val="40"/>')}${st('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/>', '<w:b/><w:color w:val="14213D"/><w:sz w:val="28"/>')}${st('Cell', 'Cell', '<w:spacing w:before="40" w:after="40"/>', '')}</w:styles>`],
    ['word/footer1.xml', `${D}<w:ftr ${ns}><w:p><w:pPr><w:pStyle w:val="Normal"/><w:jc w:val="center"/></w:pPr>${r('Page ')}<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`],
    ['word/document.xml', `${D}<w:document ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/>${wide ? '<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>' : '<w:pgSz w:w="12240" w:h="15840"/>'}<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`]]);
}
/* PDF file, same content. Built-in Helvetica covers Western European letters; anything else becomes a question mark. */
const HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const ascii = t => String(t ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\u2026/g, '...').replace(/[\u00a0\t]/g, ' ').replace(/[^\x20-\x7e\xa1-\xff\n]/g, '?');
const wid = (t, size, b) => { let w = 0; for (const c of t) w += HW[c.charCodeAt(0) - 32] || 556; return w * size / 1000 * (b ? 1.08 : 1); };
function wrapT(t, size, max, b) { const out = []; for (const line of ascii(t).split('\n')) { let cur = ''; for (let w of line.split(' ')) { while (wid(w, size, b) > max) { let k = w.length; while (k > 1 && wid(w.slice(0, k), size, b) > max) k--; if (cur) { out.push(cur); cur = ''; } out.push(w.slice(0, k)); w = w.slice(k); } const n = cur ? cur + ' ' + w : w; if (wid(n, size, b) > max) { out.push(cur); cur = w; } else cur = n; } out.push(cur); } return out; }
function pdf(spec) {
  const [W, H] = spec.portrait ? [612, 792] : [792, 612], M = 54, pages = []; let ops, y; const page = () => { ops = []; pages.push(ops); y = H - M; }, es = t => t.replace(/[\\()]/g, '\\$&'), f = n => n.toFixed(2);
  const text = (t, x, yy, size, b, navy) => { if (t) ops.push(`${navy ? '0.08 0.13 0.24' : '0 0 0'} rg BT /F${b ? 2 : 1} ${size} Tf ${f(x)} ${f(yy)} Td (${es(t)}) Tj ET`); }; page();
  const para = (t, size, b, navy, after) => { for (const l of wrapT(t, size, W - 2 * M, b)) { if (y - size * 1.35 < M) page(); y -= size * 1.35; text(l, M, y, size, b, navy); } y -= after; };
  for (const b of blocksOf(spec)) {
    if (b.t === 'title') para(b.text, 20, true, true, 8); else if (b.t === 'h') { if (y < M + 70) page(); y -= 8; para(b.text, 14, true, true, 4); } else if (b.t === 'p') para(b.text, 11, false, false, 6);
    else { const k = (W - 2 * M) / b.w.reduce((a, c) => a + c), w = b.w.map(x => x * k), S = 9.5, LH = 12.5, row = (cells, head) => { const l = cells.map((c, i) => wrapT(c, S, w[i] - 10, head)); let from = 0; const n = Math.max(...l.map(x => x.length)); while (from < n) { let room = Math.floor((y - M - 8) / LH); if (room < Math.min(n - from, 3) || (from === 0 && n > room && n * LH < H - 2 * M - 40)) { page(); if (!head) row(b.head, true); room = Math.floor((y - M - 8) / LH); } const m = Math.min(room, n - from), h = m * LH + 8; let x = M; cells.forEach((_, i) => { ops.push(`${head ? '0.93 0.93 0.9 rg ' + [x, y - h, w[i], h].map(f).join(' ') + ' re f ' : ''}0.72 0.71 0.66 RG 0.5 w ${[x, y - h, w[i], h].map(f).join(' ')} re S`); l[i].slice(from, from + m).forEach((t, j) => text(t, x + 5, y - 4 - (j + 0.75) * LH, S, head)); x += w[i]; }); y -= h; from += m; } }; row(b.head, true); for (const r of b.rows) row(r); y -= 12; }
  }
  pages.forEach((o, i) => { const t = `Page ${i + 1} of ${pages.length}`; o.push(`0.4 0.4 0.4 rg BT /F1 9 Tf ${f(W / 2 - wid(t, 9) / 2)} 30 Td (${t}) Tj ET`); });
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}]/Count ${pages.length}>>`, ...['Helvetica', 'Helvetica-Bold'].map(n => `<</Type/Font/Subtype/Type1/BaseFont/${n}/Encoding/WinAnsiEncoding>>`)];
  pages.forEach((o, i) => { const st = o.join('\n'); objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${6 + i * 2} 0 R>>`, `<</Length ${st.length}>>\nstream\n${st}\nendstream`); });
  let out = '%PDF-1.4\n'; const at = objs.map((o, i) => { const k = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return k; }), x = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(k => String(k).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Uint8Array.from(out, c => c.charCodeAt(0) & 255);
}
const L = { TEMPLATES, FIELDS, privacy, readBill, totalOn, billProblems, moneyOn, paraProblems, plainLetter, long, pdf, zip, blocksOf, TYPES, CATS, HIDE, PLAYBOOKS, RECORDS, CONTEXT, redact, problems, gaps, datesOn, valid, guessType, readPlain, docx, same, flat };
if (typeof module !== 'undefined') module.exports = L; else root.FirmLegal = L;
})(typeof window !== 'undefined' ? window : globalThis);
