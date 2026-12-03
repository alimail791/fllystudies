// Tests for payments, WhatsApp OTP/alerts, packs, offers, interview, parent view, reminders, expert review.
process.env.ADMIN_PHONES = '9000000001';
process.env.RAZORPAY_KEY_ID = 'rzp_test_x'; process.env.RAZORPAY_KEY_SECRET = 'secret_x'; process.env.RAZORPAY_WEBHOOK_SECRET = 'wh_x';
process.env.WA_PHONE_NUMBER_ID = '123'; process.env.WA_ACCESS_TOKEN = 'tok';
const crypto = require('crypto');
const assert = require('assert');

// Intercept outbound calls to Razorpay and Meta.
const realFetch = global.fetch; const WA_SENT = []; let orderN = 0;
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('https://api.razorpay.com/v1/orders')) { orderN++; return new Response(JSON.stringify({ id: 'order_t' + orderN, amount: JSON.parse(opts.body).amount }), { status: 200 }); }
  if (u.startsWith('https://graph.facebook.com/')) { WA_SENT.push(JSON.parse(opts.body)); return new Response('{"messages":[{"id":"x"}]}', { status: 200 }); }
  return realFetch(url, opts);
};

const { app, migrate, runReminders } = require('../src/server');
const { pool } = require('../src/db');
let base; const jars = {};
async function call(who, method, path, body, raw) {
  const headers = {}; if (jars[who]) headers.cookie = jars[who];
  let b = body; if (body && !raw) { headers['content-type'] = 'application/json'; b = JSON.stringify(body); }
  if (raw) Object.assign(headers, raw);
  const r = await realFetch(base + path, { method, headers, body: b });
  const sc = r.headers.get('set-cookie'); if (sc) jars[who] = sc.split(';')[0];
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
const ok = (r, m) => { if (r.status >= 400) { console.error(m, r.status, r.body); process.exit(1); } return r.body; };
const sign = (s, data) => crypto.createHmac('sha256', s).update(data).digest('hex');

(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  const srv = app.listen(0); base = 'http://127.0.0.1:' + srv.address().port;
  assert.strictEqual((await realFetch(base + '/parent')).status, 200);

  // --- OTP sign-up via WhatsApp ---
  const s1 = ok(await call('s', 'POST', '/api/auth/otp/send', { phone: '9811111111' }), 'otp send');
  assert.strictEqual(s1.exists, false);
  const code = WA_SENT.at(-1).template.components[0].parameters[0].text; assert(/^\d{6}$/.test(code));
  assert.strictEqual((await call('s', 'POST', '/api/auth/otp/verify', { phone: '9811111111', code: '000000' })).status, 401, 'wrong code');
  const need = ok(await call('s', 'POST', '/api/auth/otp/verify', { phone: '9811111111', code }), 'otp verify'); assert(need.need_name);
  ok(await call('s', 'POST', '/api/auth/otp/send', { phone: '9811111111' }), 'otp resend');
  const code2 = WA_SENT.at(-1).template.components[0].parameters[0].text;
  const v = ok(await call('s', 'POST', '/api/auth/otp/verify', { phone: '9811111111', code: code2, name: 'Priya S' }), 'otp verify name'); assert.strictEqual(v.role, 'student');
  ok(await call('s', 'PUT', '/api/me/profile', { target_level: 'PG', field: 'Computer Science & Data', countries: ['United Kingdom'], parent_phone: '9822222222', score: 70 }), 'profile');

  // --- free limits (direct student, no consultant) ---
  const ans = { answers: { moment: 'A long enough answer about my project and why I picked this field of study.', why_course: 'Machine learning depth.' } };
  ok(await call('s', 'POST', '/api/me/sops/draft', ans), 'draft1'); ok(await call('s', 'POST', '/api/me/sops/draft', ans), 'draft2');
  const d3 = await call('s', 'POST', '/api/me/sops/draft', ans); assert.strictEqual(d3.status, 402); assert(d3.body.upgrade);
  assert.strictEqual((await call('s', 'POST', '/api/me/sops', { body: 'x', status: 'review' })).status, 402, 'expert review needs pack');

  // --- payment: order -> verify -> entitlement ---
  const st = ok(await call('s', 'GET', '/api/billing/status'), 'billing status'); assert(st.enabled && st.products.some((p) => p.id === 'sop_expert'));
  assert.strictEqual((await call('s', 'POST', '/api/billing/order', { product: 'plan_growth' })).status, 403, 'student cannot buy consultant plan');
  const o = ok(await call('s', 'POST', '/api/billing/order', { product: 'sop_expert' }), 'order');
  assert.strictEqual((await call('s', 'POST', '/api/billing/verify', { order_id: o.order_id, payment_id: 'pay_1', signature: 'bad' })).status, 400, 'bad signature');
  ok(await call('s', 'POST', '/api/billing/verify', { order_id: o.order_id, payment_id: 'pay_1', signature: sign('secret_x', `${o.order_id}|pay_1`) }), 'verify');
  ok(await call('s', 'POST', '/api/me/sops/draft', ans), 'draft after pack');
  const sop = ok(await call('s', 'POST', '/api/me/sops', { kind: 'SOP', target: 'Uni', body: 'My SOP text', status: 'review' }), 'review with pack');
  assert(WA_SENT.some((m) => /Payment received/.test(JSON.stringify(m))), 'payment WhatsApp alert');

  // webhook path (visa pack)
  const o2 = ok(await call('s', 'POST', '/api/billing/order', { product: 'visa' }), 'order2');
  const ev = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: o2.order_id } } } });
  assert.strictEqual((await call('x', 'POST', '/api/billing/webhook', ev, { 'content-type': 'application/json', 'x-razorpay-signature': 'nope' })).status, 400);
  ok(await call('x', 'POST', '/api/billing/webhook', ev, { 'content-type': 'application/json', 'x-razorpay-signature': sign('wh_x', ev) }), 'webhook');
  const st2 = ok(await call('s', 'GET', '/api/billing/status'), 'status2'); assert(st2.owned.includes('visa') && st2.owned.includes('sop_expert'));

  // --- mock interview (pack owned -> unlimited) ---
  const iv = ok(await call('s', 'GET', '/api/me/interview?country=USA'), 'iv q'); assert(iv.questions.length >= 5);
  const good = 'I chose this MS because my B.Tech project in machine learning showed me I need deeper modules in data systems. My father is sponsoring me with savings and an education loan, and after graduation I will return to India for a data role.';
  const r1 = ok(await call('s', 'POST', '/api/me/interview', { country: 'USA', answers: iv.questions.map(() => good) }), 'iv1');
  const r2 = ok(await call('s', 'POST', '/api/me/interview', { country: 'USA', answers: iv.questions.map(() => 'I want to settle there, my agent said so') }), 'iv2');
  assert(r1.score > r2.score, 'good answers score higher');

  // --- AI doc read without key ---
  const fd = new FormData(); fd.append('doc_type', 'Passport'); fd.append('file', new Blob([Buffer.from('%PDF-1.4')], { type: 'application/pdf' }), 'p.pdf');
  const rd = await call('s', 'POST', '/api/me/docs/read', fd, {}); assert.strictEqual(rd.status, 200); assert.strictEqual(rd.body.ai, false);

  // --- offers ---
  ok(await call('s', 'POST', '/api/me/apps', { title: 'Uni A · MSc' }), 'app a');
  ok(await call('s', 'POST', '/api/me/apps', { title: 'Uni B · MSc', deadline: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) }), 'app b');
  const apps = ok(await call('s', 'GET', '/api/me/apps'), 'apps');
  const A = apps.find((x) => x.title.startsWith('Uni A'));
  ok(await call('s', 'PUT', `/api/me/apps/${A.id}/offer`, { type: 'Unconditional', tuition_inr: 2500000, scholarship_inr: 300000, deposit_inr: 250000, accept_by: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) }), 'offer');
  const offers = ok(await call('s', 'GET', '/api/me/offers'), 'offers');
  assert.strictEqual(offers.list.length, 1); assert.strictEqual(offers.best.id, A.id); assert.strictEqual(offers.list[0].net_first_year, 2200000);
  assert(offers.flags.length === 1, 'accept-by warning');

  // --- parent view ---
  ok(await call('p', 'POST', '/api/auth/register', { name: 'Parent S', phone: '9822222222', password: 'secret12', role: 'parent' }), 'parent reg');
  const pv = ok(await call('p', 'GET', '/api/parent/overview'), 'parent overview'); assert.strictEqual(pv.children.length, 1); assert.strictEqual(pv.children[0].name, 'Priya S');
  assert.strictEqual((await call('p', 'GET', '/api/me/sops')).status, 200); // harmless own data
  assert.strictEqual((await call('s', 'GET', '/api/parent/overview')).status, 403, 'student blocked from parent api');

  // --- reminders: deadline in 3 days -> WhatsApp to student and parent, once ---
  const before = WA_SENT.length; await runReminders(); const sent = WA_SENT.slice(before).map((m) => JSON.stringify(m));
  assert(sent.some((m) => m.includes('closes in 3 days') && m.includes('919811111111')), 'student deadline alert');
  assert(sent.some((m) => m.includes('closes in 3 days') && m.includes('919822222222')), 'parent deadline alert');
  const mid = WA_SENT.length; await runReminders(); assert.strictEqual(WA_SENT.slice(mid).filter((m) => JSON.stringify(m).includes('closes in 3')).length, 0, 'no duplicate');

  // --- consultant plan purchase + lead alert ---
  ok(await call('c', 'POST', '/api/auth/register', { name: 'Akbar', phone: '9876543210', password: 'secret12', role: 'consultant', workspace_name: 'Raise Overseas' }), 'c reg');
  const cme = ok(await call('c', 'GET', '/api/auth/me'), 'cme');
  const before2 = WA_SENT.length;
  ok(await call('x', 'POST', '/api/public/leads', { name: 'Lead Z', phone: '9700000000', interest: 'MS UK', workspace_code: cme.workspace.code }), 'lead');
  await new Promise((r) => setTimeout(r, 400));
  assert(WA_SENT.slice(before2).some((m) => JSON.stringify(m).includes('919876543210') && JSON.stringify(m).includes('Lead Z')), 'consultant lead alert');
  const co = ok(await call('c', 'POST', '/api/billing/order', { product: 'plan_growth' }), 'plan order');
  ok(await call('c', 'POST', '/api/billing/verify', { order_id: co.order_id, payment_id: 'pay_3', signature: sign('secret_x', `${co.order_id}|pay_3`) }), 'plan verify');
  const cst = ok(await call('c', 'GET', '/api/billing/status'), 'c status'); assert.strictEqual(cst.workspace.plan, 'growth'); assert(cst.workspace.plan_until);

  // --- admin: expert review queue + payments ---
  ok(await call('a', 'POST', '/api/auth/register', { name: 'Admin', phone: '9000000001', password: 'secret12' }), 'admin');
  const rq = ok(await call('a', 'GET', '/api/admin/review'), 'review q'); assert(rq.some((x) => x.id === sop.id));
  ok(await call('a', 'PUT', '/api/admin/sops/' + sop.id, { status: 'approved' }), 'approve');
  const pays = ok(await call('a', 'GET', '/api/admin/payments'), 'payments'); assert.strictEqual(pays.filter((p) => p.status === 'paid').length, 3);

  console.log('ALL MODULE CHECKS PASSED');
  srv.close(); await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
