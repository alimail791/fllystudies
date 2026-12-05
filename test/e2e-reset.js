// Forgot password: WhatsApp-code reset and one-time email link.
process.env.RESEND_API_KEY = 'test';
const assert = require('assert');
const sent = []; const realFetch = global.fetch;
global.fetch = async (url, o = {}) => { if (String(url) === 'https://api.resend.com/emails') { sent.push(JSON.parse(o.body)); return new Response('{}', { status: 200 }); } return realFetch(url, o); };
const bcrypt = require('bcryptjs');
const { app, migrate } = require('../src/server');
const { pool } = require('../src/db');
(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); await migrate();
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const post = async (p, b) => { const r = await realFetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
  await post('/api/auth/register', { name: 'Asha K', phone: '9833333333', password: 'oldpass1', email: 'asha@example.com' });
  // WhatsApp code path (OTP row inserted directly; sending needs Meta)
  await pool.query("INSERT INTO otps (phone, code_hash, expires_at, attempts) VALUES ('9833333333',$1, now() + interval '10 minutes', 0)", [await bcrypt.hash('123456', 8)]);
  assert.strictEqual((await post('/api/auth/reset-password', { phone: '9833333333', code: '000000', password: 'newpass1' })).s, 401);
  assert.strictEqual((await post('/api/auth/reset-password', { phone: '9833333333', code: '123456', password: 'newpass1' })).s, 200);
  assert.strictEqual((await post('/api/auth/login', { phone: '9833333333', password: 'newpass1' })).s, 200);
  assert.strictEqual((await post('/api/auth/login', { phone: '9833333333', password: 'oldpass1' })).s, 401);
  // email link
  sent.length = 0;
  assert.strictEqual((await post('/api/auth/forgot-email', { email: 'nobody@example.com' })).s, 200);
  assert.strictEqual(sent.length, 0);
  await post('/api/auth/forgot-email', { email: 'ASHA@example.com' }); await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(sent.length, 1);
  const t = decodeURIComponent(sent[0].html.match(/reset-password\?t=([^"]+)/)[1]);
  assert.strictEqual((await post('/api/auth/reset-password-link', { t, password: 'third333' })).s, 200);
  assert.strictEqual((await post('/api/auth/reset-password-link', { t, password: 'fourth44' })).s, 401, 'link works once');
  assert.strictEqual((await post('/api/auth/login', { phone: '9833333333', password: 'third333' })).s, 200);
  assert.strictEqual((await realFetch(base + '/reset-password?t=x')).status, 200);
  srv.close(); await pool.end(); console.log('ALL RESET CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
