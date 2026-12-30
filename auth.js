// Passwords, authenticator codes and the user file. Uses only what ships with Node.
'use strict';
const c = require('node:crypto'), fs = require('node:fs'), path = require('node:path'), { promisify } = require('node:util');
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data')), FILE = path.join(DATA, 'users.json'), scrypt = promisify(c.scrypt), COST = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const users = () => fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
function saveUsers(l) { fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); fs.writeFileSync(FILE + '.new', JSON.stringify(l, null, 1), { mode: 0o600 }); fs.renameSync(FILE + '.new', FILE); }
async function hash(pw) { const salt = c.randomBytes(16); return salt.toString('hex') + ':' + (await scrypt(pw, salt, 32, COST)).toString('hex'); }
async function check(pw, stored) { const [s, h] = stored.split(':'), got = await scrypt(pw, Buffer.from(s, 'hex'), 32, COST); return c.timingSafeEqual(got, Buffer.from(h, 'hex')); }
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = buf => { let bits = '', o = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i + 5 <= bits.length; i += 5) o += A[parseInt(bits.slice(i, i + 5), 2)]; return o; };
const un32 = s => { let bits = ''; for (const x of s) bits += A.indexOf(x).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))); };
function code(secret, step) { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = c.createHmac('sha1', un32(secret)).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); }
// The matching time step, or 0. One step of clock drift is allowed each way.
function codeStep(secret, given, now = Date.now()) { const t = Math.floor(now / 30000), g = Buffer.from(String(given || '').replace(/\s/g, '').padEnd(6).slice(0, 7)); for (const s of [t, t - 1, t + 1]) { const x = Buffer.from(code(secret, s)); if (g.length === x.length && c.timingSafeEqual(g, x)) return s; } return 0; }
module.exports = { DATA, users, saveUsers, hash, check, newSecret: () => b32(c.randomBytes(20)), code, codeStep };
