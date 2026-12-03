// End-to-end smoke test: node test/e2e.js  (needs a running Postgres at DATABASE_URL)
process.env.ADMIN_PHONES = '9000000001';
const assert = require('assert');
const { app, migrate } = require('../src/server');
const { pool } = require('../src/db');

let base; const jars = {};
async function call(who, method, path, body, isForm) {
  const headers = {}; if (jars[who]) headers.cookie = jars[who];
  let b = body;
  if (body && !isForm) { headers['content-type'] = 'application/json'; b = JSON.stringify(body); }
  const r = await fetch(base + path, { method, headers, body: b });
  const sc = r.headers.get('set-cookie'); if (sc) jars[who] = sc.split(';')[0];
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
const ok = (r, msg) => { if (r.status >= 400) { console.error(msg, r.status, r.body); process.exit(1); } return r.body; };

(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  const srv = app.listen(0); base = 'http://127.0.0.1:' + srv.address().port;

  // pages
  for (const p of ['/', '/login', '/app', '/consultant', '/admin', '/health']) assert.strictEqual((await fetch(base + p)).status, 200, p);

  // public tools
  const qm = ok(await call('x', 'POST', '/api/public/quick-match', { target_level: 'PG', field: 'Computer Science & Data', score: 72, budget_inr: 4000000, countries: ['United Kingdom'] }), 'quick-match');
  assert(qm.top.length > 0);
  const fu = ok(await call('x', 'POST', '/api/public/funds', { country: 'United Kingdom', tuition_inr: 2200000, available_inr: 2500000 }), 'funds');
  assert(fu.required_inr > 2200000 && fu.short_inr > 0);
  ok(await call('x', 'POST', '/api/public/leads', { name: 'Lead One', phone: '9876500000', interest: 'Visa help' }), 'lead');

  // consultant registers
  ok(await call('c', 'POST', '/api/auth/register', { name: 'Akbar', phone: '9876543210', password: 'secret12', role: 'consultant', workspace_name: 'Raise Overseas' }), 'consultant reg');
  const cme = ok(await call('c', 'GET', '/api/auth/me'), 'cme');
  assert.strictEqual(cme.user.role, 'consultant'); const code = cme.workspace.code;

  // student joins with code
  ok(await call('s', 'POST', '/api/auth/register', { name: 'Mohammed Ayaan K', phone: '9123456789', password: 'secret12', workspace_code: code }), 'student reg');
  ok(await call('s', 'PUT', '/api/me/profile', { dob: '2002-04-10', highest_qual: 'B.Tech CSE', score: 7.8, score_type: 'cgpa10', target_level: 'PG', field: 'Computer Science & Data', countries: ['United Kingdom'], intake: '2027-09', budget_inr: 4000000, english_test: 'IELTS', english_score: 6.5, passport: 'yes', gap_years: 1 }), 'profile');
  const prof = ok(await call('s', 'GET', '/api/me/profile'), 'get profile');
  assert(prof.score.score >= 90, 'profile score'); assert(prof.flags.some((f) => /gap/i.test(f.title)), 'gap flag');

  const courses = ok(await call('s', 'GET', '/api/courses'), 'courses');
  assert(courses.length && courses[0].fit >= courses[courses.length - 1].fit);
  ok(await call('s', 'POST', '/api/me/shortlist/' + courses[0].id), 'shortlist');
  const sl = ok(await call('s', 'GET', '/api/me/shortlist'), 'sl'); assert.strictEqual(sl.length, 1);

  // documents with a name mismatch + file
  const fd = new FormData(); fd.append('doc_type', 'Passport'); fd.append('fields', JSON.stringify({ name: 'Mohammed Ayaan K', dob: '2002-04-10', expiry_date: '2028-01-01' }));
  fd.append('file', new Blob([Buffer.from('%PDF-1.4 test')], { type: 'application/pdf' }), 'passport.pdf');
  ok(await call('s', 'POST', '/api/me/docs', fd, true), 'doc passport');
  const fd2 = new FormData(); fd2.append('doc_type', 'Degree certificate'); fd2.append('fields', JSON.stringify({ name: 'Mohd Ayan K' }));
  ok(await call('s', 'POST', '/api/me/docs', fd2, true), 'doc degree');
  const fd3 = new FormData(); fd3.append('doc_type', 'Bank statement'); fd3.append('fields', JSON.stringify({ amount: 2000000, statement_date: '2026-01-01' }));
  ok(await call('s', 'POST', '/api/me/docs', fd3, true), 'doc bank');
  const docs = ok(await call('s', 'GET', '/api/me/docs'), 'docs');
  const titles = docs.flags.map((f) => f.title);
  assert(titles.some((t) => /Name differs on Degree/.test(t)), 'name mismatch flag');
  assert(titles.some((t) => /Passport expires too early/.test(t)), 'passport expiry flag');
  assert(titles.some((t) => /Bank statement is too old/.test(t)), 'old statement flag');

  // SOP
  const draft = ok(await call('s', 'POST', '/api/me/sops/draft', { answers: { moment: 'In my final year I built a crop price predictor for farmers in my district and saw it change decisions.', why_course: 'I want deeper machine learning and statistics.', career: 'I will work as a data scientist in agritech.' }, target: 'Sample University A' }), 'draft');
  assert(draft.body.length > 100);
  const chk = ok(await call('s', 'POST', '/api/me/sops/check', { body: 'Since my childhood I dreamt of an esteemed university. ' + draft.body, target: 'Sample University A' }), 'check');
  assert(chk.generic.length >= 2 && chk.issues.length > 0);
  const sop = ok(await call('s', 'POST', '/api/me/sops', { kind: 'SOP', target: 'Sample University A', body: draft.body, status: 'review' }), 'save sop');

  // applications + visa
  ok(await call('s', 'POST', '/api/me/apps', { course_id: courses[0].id, deadline: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) }), 'app');
  const visa = ok(await call('s', 'GET', '/api/me/visa?country=United%20Kingdom'), 'visa');
  assert(visa.checklist.length > 5 && visa.funds.required_inr > 0);
  assert(visa.flags.some((f) => /Funds proof short/.test(f.title)), 'funds short flag');
  ok(await call('s', 'POST', '/api/me/visa/item', { country: 'United Kingdom', item: visa.checklist[0].item, done: true }), 'visa item');
  const dash = ok(await call('s', 'GET', '/api/me/dashboard'), 'dash');
  assert(dash.flags.some((f) => /closes in/.test(f.title)), 'deadline flag');
  const ask = ok(await call('s', 'POST', '/api/me/assistant', { question: 'How much funds do I need?' }), 'ask'); assert(ask.answer);
  ok(await call('s', 'POST', '/api/me/help', { message: 'Need help with visa' }), 'help');

  // consultant views
  const ov = ok(await call('c', 'GET', '/api/c/overview'), 'overview'); assert.strictEqual(ov.students, 1); assert.strictEqual(ov.flagged, 1);
  const st = ok(await call('c', 'GET', '/api/c/students'), 'students');
  const s360 = ok(await call('c', 'GET', '/api/c/students/' + st[0].id), '360'); assert(s360.docs.length === 3);
  const fileRes = await fetch(base + '/api/docs/' + s360.docs[0].id + '/file', { headers: { cookie: jars.c } }); assert.strictEqual(fileRes.status, 200, 'consultant can view file');
  ok(await call('c', 'PUT', '/api/c/docs/' + s360.docs[1].id, { status: 'rejected', note: 'Name mismatch, upload affidavit' }), 'review doc');
  ok(await call('c', 'PUT', '/api/c/sops/' + sop.id, { status: 'approved' }), 'approve sop');
  ok(await call('c', 'POST', '/api/c/students/' + st[0].id + '/notes', { body: 'Called parent' }), 'note');
  ok(await call('c', 'PUT', '/api/c/students/' + st[0].id + '/stage', { stage: 5 }), 'stage');
  const leads = ok(await call('c', 'GET', '/api/c/leads'), 'leads'); assert(leads.some((l) => l.source === 'app-help'));
  const team = ok(await call('c', 'POST', '/api/c/team', { name: 'Counsellor One', phone: '9000000099' }), 'team'); assert(team.temp_password);

  // isolation: another consultant cannot see this student or file
  ok(await call('c2', 'POST', '/api/auth/register', { name: 'Other', phone: '9555555555', password: 'secret12', role: 'consultant' }), 'c2');
  assert.strictEqual((await call('c2', 'GET', '/api/c/students/' + st[0].id)).status, 404, 'isolation 360');
  assert.strictEqual((await fetch(base + '/api/docs/' + s360.docs[0].id + '/file', { headers: { cookie: jars.c2 } })).status, 403, 'isolation file');
  assert.strictEqual((await call('s', 'GET', '/api/c/overview')).status, 403, 'student blocked from consultant api');
  assert.strictEqual((await call('s', 'GET', '/api/admin/stats')).status, 403, 'student blocked from admin');

  // admin
  ok(await call('a', 'POST', '/api/auth/register', { name: 'Admin', phone: '9000000001', password: 'secret12' }), 'admin reg');
  const stats = ok(await call('a', 'GET', '/api/admin/stats'), 'stats'); assert(stats.workspaces.length === 2);
  const imp = ok(await call('a', 'POST', '/api/admin/courses/import', { csv: 'university,course,country,level,field,tuition_inr,living_inr,ielts\n"Real Uni, London",MSc AI,United Kingdom,PG,Computer Science & Data,2500000,1300000,6.5\nbad,row' }), 'import');
  assert.strictEqual(imp.imported, 1); assert.strictEqual(imp.errors.length, 1);
  ok(await call('a', 'DELETE', '/api/admin/sample-courses'), 'del samples');
  const allc = ok(await call('a', 'GET', '/api/admin/courses'), 'courses'); assert(allc.length >= 20 && allc.every((c) => !c.is_sample), 'starter courses loaded');
  const rules = ok(await call('a', 'GET', '/api/admin/rules'), 'rules');
  const uk = rules.find((r) => r.country === 'United Kingdom');
  ok(await call('a', 'PUT', '/api/admin/rules/United%20Kingdom', { ...uk, checklist: uk.checklist.join('\n'), verified: true }), 'save rule');
  assert((await call('a', 'GET', '/api/admin/rules')).body.find((r) => r.country === 'United Kingdom').verified_at);

  // bad login
  assert.strictEqual((await call('z', 'POST', '/api/auth/login', { phone: '9123456789', password: 'wrong' })).status, 401);
  assert.strictEqual((await call('z', 'POST', '/api/auth/login', { phone: '9123456789', password: 'secret12' })).status, 200);

  console.log('ALL E2E CHECKS PASSED');
  srv.close(); await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
