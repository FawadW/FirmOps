// The ledger file: one change per line, each carrying a fingerprint of the line before it, so an edited or missing line is noticed.
'use strict';
const fs = require('node:fs'), path = require('node:path'), c = require('node:crypto'), { DATA } = require('./auth.js'), FILE = path.join(DATA, 'events.jsonl');
const mark = (prev, body) => c.createHash('sha256').update(prev + body).digest('hex');
function parse(text) {
  const events = []; let tip = '';
  text.split('\n').filter(Boolean).forEach((l, i) => { let x; try { x = JSON.parse(l); } catch { throw new Error(`Line ${i + 1} of events.jsonl cannot be read. Restore the last backup.`); } const h = mark(tip, JSON.stringify(x.e)); if (h !== x.h || x.e.seq !== i + 1) throw new Error(`Line ${i + 1} of events.jsonl was changed outside FirmOps. Restore the last backup.`); tip = h; events.push(x.e); });
  return { events, tip };
}
// A power cut can leave half a line at the end. Nobody was ever told that change was saved, so it is set aside, not guessed at.
function load() {
  if (!fs.existsSync(FILE)) return { events: [], tip: '' }; let t = fs.readFileSync(FILE); const end = t.lastIndexOf(10) + 1;
  if (end < t.length) { fs.appendFileSync(path.join(DATA, 'unfinished.txt'), Buffer.concat([t.subarray(end), Buffer.from('\n')]), { mode: 0o600 }); fs.truncateSync(FILE, end); console.error('The last change was cut off before it was saved. It was set aside in unfinished.txt.'); t = t.subarray(0, end); }
  return parse(t.toString('utf8'));
}
// One server at a time. The running server refreshes this file, and removes it when it stops.
const BEAT = path.join(DATA, 'running'), busy = () => { try { return Date.now() - fs.statSync(BEAT).mtimeMs < 15000; } catch { return false; } }, beat = () => { fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); fs.writeFileSync(BEAT, String(process.pid), { mode: 0o600 }); }, rest = () => fs.rmSync(BEAT, { force: true });
function append(file, line) { fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); const f = fs.openSync(path.join(DATA, file), 'a', 0o600); const size = fs.fstatSync(f).size; try { const b = Buffer.from(line + '\n'); if (fs.writeSync(f, b) !== b.length) throw new Error('The disk is full.'); fs.fsyncSync(f); } catch (e) { try { fs.truncateSync(path.join(DATA, file), size); } catch {} throw e; } finally { fs.closeSync(f); } }
module.exports = { load, parse, busy, beat, rest, add(e, tip) { const h = mark(tip, JSON.stringify(e)); append('events.jsonl', JSON.stringify({ e, h })); return h; }, access: o => append('access.jsonl', JSON.stringify({ at: new Date().toISOString(), ...o })) };
