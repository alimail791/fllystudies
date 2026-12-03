// Tests: course list size, white-label (code + own domain), auto-fill, partners, departure checklists.
process.env.ADMIN_PHONES = '9000000001';
const assert = require('assert');
const http = require('http');
const { app, migrate } = require('../src/server');
const { pool, q } = require('../src/db');
let base, port; const jars = {};
// Raw HTTP so we can set the Host header (custom-domain tests).
function req(who, method, path, body, host) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = { host: host || '127.0.0.1' };
    if (jars[who]) headers.cookie = jars[who];
    if (data) { headers['content-type'] = 'application/json'; headers['content-length'] = Buffer.byteLength(data); }
    const r = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => {
        const sc = res.headers['set-cookie']; if (sc) jars[who] = sc[0].split(';')[0];
        let j; try { j = JSON.parse(t); } catch { j = t; } resolve({ status: res.statusCode, body: j, headers: res.headers });
      });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const ok = (r, m) => { if (r.status >= 400) { console.error(m, r.status, r.body); process.exit(1); } return r.body; };

(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(); await migrate(); // second run must not duplicate courses
  const srv = app.listen(0); port = srv.address().port; base = 'http://127.0.0.1:' + port;

  const n = (await pool.query('SELECT count(*)::int AS n, count(DISTINCT (university, course))::int AS d FROM courses')).rows[0];
  assert(n.n >= 100, 'at least 100 courses, got ' + n.n); assert.strictEqual(n.n, n.d, 'no duplicate courses');

  // consultant + brand
  ok(await req('c', 'POST', '/api/auth/register', { name: 'Akbar', phone: '9876543210', password: 'secret12', role: 'consultant', workspace_name: 'Raise Overseas' }), 'c reg');
  const code = ok(await req('c', 'GET', '/api/auth/me'), 'me').workspace.code;
  ok(await req('c', 'PUT', '/api/c/brand', { tagline: 'Trusted guidance', contact_phone: '9876543210', requested_domain: 'study.raiseoverseas.com' }), 'brand save');
  assert.strictEqual((await req('c', 'PUT', '/api/c/brand', { requested_domain: 'evil.flystudies.com' })).status, 400, 'cannot claim flystudies domain');
  const b1 = ok(await req('x', 'GET', '/api/public/brand?c=' + code), 'brand by code'); assert.strictEqual(b1.brand.name, 'Raise Overseas'); assert.strictEqual(b1.brand.tagline, 'Trusted guidance');
  const b0 = ok(await req('x', 'GET', '/api/public/brand'), 'no brand'); assert.strictEqual(b0.brand, null);

  // admin connects domain (no Railway token -> manual)
  ok(await req('a', 'POST', '/api/auth/register', { name: 'Admin', phone: '9000000001', password: 'secret12' }), 'admin');
  const ws = ok(await req('a', 'GET', '/api/admin/stats'), 'stats').workspaces[0]; assert.strictEqual(ws.requested_domain, 'study.raiseoverseas.com');
  const dom = ok(await req('a', 'POST', `/api/admin/workspaces/${ws.id}/domain`, { domain: 'study.raiseoverseas.com' }), 'connect'); assert(dom.manual);

  // visiting the consultant's own domain shows their brand; sign-ups and leads go to them
  const b2 = ok(await req('y', 'GET', '/api/public/brand', null, 'study.raiseoverseas.com'), 'brand by host'); assert(b2.brand && b2.brand.own_domain);
  ok(await req('s', 'POST', '/api/auth/register', { name: 'Ayaan K', phone: '9123456789', password: 'secret12' }, 'study.raiseoverseas.com'), 'student on domain');
  assert.strictEqual(ok(await req('s', 'GET', '/api/auth/me', null, 'study.raiseoverseas.com'), 'sme').workspace.code, code, 'joined via domain');
  ok(await req('y', 'POST', '/api/public/leads', { name: 'Lead D', phone: '9700000001' }, 'study.raiseoverseas.com'), 'lead on domain');
  assert((ok(await req('c', 'GET', '/api/c/leads'), 'leads')).some((l) => l.name === 'Lead D'), 'domain lead goes to consultant');
  const page = await req('y', 'GET', '/', null, 'study.raiseoverseas.com'); assert.strictEqual(page.status, 200);

  // auto-fill
  ok(await req('s', 'PUT', '/api/me/profile', { dob: '2002-04-10', highest_qual: 'B.Tech CSE', score: 7.8, score_type: 'cgpa10', english_test: 'IELTS', english_score: 7, countries: ['United Kingdom'], city: 'Chennai' }), 'profile');
  ok(await req('s', 'POST', '/api/me/sops', { kind: 'SOP', target: 'Leeds MSc', body: 'My statement for Leeds.' }), 'sop');
  ok(await req('s', 'POST', '/api/me/apps', { title: 'University of Leeds · MSc', portal_url: 'https://apply.leeds.ac.uk' }), 'app');
  const appId = ok(await req('s', 'GET', '/api/me/apps'), 'apps')[0].id;
  const af = ok(await req('s', 'GET', `/api/me/apps/${appId}/autofill`), 'autofill');
  const fv = (label) => af.sections.flatMap((x) => x.fields).find((f) => f.label === label).value;
  assert.strictEqual(fv('Last name / surname'), 'K'); assert.strictEqual(fv('First / given name(s)'), 'Ayaan');
  assert.strictEqual(fv('Approx. percentage'), '74%'); assert.strictEqual(fv('Personal statement / SOP'), 'My statement for Leeds.');
  assert(af.missing.includes('Passport number'));
  assert.strictEqual((await req('c', 'GET', `/api/me/apps/${appId}/autofill`)).status, 404, 'cannot read another user application');

  // partners
  ok(await req('a', 'POST', '/api/admin/partners', { type: 'accommodation', name: 'RoomCo', url: 'https://roomco.example/?ref=fs', countries: 'United Kingdom', description: 'Rooms near campus' }), 'partner uk');
  ok(await req('a', 'POST', '/api/admin/partners', { type: 'loan', name: 'LoanCo', url: 'https://loanco.example/?ref=fs' }), 'partner all');
  ok(await req('a', 'POST', '/api/admin/partners', { type: 'forex', name: 'CA only', url: 'https://ca.example', countries: 'Canada' }), 'partner ca');
  assert.strictEqual((await req('a', 'POST', '/api/admin/partners', { type: 'loan', name: 'Bad', url: 'javascript:alert(1)' })).status, 400, 'reject non-https');
  const pl = ok(await req('s', 'GET', '/api/me/partners'), 'partners'); assert.deepStrictEqual(pl.partners.map((x) => x.name).sort(), ['LoanCo', 'RoomCo']);
  const go = await req('s', 'GET', '/go/' + pl.partners.find((x) => x.name === 'RoomCo').id); assert.strictEqual(go.status, 302); assert(go.headers.location.startsWith('https://roomco.example'));
  assert.strictEqual(ok(await req('a', 'GET', '/api/admin/partners'), 'ap').find((x) => x.name === 'RoomCo').clicks, 1);

  // departure checklists
  const d = ok(await req('s', 'GET', '/api/me/depart'), 'depart'); assert(d.before.length > 5 && d.arrival.length > 3);
  ok(await req('s', 'POST', '/api/me/depart/item', { country: d.country, item: d.before[0].item, done: true }), 'tick');
  assert(ok(await req('s', 'GET', '/api/me/depart'), 'depart2').before[0].done);

  console.log('ALL V3 CHECKS PASSED');
  srv.close(); await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
