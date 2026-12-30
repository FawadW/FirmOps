// Encrypted backups. A backup only counts once it has been read back from disk, decrypted, and rebuilt into working books.
'use strict';
const fs = require('node:fs'), path = require('node:path'), c = require('node:crypto'), zlib = require('node:zlib');
const { DATA } = require('./auth.js'), store = require('./store.js'), E = require('./public/engine.js');
const DIR = path.resolve(process.env.BACKUP_DIR || path.join(DATA, '..', 'firmops-backups')), STATE = path.join(DATA, 'backup.json'), MAGIC = 'FIRMOPS-BACKUP-1', NAME = /^firmops-\d{8}-\d{6}\.backup$/;
const usersMark = () => c.createHash('sha256').update(read('users.json')).digest('hex').slice(0, 16);
const newKey = () => c.randomBytes(32).toString('base64');
function key() { const k = Buffer.from(String(process.env.BACKUP_KEY || ''), 'base64'); if (k.length !== 32) throw new Error(process.env.BACKUP_KEY ? 'BACKUP_KEY is not a valid key. Make one with: node manage.js backup-key' : 'BACKUP_KEY is not set, so no backup can be made. Make one with: node manage.js backup-key'); return k; }
const mark = k => c.createHash('sha256').update('firmops' + k.toString('base64')).digest('hex').slice(0, 8), read = f => { try { return fs.readFileSync(path.join(DATA, f), 'utf8'); } catch { return ''; } };
function seal(head, body, k) { const h = Buffer.from(JSON.stringify(head)), iv = c.randomBytes(12), x = c.createCipheriv('aes-256-gcm', k, iv); x.setAAD(h); const d = Buffer.concat([x.update(zlib.gzipSync(JSON.stringify(body))), x.final()]); return Buffer.concat([Buffer.from(`${MAGIC}\n${h}\n`), iv, x.getAuthTag(), d]); }
function open(file, k = key()) {
  const b = fs.readFileSync(file), a = b.indexOf(10), z = b.indexOf(10, a + 1); if (a < 0 || z < 0 || b.subarray(0, a).toString() !== MAGIC) throw new Error('That is not a FirmOps backup.');
  const h = b.subarray(a + 1, z); let head; try { head = JSON.parse(h); } catch { throw new Error('This backup is damaged.'); } if (head.key !== mark(k)) throw new Error('This backup was made with a different BACKUP_KEY. Use the key that was in place at the time.');
  try { const x = c.createDecipheriv('aes-256-gcm', k, b.subarray(z + 1, z + 13)); x.setAAD(h); x.setAuthTag(b.subarray(z + 13, z + 29)); return { head, body: JSON.parse(zlib.gunzipSync(Buffer.concat([x.update(b.subarray(z + 29)), x.final()]))) }; } catch { throw new Error('This backup is damaged or was changed, so it was not used.'); }
}
// Rebuilds the whole firm from the backup in memory and checks the books.
function prove(file, k) {
  const t = Date.now(), { head, body } = open(file, k), h = store.parse(body.events), s = E.replay(h.events), tb = E.trialBalance(s), tr = E.trustRec(s), users = JSON.parse(body.users || '[]');
  if (h.events.length !== head.changes || h.tip !== head.tip) throw new Error('This backup is missing some history.'); if (tb.dr !== tb.cr) throw new Error('The trial balance in this backup does not balance.');
  return { file: path.basename(file), at: head.at, changes: h.events.length, skipped: s.skipped, users: users.length, firm: s.firm.name, ledger: tb.dr, trust: tr.sub, trustOk: tr.ok, ms: Date.now() - t };
}
const list = () => { try { return fs.readdirSync(DIR).filter(f => NAME.test(f)).sort(); } catch { return []; } };
const find = f => { const l = list(); if (!f || f === 'latest') { if (!l.length) throw new Error(`There are no backups in ${DIR}.`); return path.join(DIR, l.at(-1)); } const p = l.includes(f) ? path.join(DIR, f) : path.resolve(f); if (!fs.existsSync(p)) throw new Error(`There is no backup called ${f}.`); return p; };
const status = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return null; } }, setStatus = o => { fs.writeFileSync(STATE + '.new', JSON.stringify(o), { mode: 0o600 }); fs.renameSync(STATE + '.new', STATE); };
// Keep everything for 2 days, then the last one of each day for 30 days, then the last one of each month for a year.
function old(names, now = Date.now()) { const seen = new Set(), out = []; for (const f of [...names].sort().reverse()) { const d = f.slice(8, 16), age = (now - Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6), +f.slice(17, 19), +f.slice(19, 21), +f.slice(21, 23))) / 864e5, slot = age < 2 ? f : age < 31 ? 'd' + d : age < 366 ? 'm' + d.slice(0, 6) : null; if (!slot || seen.has(slot)) out.push(f); else seen.add(slot); } return out; }
function make() {
  const k = key(); fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); if (path.resolve(DIR) === DATA) throw new Error('Keep backups in a different folder from the data.');
  const raw = read('events.jsonl'), events = raw.slice(0, raw.lastIndexOf('\n') + 1), h = store.parse(events), was = status(); if (was && h.events.length < was.changes) throw new Error(`The history has ${h.events.length} changes, but the last backup had ${was.changes}. Some history is missing. Restore the last backup.`);
  const um = usersMark(), at = new Date().toISOString(), head = { at, changes: h.events.length, tip: h.tip, key: mark(k) }, stem = 'firmops-' + at.slice(0, 19).replace(/[-:]/g, '').replace('T', '-'), file = path.join(DIR, stem + '.backup'), tmp = file + '.partial';
  const f = fs.openSync(tmp, 'w', 0o600); try { fs.writeSync(f, seal(head, { events, users: read('users.json'), access: read('access.jsonl') }, k)); fs.fsyncSync(f); } finally { fs.closeSync(f); }
  let p; try { p = prove(tmp, k); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; } fs.renameSync(tmp, file); p.file = path.basename(file); p.bytes = fs.statSync(file).size;
  for (const x of old(list())) fs.rmSync(path.join(DIR, x), { force: true }); setStatus({ at, changes: p.changes, tip: h.tip, file: p.file, users: um }); return p;
}
function restore(name) {
  if (store.busy()) throw new Error('FirmOps is still running. Stop it first, then restore.'); const file = find(name), p = prove(file), { head, body } = open(file), stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'), aside = path.join(DATA, 'replaced-' + stamp);
  fs.mkdirSync(aside, { recursive: true, mode: 0o700 }); const ready = path.join(DATA, 'restoring-' + stamp); fs.mkdirSync(ready, { mode: 0o700 });
  for (const [f, t] of [['events.jsonl', body.events], ['users.json', body.users], ['access.jsonl', body.access]]) if (t) fs.writeFileSync(path.join(ready, f), t, { mode: 0o600, flush: true });
  for (const f of ['events.jsonl', 'users.json', 'access.jsonl', 'backup.json']) if (fs.existsSync(path.join(DATA, f))) fs.renameSync(path.join(DATA, f), path.join(aside, f)); for (const f of fs.readdirSync(ready)) fs.renameSync(path.join(ready, f), path.join(DATA, f)); fs.rmdirSync(ready);
  const now = store.load(); if (now.tip !== head.tip) throw new Error(`The restored files do not match the backup. Your earlier files are in ${aside}.`); setStatus({ at: head.at, changes: head.changes, tip: head.tip, file: path.basename(file), users: usersMark() }); store.access({ what: 'restored a backup', file: path.basename(file), changes: head.changes }); return { ...p, aside };
}
module.exports = { DIR, usersMark, newKey, key, make, prove, restore, list, find, status, old, seal, open };
