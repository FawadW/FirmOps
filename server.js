// FirmOps, self-hosted. No outside packages. Every change is checked here with the signed-in person's own roles.
'use strict';
const zlib = require('node:zlib'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), c = require('node:crypto');
const { execFile } = require('node:child_process'), auth = require('./auth.js'), backup = require('./backup.js'), people = require('./people.js'), store = require('./store.js'), E = require('./public/engine.js');
const env = process.env, PORT = +env.PORT || 8080, BIND = env.BIND || '127.0.0.1', LOCAL = env.LOCAL_TEST === '1', PROXY = env.BEHIND_PROXY === '1';
const KEY = env.ANTHROPIC_API_KEY || '', MODEL = env.AI_MODEL || 'claude-sonnet-5-6', AI_URL = env.AI_URL || 'https://api.anthropic.com/v1/messages', IDLE = (+env.IDLE_MINUTES || 30) * 6e4, LONGEST = 12 * 36e5;
const COOKIE = LOCAL ? 'firmops' : '__Host-firmops';
for (let i = 0; store.busy(); i++) { if (i === 20) { console.error('Another FirmOps server is already using this data folder.'); process.exit(1); } if (!i) console.log('Waiting for the last FirmOps server to finish.'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }
store.beat(); setInterval(store.beat, 5000); for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => { store.rest(); process.exit(0); });
let { events, tip } = store.load(), state = E.replay(events); if (state.skipped) console.error(`Warning: ${state.skipped} saved changes no longer pass the rules and were skipped.`);
{ const b = backup.status(); if (b && (events.length < b.changes || (b.changes && events[b.changes - 1] && store.parse(require('node:fs').readFileSync(path.join(auth.DATA, 'events.jsonl'), 'utf8').split('\n').slice(0, b.changes).join('\n')).tip !== b.tip))) { console.error('The saved history does not match the last backup, so some of it is missing or was replaced. Restore the last backup: node manage.js restore latest'); store.rest(); process.exit(1); } }
const sessions = new Map(), fails = new Map(), used = new Map(), aiUse = new Map(), sha = s => c.createHash('sha256').update(s).digest('hex');
let ucache = { t: -1, l: [] }; const users = () => { const f = path.join(auth.DATA, 'users.json'); let t = 0; try { const s = fs.statSync(f); t = s.mtimeMs + s.size / 1e9; } catch {} if (t !== ucache.t) ucache = { t, l: auth.users() }; return ucache.l; };
const today = () => new Date().toLocaleDateString('en-CA'); // set TZ to the firm's time zone
const ipOf = q => PROXY && String(q.headers['x-forwarded-for'] || '').split(',').pop().trim() || q.socket.remoteAddress;
const HEAD = { 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store', ...(LOCAL ? {} : { 'strict-transport-security': 'max-age=31536000' }) };
const send = (r, n, body, type = 'application/json', more = {}) => { r.writeHead(n, { ...HEAD, 'content-type': type, ...more }); r.end(type === 'application/json' ? JSON.stringify(body) : body); };
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2' };
const list = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? list(path.join(d, f.name)) : [path.join(d, f.name)]), ROOT = path.join(__dirname, 'public'), FILES = new Map(list(ROOT).map(f => ['/' + path.relative(ROOT, f).split(path.sep).join('/'), f])), OPEN = p => ['/login.js', '/setup.js', '/vendor/qrcode.js'].includes(p) || p.startsWith('/fonts/'), PAGE = { '/setup': '/setup.html', '/account': '/account.html', '/': '/index.html' };
function body(q, max) { return new Promise((ok, no) => { let n = 0; const b = []; q.on('data', d => { n += d.length; if (n > max) { no(Object.assign(new Error('That is too large.'), { status: 413 })); q.pause(); } else b.push(d); }); q.on('end', () => { try { const j = JSON.parse(Buffer.concat(b).toString('utf8')); if (!j || typeof j !== 'object' || Array.isArray(j)) throw 0; ok(j); } catch { no(Object.assign(new Error('That request was not understood.'), { status: 400 })); } }); q.on('error', no); }); }
function session(q) {
  const t = String(q.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1); if (!t) return null; const k = sha(t), s = sessions.get(k), now = Date.now(); if (!s) return null;
  const u = users().find(x => x.email === s.email); if (!u || u.off || u.rev !== s.rev || now - s.seen > IDLE || now - s.start > LONGEST) { sessions.delete(k); return null; }
  return { k, s, u, roles: u.roles.filter(r => Object.hasOwn(E.ROLES, r)) };
}
const tooMany = (k, max) => { const f = fails.get(k); if (f && Date.now() - f.t > 9e5) { fails.delete(k); return false; } return f && f.n >= max; }, fail = k => { const f = fails.get(k) || { n: 0 }; fails.set(k, { n: f.n + 1, t: Date.now() }); };
let dummy; auth.hash(c.randomBytes(16).toString('hex')).then(h => { dummy = h; });
// The last time each person signed in, and the recent sign-in history, from the access log.
const lastIn = new Map(), recentLog = () => { let t = ''; try { t = fs.readFileSync(path.join(auth.DATA, 'access.jsonl'), 'utf8'); } catch {} return t.split('\n').filter(Boolean).slice(-4000).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }); }; for (const x of recentLog()) if (x.what === 'signed in') lastIn.set(x.email, x.at);
function begin(r, u, out) { const t = c.randomBytes(32).toString('base64url'), now = Date.now(); sessions.set(sha(t), { email: u.email, rev: u.rev, start: now, seen: now }); lastIn.set(u.email, new Date(now).toISOString()); send(r, 200, out, 'application/json', { 'set-cookie': `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Strict${LOCAL ? '' : '; Secure'}` }); }
// A fresh code from the person's phone, asked for before anything that changes who can get in. It covers 10 minutes.
function confirmed(me, code, always) {
  if (!always && me.s.sure > Date.now() - 6e5) return; if (!code) throw Object.assign(new Error('Enter the 6-digit code from your authenticator app to confirm it is you.'), { status: 403, code: 'code_needed' });
  const k = 'c:' + me.u.email; if (tooMany(k, 6)) throw Object.assign(new Error('Too many tries. Wait 15 minutes, then try again.'), { status: 429 }); const step = auth.codeStep(me.u.totp, code); if (!step || used.get(me.u.email) >= step) { fail(k); throw Object.assign(new Error('That code is not right, or was already used. Wait for the next one.'), { status: 403, code: 'code_needed' }); } used.set(me.u.email, step); fails.delete(k); me.s.sure = Date.now();
}
async function login(q, r) {
  const b = await body(q, 4096), email = String(b.email || '').trim().toLowerCase().slice(0, 200), ip = ipOf(q), ku = 'u:' + email + '|' + ip, ka = 'a:' + email, ki = 'i:' + ip;
  if (tooMany(ku, 5) || tooMany(ka, 20) || tooMany(ki, 30)) return send(r, 429, { error: 'Too many tries. Wait 15 minutes, then try again.' });
  for (const k of [ku, ka, ki]) fail(k); // counted before the check, so many at once cannot slip through
  const u = users().find(x => x.email === email && !x.off), good = await auth.check(String(b.password || '').slice(0, 500), u?.pass || dummy), step = u ? auth.codeStep(u.totp, b.code) : 0;
  if (!u?.pass || !good || !step || used.get(email) >= step) { store.access({ what: 'sign-in refused', email, ip }); return send(r, 401, { error: 'The email, password or code is not right. Codes work once each, so wait for a new one if you just used it.' }); }
  used.set(email, step); fails.delete(ku); fails.delete(ka); store.access({ what: 'signed in', email, ip }); begin(r, u, { ok: true });
}
// Each login is sent only the parts of the firm's records its roles can open. The full records never leave this process.
let made = new Map(), madeAt = -1; const viewOf = me => { if (madeAt !== events.length) { made = new Map(); madeAt = events.length; } const k = me.u.email + '|' + me.roles.join(); if (!made.has(k)) made.set(k, E.project(state, me.roles, me.u.email)); return made.get(k); };
const sendState = (q, r, me, more = {}) => { const b = zlib.gzipSync(JSON.stringify({ v: events.length, state: viewOf(me), ...more }), { level: 1 }); r.writeHead(200, { ...HEAD, 'content-type': 'application/json', 'content-encoding': 'gzip' }); r.end(b); };
async function change(q, r, me) {
  const b = await body(q, 3e7), role = String(b.role), type = String(b.type), refuse = (n, error) => { store.access({ what: 'change refused', email: me.u.email, type: type.slice(0, 40), role: role.slice(0, 20), why: error }); send(r, n, { error, code: 'rejected' }); };
  if (!me.roles.includes(role)) return refuse(403, 'Your login does not include that role.');
  if (!Object.hasOwn(E.CAN, type) || !b.args || typeof b.args !== 'object') return refuse(400, 'That is not a change FirmOps knows.');
  if (b.base !== events.length) return refuse(409, 'Someone else saved a change a moment ago. Your screen is up to date now, so please do that step again.');
  // Who, when and which role come from the server, never from the page.
  const seq = events.length + 1, ev = { id: String(seq).padStart(8, '0'), seq, type, role, user: me.u.name, email: me.u.email, date: today(), at: new Date().toISOString(), rules: 2, args: b.args };
  let x; try { x = E.attempt(state, ev); } catch { return refuse(400, 'That change was not complete.'); } if (!x.ok) return refuse(409, x.error);
  tip = store.add(ev, tip); events.push(ev); state = x.state; sendState(q, r, me);
}
async function ai(q, r, me) {
  if (!KEY) return send(r, 503, { error: 'AI is not set up.', code: 'not_granted' }); const b = await body(q, 1e6), now = Date.now(), u = (aiUse.get(me.u.email) || []).filter(t => now - t < 6e4); if (u.length >= 40) return send(r, 429, { error: 'Too many requests.', code: 'rate_limited' }); aiUse.set(me.u.email, [...u, now]);
  const prompt = E.L.redact(String(b.prompt || ''), state.playbooks.redaction.hide); if (!prompt || prompt.length > 6e5) return send(r, 400, { error: 'That request is empty or too long.', code: 'unavailable' });
  try {
    const a = await fetch(AI_URL, { method: 'POST', signal: AbortSignal.timeout(85000), headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: MODEL, max_tokens: 16000, messages: [{ role: 'user', content: prompt }] }) }); store.access({ what: 'asked the AI', email: me.u.email, characters: prompt.length, result: a.status });
    if (!a.ok) { console.error('AI answered', a.status); return send(r, 502, { error: 'The AI is not available.', code: a.status === 429 ? 'rate_limited' : [401, 403].includes(a.status) ? 'not_granted' : 'unavailable' }); }
    const j = await a.json(), t = (j.content || []).filter(x => x.type === 'text').map(x => x.text).join(''), i = t.indexOf('{'), z = t.lastIndexOf('}'); if (j.stop_reason === 'max_tokens' || i < 0) throw 0; send(r, 200, { result: JSON.parse(t.slice(i, z + 1)) });
  } catch { send(r, 502, { error: 'The AI is not available.', code: 'unavailable' }); }
}
// Backups run in their own process, so nobody waits on them. Every hour that has new changes gets one.
let backing = false, trouble = ''; const behind = () => { const b = backup.status(); return b ? (events.length > b.changes ? Date.now() - Date.parse(events[b.changes].at) : b.users !== backup.usersMark() ? Date.now() - fs.statSync(path.join(auth.DATA, 'users.json')).mtimeMs : 0) : Infinity; }, safe = () => !trouble && behind() < 2 * 36e5;
function backUp() {
  if (backing || (backup.status() && backup.status().changes === events.length && backup.status().users === backup.usersMark() && !trouble)) return; if (!env.BACKUP_KEY) { trouble = 'Backups are off. BACKUP_KEY is not set.'; return; } backing = true;
  execFile(process.execPath, [path.join(__dirname, 'manage.js'), 'backup'], { timeout: 30 * 6e4 }, (e, out, err) => { backing = false; const was = trouble; trouble = e ? String(err || e.message).trim().split('\n').at(-1).slice(0, 300) : ''; if (e || was) { console.error(e ? 'Backup failed: ' + trouble : 'Backups are working again.'); store.access({ what: e ? 'backup failed' : 'backups working again', why: trouble }); } });
}
setTimeout(backUp, +env.BACKUP_FIRST_MS || 5000).unref(); setInterval(backUp, +env.BACKUP_EVERY_MS || 36e5).unref();
const server = http.createServer(async (q, r) => {
  try {
    const u = new URL(q.url, 'http://x'), p = u.pathname, get = q.method === 'GET', post = q.method === 'POST';
    if (p === '/health') return send(r, 200, { ok: true }); if (p === '/health/backup') return send(r, safe() ? 200 : 503, { ok: safe() });
    if (post) { let o = ''; try { o = new URL(q.headers.origin).host; } catch {} if (o !== q.headers.host || !/^application\/json/.test(q.headers['content-type'] || '')) return send(r, 403, { error: 'That request did not come from FirmOps.' }); }
    if (post && p === '/api/login') return await login(q, r);
    if (post && (p === '/api/setup/look' || p === '/api/setup')) { const ip = ipOf(q), k = 's:' + ip; if (tooMany(k, 30)) return send(r, 429, { error: 'Too many tries. Wait 15 minutes, then try again.' }); const b = await body(q, 4096); try { if (p === '/api/setup/look') return send(r, 200, people.look(b.token)); const u = await people.finish(b.token, b.password, b.code, used); ucache.t = -1; fails.delete(k); store.access({ what: 'finished setting up', email: u.email, ip }); return begin(r, u, { ok: true }); } catch (e) { fail(k); throw e; } }
    const me = session(q);
    if (get && p === '/login') return me ? send(r, 302, '', 'text/plain', { location: '/' }) : send(r, 200, fs.readFileSync(FILES.get('/login.html')), TYPE['.html']);
    if (get && p === '/setup') return send(r, 200, fs.readFileSync(FILES.get(PAGE[p])), TYPE['.html']);
    if (get && OPEN(p) && FILES.has(p)) return send(r, 200, fs.readFileSync(FILES.get(p)), TYPE[path.extname(p)] || 'text/plain');
    if (!me) return p === '/' ? send(r, 302, '', 'text/plain', { location: '/login' }) : send(r, 401, { error: 'Sign in first.' });
    if (!me.roles.length) return send(r, 403, { error: 'This login has no roles.' });
    // Background refreshes do not keep an unattended screen signed in. Anything the person does, does.
    if (post || p === '/') me.s.seen = Date.now();
    if (get && p === '/me.js') { store.access({ what: 'opened FirmOps', email: me.u.email, ip: ipOf(q), roles: me.roles }); return send(r, 200, 'window.FIRMOPS_USER = ' + JSON.stringify({ name: me.u.name, email: me.u.email, roles: me.roles, ai: !!KEY, ...(me.roles.includes('admin') ? { backup: { ok: safe(), at: backup.status()?.at || null, trouble } } : {}) }).replace(/</g, '\\u003c') + ';', TYPE['.js']); }
    if (get && p === '/api/state') return u.searchParams.get('after') === String(events.length) ? send(r, 200, { v: events.length }) : sendState(q, r, me);
    if (post && p === '/api/events') return await change(q, r, me);
    if (post && p === '/api/ai') return await ai(q, r, me);
    if (post && p === '/api/password') { const b = await body(q, 4096); confirmed(me, b.code, true); const k = 'p:' + me.u.email; if (tooMany(k, 5)) return send(r, 429, { error: 'Too many tries. Wait 15 minutes, then try again.' }); let u; try { u = await people.password(me.u, b.now, b.next); } catch (e) { fail(k); throw e; } fails.delete(k); ucache.t = -1; me.s.rev = u.rev; store.access({ what: 'changed their password', email: u.email }); return send(r, 200, { ok: true }); }
    if (p === '/api/people' || p === '/api/signins') {
      if (!me.roles.includes('admin')) { store.access({ what: 'change refused', email: me.u.email, type: 'people', why: 'not an administrator' }); return send(r, 403, { error: 'Only an administrator can manage logins.', code: 'rejected' }); }
      if (get && p === '/api/signins') return send(r, 200, { list: recentLog().filter(x => !['opened FirmOps', 'asked the AI'].includes(x.what)).slice(-60).reverse().map(x => ({ at: x.at, email: x.email || '', ip: x.ip || '', what: x.what, why: x.detail || x.why || '' })) });
      const L = () => people.show(me.u, users(), lastIn); if (get) return send(r, 200, { list: L() });
      if (post) { const b = await body(q, 1e5); confirmed(me, b.code); const x = people.change(me.u, b); ucache.t = -1; store.access({ what: 'managed a login', email: me.u.email, detail: x.what }); return send(r, 200, { list: L(), link: x.link, email: x.email, name: x.name }); }
    }
    if (post && p === '/api/logout') { sessions.delete(me.k); store.access({ what: 'signed out', email: me.u.email }); return send(r, 200, { ok: true }, 'application/json', { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict${LOCAL ? '' : '; Secure'}` }); }
    const f = get && FILES.get(PAGE[p] || p); if (f) return send(r, 200, fs.readFileSync(f), TYPE[path.extname(f)] || 'text/plain');
    send(r, 404, { error: 'Not found.' });
  } catch (e) { if (!e.status) console.error('Request failed:', e.message); if (!r.headersSent) send(r, e.status || 500, { error: e.status ? e.message : 'The server had a problem.', code: e.code === 'code_needed' ? e.code : 'rejected' }); }
});
setInterval(() => { const n = Date.now(); for (const [k, s] of sessions) if (n - s.seen > IDLE || n - s.start > LONGEST) sessions.delete(k); for (const [k, f] of fails) if (n - f.t > 9e5) fails.delete(k); }, 6e4).unref();
server.listen(PORT, BIND, () => console.log(`FirmOps is running on ${BIND}:${PORT} with ${events.length} saved changes. AI is ${KEY ? 'on, ' + MODEL : 'off'}. Backups are ${env.BACKUP_KEY ? 'on, in ' + backup.DIR : 'OFF: set BACKUP_KEY'}.`));
