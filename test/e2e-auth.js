// Admin password sign-in, Google sign-in (tokeninfo mocked) and the new-registration email alert.
process.env.ADMIN_PASSWORD = 'correct-horse-battery';
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.RESEND_API_KEY = 'test-key';
const assert = require('assert');
const sent = [];
const realFetch = global.fetch;
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
    const tok = new URL(u).searchParams.get('id_token');
    if (tok === 'bad') return new Response('{}', { status: 400 });
    return new Response(JSON.stringify({ aud: process.env.GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 600), email_verified: 'true', email: tok + '@gmail.com', sub: 'sub-' + tok, name: 'G ' + tok }), { status: 200 });
  }
  if (u === 'https://api.resend.com/emails') { sent.push(JSON.parse(opts.body)); return new Response('{"id":"x"}', { status: 200 }); }
  return realFetch(url, opts);
};
const { app, migrate } = require('../src/server');
const { pool } = require('../src/db');

(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const call = async (path, body, cookie = '') => {
    const r = await realFetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, j: await r.json().catch(() => null), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const wait = () => new Promise((r) => setTimeout(r, 150));

  // admin password
  assert.strictEqual((await call('/api/auth/admin-login', { password: 'nope' })).status, 401);
  const a = await call('/api/auth/admin-login', { password: 'correct-horse-battery' });
  assert.strictEqual(a.status, 200); assert(a.cookie.startsWith('fs_session='));
  assert.strictEqual((await call('/api/admin/stats', null, a.cookie)).status, 200);
  assert(Array.isArray((await call('/api/admin/stats', null, a.cookie)).j.recent));
  assert.strictEqual((await realFetch(base + '/admin-login')).status, 200);

  // password registration emails the owner
  sent.length = 0;
  await call('/api/auth/register', { name: 'Riya M', phone: '9811111111', password: 'secret1', email: 'riya@example.com' });
  await wait();
  assert(sent.some((m) => m.to.includes('alimail791@gmail.com') && /Riya M/.test(m.subject)), 'signup email');

  // Google: bad token, new account needs phone, then completes, then signs straight in
  assert.strictEqual((await call('/api/auth/google', { credential: 'bad' })).status, 401);
  const g1 = await call('/api/auth/google', { credential: 'neha' });
  assert.strictEqual(g1.j.need_phone, true); assert(g1.j.gtoken);
  assert.strictEqual((await call('/api/auth/google/complete', { gtoken: g1.j.gtoken, phone: '9811111111' })).status, 400, 'phone taken');
  sent.length = 0;
  const g2 = await call('/api/auth/google/complete', { gtoken: g1.j.gtoken, phone: '9822222222', role: 'student' });
  assert.strictEqual(g2.status, 200); assert.strictEqual(g2.j.role, 'student');
  await wait();
  assert(sent.some((m) => /G neha/.test(m.subject) && /Google/.test(m.html)), 'google signup email');
  const g3 = await call('/api/auth/google', { credential: 'neha' });
  assert.strictEqual(g3.j.ok, true); assert(g3.cookie.startsWith('fs_session='));
  // existing email account gets linked to Google
  const g4 = await call('/api/auth/google', { credential: 'riya' });
  assert.strictEqual(g4.j.need_phone, true, 'riya@gmail.com is a different email than riya@example.com');
  const cfg = await call('/api/public/config');
  assert.strictEqual(cfg.j.google, process.env.GOOGLE_CLIENT_ID);

  srv.close(); await pool.end();
  console.log('ALL AUTH CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
