// Adding people, changing what they can do, and one-time setup links. The administrator never sees anyone's password or phone key.
'use strict';
const c = require('node:crypto'), auth = require('./auth.js'), E = require('./public/engine.js');
const DAYS = 3, sha = s => c.createHash('sha256').update(s).digest('hex'), no = (m, status = 409) => { throw Object.assign(new Error(m), { status }); };
const state = u => u.off ? 'off' : u.pass ? 'active' : u.invite && u.invite.until > Date.now() ? 'waiting' : 'expired';
const invite = u => { const t = c.randomBytes(32).toString('base64url'); delete u.pass; u.totp = auth.newSecret(); u.invite = { h: sha(t), until: Date.now() + DAYS * 864e5 }; u.rev = (u.rev || 0) + 1; return t; };
const weak = (p, u) => { const l = String(p).toLowerCase(); if (typeof p !== 'string' || p.length < 14) return 'Use at least 14 characters. A few unrelated words work well.'; if (p.length > 200) return 'Use 200 characters or fewer.'; if (new Set(l).size < 6) return 'That password repeats the same characters. Choose another.'; const own = [u.email.split('@')[0], ...u.name.split(/\s+/)].map(x => x.toLowerCase()).filter(x => x.length > 3); if (own.some(x => l.includes(x)) || /firmops|password/.test(l)) return 'Leave out your name, your email, "password" and "FirmOps".'; return ''; };
// Whoever controls a partner's login can approve letters and discounts, so an administrator alone cannot take one over or create one.
const blocked = (me, u) => u.email === me.email ? 'You cannot change your own login here. Another administrator can.' : u.roles.includes('partner') && !me.roles.includes('partner') ? 'Only an administrator who is also a billing partner can change a partner\'s login.' : '';
const show = (me, l, last) => l.map(u => ({ email: u.email, name: u.name, roles: u.roles, state: state(u), until: u.invite?.until || null, last: last.get(u.email) || null, me: u.email === me.email, blocked: blocked(me, u) })).sort((a, b) => (a.state === 'off') - (b.state === 'off') || a.name.localeCompare(b.name));
function change(me, a) {
  const l = auth.users(), email = String(a.email || '').trim().toLowerCase(), roles = x => { const r = [...new Set(Array.isArray(x) ? x.map(String) : [])]; if (!r.length) no('Choose at least one role.'); if (r.some(y => !Object.hasOwn(E.ROLES, y))) no('That is not a role.'); if (r.includes('partner') && !me.roles.includes('partner')) no('Only a billing partner can give someone the billing partner role.'); return r; };
  if (a.do === 'add') {
    if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(email) || email.length > 200) no('That is not an email address.'); const name = String(a.name || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!/[a-z]/i.test(name)) no('What is their full name?'); if (l.some(u => u.email === email)) no('That person already has a login.'); if (l.length >= 500) no('That is the most logins one server can hold.');
    const u = { email, name, roles: roles(a.roles), rev: 0 }, link = invite(u); auth.saveUsers([...l, u]); return { link, email, name, what: `added ${email} as ${u.roles.join(', ')}` };
  }
  const u = l.find(x => x.email === email) || no('No one has that login.'), b = blocked(me, u); if (b) no(b, 403); let link, what;
  if (a.do === 'roles') { const r = roles(a.roles); if (JSON.stringify([...r].sort()) === JSON.stringify([...u.roles].sort())) no('There is nothing to change.'); what = `changed ${email} from ${u.roles.join(', ')} to ${r.join(', ')}`; u.roles = r; u.rev++; }
  else if (a.do === 'reset') { if (u.off) no('That login is off. Turn it on first.'); link = invite(u); what = `reset the login of ${email}`; }
  else if (a.do === 'off') { if (u.off) no('That login is already off.'); u.off = true; u.rev++; what = `turned off ${email}`; }
  else if (a.do === 'on') { if (!u.off) no('That login is already on.'); delete u.off; link = invite(u); what = `turned on ${email}`; } // someone coming back sets up again
  else no('That is not something this screen does.');
  auth.saveUsers(l); return { link, email, name: u.name, what };
}
const holder = t => { const h = sha(String(t || '')); return auth.users().find(u => !u.off && !u.pass && u.invite && u.invite.until > Date.now() && u.invite.h === h) || no('This link has expired or was already used. Ask your administrator for a new one.', 404); };
const look = t => { const u = holder(t); return { name: u.name, email: u.email, key: u.totp, uri: `otpauth://totp/FirmOps:${encodeURIComponent(u.email)}?secret=${u.totp}&issuer=FirmOps` }; };
async function finish(t, pass, code, used) {
  const u = holder(t), w = weak(pass, u); if (w) no(w); const step = auth.codeStep(u.totp, code); if (!step) no('That code is not right. Check that the app shows FirmOps, and use the newest code.'); const h = await auth.hash(pass), l = auth.users(), x = l.find(y => y.email === u.email); if (!x || x.pass || x.invite?.h !== u.invite.h) no('This link was already used.', 404);
  x.pass = h; delete x.invite; x.rev++; auth.saveUsers(l); used.set(x.email, step); return x;
}
async function password(me, now, next) { const l0 = auth.users().find(u => u.email === me.email); if (!(await auth.check(String(now || '').slice(0, 500), l0.pass))) no('The current password is not right.', 403); if (now === next) no('Choose a password that is different from the current one.'); const w = weak(next, me); if (w) no(w); const h = await auth.hash(next), l = auth.users(), u = l.find(x => x.email === me.email); u.pass = h; u.rev++; auth.saveUsers(l); return u; }
module.exports = { show, change, look, finish, password, weak };
