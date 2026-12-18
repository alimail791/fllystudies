const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { q, one, all, migrate: migrateDb } = require('./db');
const migrate = async () => { await migrateDb(); await require('./blog').migrate(); };
const C = require('./checks');
const AI = require('./ai');
const MAIL = require('./mail');

const app = express();
const SECRET = process.env.JWT_SECRET || 'dev-only-change-me';
const ADMIN_PHONES = (process.env.ADMIN_PHONES || '').split(',').map((s) => s.trim()).filter(Boolean);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(compression());
app.post('/api/billing/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res, next) => Promise.resolve((async () => {
  const BILLW = require('./billing');
  if (!BILLW.verifyWebhook(req.body, req.get('x-razorpay-signature') || '')) return res.status(400).json({ error: 'bad signature' });
  const ev = JSON.parse(req.body.toString('utf8'));
  const pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;
  if (['payment.captured', 'order.paid'].includes(ev.event) && pay) await grantFromWebhook(pay.order_id, pay.id);
  res.json({ ok: true });
})()).catch(next));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// ---------- helpers ----------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const cleanPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const hits = new Map();
function limit(key, max, windowMs) {
  const now = Date.now(); const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now); hits.set(key, arr); return arr.length > max;
}
function setSession(res, user) {
  const token = jwt.sign({ id: user.id }, SECRET, { expiresIn: '30d' });
  res.cookie('fs_session', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 86400000 });
}
const auth = (...roles) => wrap(async (req, res, next) => {
  try {
    const { id } = jwt.verify(req.cookies.fs_session || '', SECRET);
    const u = await one('SELECT id, name, phone, email, role, workspace_id FROM users WHERE id=$1', [id]);
    if (!u) return bad(res, 'Please sign in', 401);
    if (roles.length && !roles.includes(u.role)) return bad(res, 'Not allowed', 403);
    req.user = u; next();
  } catch { return bad(res, 'Please sign in', 401); }
});
const staff = auth('consultant', 'counsellor', 'admin');

async function studentContext(uid) {
  const prof = await one('SELECT data, stage FROM profiles WHERE user_id=$1', [uid]);
  const profile = (prof && prof.data) || {};
  const docs = await all('SELECT id, doc_type, fields, file_name, status, review_note, created_at FROM documents WHERE user_id=$1 ORDER BY created_at', [uid]);
  const sops = await all('SELECT * FROM sops WHERE user_id=$1 ORDER BY updated_at DESC', [uid]);
  const apps = await all('SELECT a.*, c.university, c.country FROM applications a LEFT JOIN courses c ON c.id=a.course_id WHERE a.user_id=$1 ORDER BY deadline NULLS LAST', [uid]);
  const shortlist = await all('SELECT c.* FROM shortlist s JOIN courses c ON c.id=s.course_id WHERE s.user_id=$1', [uid]);
  const country = (profile.countries && profile.countries[0]) || (shortlist[0] && shortlist[0].country);
  const rule = country ? await one('SELECT * FROM country_rules WHERE country=$1', [country]) : null;
  const computed = C.computeStage({ profile, shortlistCount: shortlist.length, docs, sops, apps });
  const stage = prof && prof.stage > 0 ? prof.stage : computed;
  const flags = [...C.profileFlags(profile), ...C.documentChecks(docs, profile, rule)];
  if (profile.parent_phone && String(profile.parent_phone).replace(/\D/g, '').length < 10) flags.push({ level: 'low', area: 'Profile', title: 'Parent mobile looks incomplete', why: 'Parents get updates only with a valid 10-digit number.', fix: 'Fix it in your profile.' });
  const now = new Date();
  apps.forEach((a) => {
    if (a.deadline && !/submitted|offer|review|accepted|reject/i.test(a.status)) {
      const d = Math.round((new Date(a.deadline) - now) / 86400000);
      if (d <= 14) flags.push({ level: d <= 3 ? 'high' : 'medium', area: 'Applications', title: d < 0 ? `${a.title}: deadline passed` : `${a.title}: closes in ${d} day${d === 1 ? '' : 's'}`, why: 'Late applications are usually not accepted.', fix: 'Finish and submit it now.' });
    }
  });
  const order = { high: 0, medium: 1, low: 2 }; flags.sort((a, b) => order[a.level] - order[b.level]);
  return { profile, docs, sops, apps, shortlist, rule, stage, flags, score: C.profileScore(profile) };
}

function nextAction(ctx) {
  const high = ctx.flags.find((f) => f.level === 'high');
  if (high) return { title: high.title, fix: high.fix, go: high.area === 'Documents' ? 'docs' : high.area === 'Applications' ? 'apps' : high.area === 'Funds' ? 'visa' : 'profile' };
  const map = { 1: ['Complete your profile', 'profile'], 2: ['Shortlist 5–8 courses', 'courses'], 3: ['Add your English test score', 'profile'], 4: ['Upload your documents', 'docs'], 5: ['Write your SOP', 'sop'], 6: ['Start your applications', 'apps'], 7: ['Track offers in Applications', 'apps'], 8: ['Plan payments & funds proof', 'visa'], 9: ['Prepare your visa file', 'visa'], 10: ['Pre-departure checklist', 'visa'] };
  const [title, go] = map[ctx.stage] || map[1];
  return { title, fix: '', go };
}

// ---------- auth ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  if (limit('reg:' + req.ip, 10, 3600e3)) return bad(res, 'Too many attempts, try later', 429);
  const { name, password, role = 'student', workspace_code, workspace_name, email } = req.body || {};
  const phone = cleanPhone(req.body.phone);
  if (!name || phone.length !== 10 || !password || password.length < 6) return bad(res, 'Enter name, 10-digit mobile and a password of 6+ characters');
  if (await one('SELECT 1 FROM users WHERE phone=$1', [phone])) return bad(res, 'This mobile is already registered. Please sign in.');
  let wsId = null; let finalRole = role === 'consultant' ? 'consultant' : role === 'parent' ? 'parent' : 'student';
  if (finalRole === 'consultant') {
    const code = (String(workspace_name || name).replace(/[^A-Za-z]/g, '').slice(0, 6).toUpperCase() || 'FLY') + '-' + crypto.randomInt(1000, 9999);
    const ws = await one('INSERT INTO workspaces (name, code) VALUES ($1,$2) RETURNING id', [workspace_name || `${name}'s consultancy`, code]);
    wsId = ws.id;
  } else if (!workspace_code && finalRole === 'student' && (await brandFor(req))) {
    wsId = (await brandFor(req)).id;
  } else if (workspace_code && finalRole === 'student') {
    const ws = await one('SELECT id FROM workspaces WHERE upper(code)=upper($1)', [workspace_code.trim()]);
    if (!ws) return bad(res, 'Consultant code not found. Check it or leave it empty.');
    wsId = ws.id;
  }
  if (ADMIN_PHONES.includes(phone)) finalRole = 'admin';
  const hash = await bcrypt.hash(password, 10);
  const u = await one('INSERT INTO users (name, phone, email, password_hash, role, workspace_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, role', [name.trim(), phone, email || null, hash, finalRole, wsId]);
  await q('INSERT INTO profiles (user_id, data, stage) VALUES ($1,$2,0)', [u.id, JSON.stringify({ name: name.trim() })]);
  if (wsId && u.role === 'student') alertStaff(wsId, `New student joined with your code: ${u.name} (${phone}).`).catch(() => {});
  MAIL.signupAlert({ ...u, phone, email }, { method: 'Mobile + password', workspace: workspace_code || workspace_name || null }).catch(() => {});
  setSession(res, u); res.json({ ok: true, role: u.role });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (limit('login:' + phone, 8, 15 * 60e3)) return bad(res, 'Too many attempts, wait 15 minutes', 429);
  const u = await one('SELECT * FROM users WHERE phone=$1', [phone]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) return bad(res, 'Wrong mobile or password', 401);
  if (ADMIN_PHONES.includes(phone) && u.role !== 'admin') { await q("UPDATE users SET role='admin' WHERE id=$1", [u.id]); u.role = 'admin'; }
  setSession(res, u); res.json({ ok: true, role: u.role });
}));
// ---------- Google sign-in (Google Identity Services ID token, checked with Google's tokeninfo) ----------
async function verifyGoogle(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw Object.assign(new Error('Google sign-in is not set up yet'), { status: 400 });
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(String(credential || ''))}`, { signal: AbortSignal.timeout(8000) });
  const info = r.ok ? await r.json().catch(() => null) : null;
  const ok = info && clientId.split(',').map((s) => s.trim()).includes(info.aud) && ['accounts.google.com', 'https://accounts.google.com'].includes(info.iss)
    && Number(info.exp) * 1000 > Date.now() && (info.email_verified === true || info.email_verified === 'true') && info.email && info.sub;
  if (!ok) throw Object.assign(new Error('Google sign-in failed. Please try again.'), { status: 401 });
  return { sub: info.sub, email: String(info.email).toLowerCase(), name: info.name || String(info.email).split('@')[0] };
}
app.post('/api/auth/google', wrap(async (req, res) => {
  if (limit('g:' + req.ip, 30, 3600e3)) return bad(res, 'Too many attempts, try later', 429);
  let g; try { g = await verifyGoogle(req.body.credential); } catch (e) { return bad(res, e.message, e.status || 400); }
  let u = await one('SELECT * FROM users WHERE google_sub=$1', [g.sub]) || await one('SELECT * FROM users WHERE lower(email)=$1 ORDER BY id LIMIT 1', [g.email]);
  if (u) {
    if (!u.google_sub) await q('UPDATE users SET google_sub=$1 WHERE id=$2', [g.sub, u.id]);
    if (ADMIN_PHONES.includes(u.phone) && u.role !== 'admin') { await q("UPDATE users SET role='admin' WHERE id=$1", [u.id]); u.role = 'admin'; }
    setSession(res, u); return res.json({ ok: true, role: u.role });
  }
  // New account: ask for the WhatsApp mobile once (alerts, OTP and counsellor calls use it).
  const gtoken = jwt.sign({ g }, SECRET, { expiresIn: '20m' });
  res.json({ ok: false, need_phone: true, gtoken, name: g.name, email: g.email });
}));
app.post('/api/auth/google/complete', wrap(async (req, res) => {
  if (limit('gc:' + req.ip, 15, 3600e3)) return bad(res, 'Too many attempts, try later', 429);
  let g; try { ({ g } = jwt.verify(String(req.body.gtoken || ''), SECRET)); } catch { return bad(res, 'Google sign-in expired. Tap "Continue with Google" again.', 401); }
  const phone = cleanPhone(req.body.phone);
  if (phone.length !== 10) return bad(res, 'Enter your 10-digit WhatsApp mobile');
  if (await one('SELECT 1 FROM users WHERE phone=$1', [phone])) return bad(res, 'This mobile already has an account. Sign in with your password or WhatsApp code.');
  if (await one('SELECT 1 FROM users WHERE google_sub=$1', [g.sub])) return bad(res, 'This Google account is already registered. Tap "Continue with Google" to sign in.');
  const role = req.body.role === 'consultant' ? 'consultant' : req.body.role === 'parent' ? 'parent' : 'student';
  const name = String(req.body.name || g.name).trim().slice(0, 120) || g.name;
  let wsId = null; let wsLabel = null;
  if (role === 'consultant') {
    const wname = String(req.body.workspace_name || '').trim() || `${name}'s consultancy`;
    const code = (wname.replace(/[^A-Za-z]/g, '').slice(0, 6).toUpperCase() || 'FLY') + '-' + crypto.randomInt(1000, 9999);
    wsId = (await one('INSERT INTO workspaces (name, code) VALUES ($1,$2) RETURNING id', [wname, code])).id; wsLabel = wname;
  } else if (role === 'student') {
    const codeIn = String(req.body.workspace_code || '').trim();
    const ws = codeIn ? await one('SELECT id, name FROM workspaces WHERE upper(code)=upper($1)', [codeIn]) : await brandFor(req);
    if (codeIn && !ws) return bad(res, 'Consultant code not found. Check it or leave it empty.');
    if (ws) { wsId = ws.id; wsLabel = ws.name; }
  }
  const finalRole = ADMIN_PHONES.includes(phone) ? 'admin' : role;
  const u = await one('INSERT INTO users (name, phone, email, password_hash, role, workspace_id, google_sub) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [name, phone, g.email, await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10), finalRole, wsId, g.sub]);
  await q('INSERT INTO profiles (user_id, data, stage) VALUES ($1,$2,0)', [u.id, JSON.stringify({ name })]);
  if (wsId && u.role === 'student') alertStaff(wsId, `New student joined: ${u.name} (${phone}).`).catch(() => {});
  MAIL.signupAlert(u, { method: 'Google', workspace: wsLabel }).catch(() => {});
  setSession(res, u); res.json({ ok: true, role: u.role });
}));

// ---------- forgot password ----------
// 1) WhatsApp code: /api/auth/otp/send (existing) → /api/auth/reset-password {phone, code, password}
// 2) Email link (needs RESEND_API_KEY): /api/auth/forgot-email {email} → link valid 30 min, once
//    (the token carries a fingerprint of the current password hash) → /api/auth/reset-password-link {t, password}
const pwPrint = (hash) => crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
const SITE_URL = () => (process.env.PUBLIC_URL || 'https://www.flystudies.com').replace(/\/$/, '');
app.post('/api/auth/reset-password', wrap(async (req, res) => {
  const phone = cleanPhone(req.body.phone); const code = String(req.body.code || '').trim(); const pw = String(req.body.password || '');
  if (pw.length < 6) return bad(res, 'New password must be 6+ characters');
  const o = await one('SELECT * FROM otps WHERE phone=$1', [phone]);
  if (!o || new Date(o.expires_at) < new Date()) return bad(res, 'Code expired. Ask for a new one.');
  if (o.attempts >= 5) return bad(res, 'Too many wrong tries. Ask for a new code.', 429);
  if (!(await bcrypt.compare(code, o.code_hash))) { await q('UPDATE otps SET attempts=attempts+1 WHERE phone=$1', [phone]); return bad(res, 'Wrong code', 401); }
  const u = await one('SELECT * FROM users WHERE phone=$1', [phone]);
  if (!u) return bad(res, 'No account with this mobile. Create one instead.', 404);
  await q('DELETE FROM otps WHERE phone=$1', [phone]);
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(pw, 10), u.id]);
  setSession(res, u); res.json({ ok: true, role: u.role });
}));
app.post('/api/auth/forgot-email', wrap(async (req, res) => {
  if (limit('fe:' + req.ip, 5, 3600e3)) return bad(res, 'Too many requests. Try again later.', 429);
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(res, 'Enter the email on your account');
  if (!MAIL.enabled()) return bad(res, 'Email reset is not available yet. Please use the WhatsApp code.');
  const u = await one('SELECT id, name, password_hash FROM users WHERE lower(email)=$1 ORDER BY id LIMIT 1', [email]);
  if (u && !limit('fe:' + email, 3, 3600e3)) {
    const t = jwt.sign({ rid: u.id, fp: pwPrint(u.password_hash) }, SECRET, { expiresIn: '30m' });
    const link = `${SITE_URL()}/reset-password?t=${encodeURIComponent(t)}`;
    MAIL.send({ to: email, subject: 'Reset your FlyStudies password', html: `<div style="font-family:Arial,sans-serif;max-width:520px"><p>Hi ${MAIL.esc(String(u.name).split(' ')[0])},</p><p>Tap below to set a new FlyStudies password. The link works once, for 30 minutes.</p><p><a href="${link}" style="display:inline-block;background:#1D4ED8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">Set a new password</a></p><p style="font-size:13px;color:#666">Didn't ask for this? Ignore this email; your password stays the same.</p></div>` }).catch(() => {});
  }
  res.json({ ok: true }); // same answer whether or not the email exists
}));
app.post('/api/auth/reset-password-link', wrap(async (req, res) => {
  const pw = String(req.body.password || '');
  if (pw.length < 6) return bad(res, 'New password must be 6+ characters');
  let p; try { p = jwt.verify(String(req.body.t || ''), SECRET); } catch { return bad(res, 'This link has expired. Ask for a new one.', 401); }
  const u = await one('SELECT * FROM users WHERE id=$1', [p.rid]);
  if (!u || pwPrint(u.password_hash) !== p.fp) return bad(res, 'This link was already used. Ask for a new one.', 401);
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(pw, 10), u.id]);
  setSession(res, u); res.json({ ok: true, role: u.role });
}));

// ---------- admin password sign-in (/admin-login) ----------
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
app.post('/api/auth/admin-login', wrap(async (req, res) => {
  if (limit('adm:' + req.ip, 5, 15 * 60e3)) return bad(res, 'Too many attempts. Wait 15 minutes.', 429);
  const pw = process.env.ADMIN_PASSWORD || '';
  if (pw.length < 10) return bad(res, 'Admin password is not set up on the server (ADMIN_PASSWORD).', 503);
  if (!crypto.timingSafeEqual(sha(req.body.password || ''), sha(pw))) { await new Promise((r) => setTimeout(r, 600)); return bad(res, 'Wrong password', 401); }
  let u = await one("SELECT * FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  if (!u) {
    const phone = ADMIN_PHONES[0] || '0000000000';
    u = await one('SELECT * FROM users WHERE phone=$1', [phone]);
    if (u) { await q("UPDATE users SET role='admin' WHERE id=$1", [u.id]); u.role = 'admin'; }
    else u = await one("INSERT INTO users (name, phone, email, password_hash, role) VALUES ('Admin',$1,$2,$3,'admin') RETURNING *", [phone, (process.env.SIGNUP_ALERT_EMAIL || 'alimail791@gmail.com').split(',')[0], await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10)]);
  }
  setSession(res, u); res.json({ ok: true, role: 'admin' });
}));
app.post('/api/auth/logout', (req, res) => { res.clearCookie('fs_session'); res.json({ ok: true }); });
app.get('/api/auth/me', auth(), wrap(async (req, res) => {
  const ws = req.user.workspace_id ? await one('SELECT name, code, brand_color FROM workspaces WHERE id=$1', [req.user.workspace_id]) : null;
  res.json({ user: req.user, workspace: ws });
}));

// ---------- public ----------
app.get('/api/public/config', (req, res) => res.json({ whatsapp: process.env.WHATSAPP_NUMBER || '', ai: !!process.env.ANTHROPIC_API_KEY, otp: !!(process.env.WA_PHONE_NUMBER_ID && process.env.WA_ACCESS_TOKEN), payments: !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET), google: process.env.GOOGLE_CLIENT_ID || '' }));
app.get('/api/public/countries', wrap(async (req, res) => res.json(await all('SELECT country, visa_name, currency FROM country_rules ORDER BY country'))));
app.post('/api/public/leads', wrap(async (req, res) => {
  if (limit('lead:' + req.ip, 5, 3600e3)) return bad(res, 'Too many requests', 429);
  const { name, interest, email, workspace_code, source } = req.body || {};
  const phone = cleanPhone(req.body.phone);
  if (!name || phone.length !== 10) return bad(res, 'Enter your name and 10-digit mobile');
  let wsId = null;
  if (workspace_code) { const ws = await one('SELECT id FROM workspaces WHERE upper(code)=upper($1)', [workspace_code]); wsId = ws && ws.id; }
  if (!wsId) { const b = await brandFor(req); wsId = b && b.id; }
  const score = /this month|urgent|next intake|ready/i.test(interest || '') ? 'hot' : 'warm';
  await q('INSERT INTO leads (workspace_id, name, phone, email, interest, source, score) VALUES ($1,$2,$3,$4,$5,$6,$7)', [wsId, name, phone, email || null, interest || null, source || 'website', score]);
  alertStaff(wsId, `New FlyStudies lead: ${name} (${phone}) — ${interest || 'enquiry'}`).catch(() => {});
  MAIL.leadAlert({ name, phone, email, interest, source, score }).catch(() => {});
  res.json({ ok: true });
}));
app.post('/api/public/quick-match', wrap(async (req, res) => {
  const p = req.body || {};
  const courses = await all('SELECT * FROM courses' + (p.countries && p.countries.length ? ' WHERE country = ANY($1)' : ''), p.countries && p.countries.length ? [p.countries] : []);
  const m = C.matchCourses(p, courses);
  res.json({ count: m.filter((c) => c.fit >= 60).length, top: m.slice(0, 3).map((c) => ({ course: c.course, country: c.country, fit: c.fit, chance: c.chance, total_inr: c.total_inr, is_sample: c.is_sample })) });
}));
app.post('/api/public/funds', wrap(async (req, res) => {
  const rule = await one('SELECT * FROM country_rules WHERE country=$1', [req.body.country]);
  if (!rule) return bad(res, 'Pick a country');
  res.json(C.fundsCheck(rule, req.body));
}));

// ---------- student ----------
app.get('/api/me/dashboard', auth(), wrap(async (req, res) => {
  const ctx = await studentContext(req.user.id);
  const notes = await all('SELECT message, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5', [req.user.id]);
  res.json({ stage: ctx.stage, stages: C.STAGES, score: ctx.score, flags: ctx.flags, next: nextAction(ctx), counts: { shortlist: ctx.shortlist.length, docs: ctx.docs.length, sops: ctx.sops.length, apps: ctx.apps.length }, notifications: notes, profile: ctx.profile });
}));
app.get('/api/me/profile', auth(), wrap(async (req, res) => {
  const p = await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]);
  const data = (p && p.data) || {};
  res.json({ data, score: C.profileScore(data), flags: C.profileFlags(data) });
}));
app.put('/api/me/profile', auth(), wrap(async (req, res) => {
  const allowed = ['name', 'dob', 'city', 'highest_qual', 'score', 'score_type', 'pass_year', 'backlogs', 'gap_years', 'gap_reason', 'work_years', 'target_level', 'field', 'countries', 'intake', 'budget_inr', 'english_test', 'english_score', 'passport', 'duration_months', 'parent_phone'];
  const data = {}; for (const k of allowed) if (req.body[k] !== undefined) data[k] = req.body[k];
  await q("INSERT INTO profiles (user_id, data) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET data = profiles.data || $2::jsonb, updated_at=now()", [req.user.id, JSON.stringify(data)]);
  const p = await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]);
  res.json({ data: p.data, score: C.profileScore(p.data), flags: C.profileFlags(p.data) });
}));

app.get('/api/courses', auth(), wrap(async (req, res) => {
  const p = (await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]) || {}).data || {};
  const f = { ...p };
  if (req.query.country) f.countries = [req.query.country];
  const where = []; const args = [];
  if (req.query.country) { args.push(req.query.country); where.push(`country=$${args.length}`); }
  else if (p.countries && p.countries.length) { args.push(p.countries); where.push(`country = ANY($${args.length})`); }
  if (req.query.level) { args.push(req.query.level); where.push(`level=$${args.length}`); }
  if (req.query.q) { args.push('%' + req.query.q + '%'); where.push(`(course ILIKE $${args.length} OR university ILIKE $${args.length})`); }
  const rows = await all(`SELECT * FROM courses ${where.length ? 'WHERE ' + where.join(' AND ') : ''} LIMIT 500`, args);
  const sl = new Set((await all('SELECT course_id FROM shortlist WHERE user_id=$1', [req.user.id])).map((r) => r.course_id));
  res.json(C.matchCourses(f, rows).slice(0, 60).map((c) => ({ ...c, shortlisted: sl.has(c.id) })));
}));
app.get('/api/me/shortlist', auth(), wrap(async (req, res) => {
  const p = (await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]) || {}).data || {};
  const rows = await all('SELECT c.* FROM shortlist s JOIN courses c ON c.id=s.course_id WHERE s.user_id=$1', [req.user.id]);
  const m = C.matchCourses(p, rows);
  const tag = (c) => (c.chance === 'High' ? 'Safe' : c.chance === 'Medium' ? 'Moderate' : 'Ambitious');
  res.json(m.map((c) => ({ ...c, bucket: tag(c) })));
}));
app.post('/api/me/shortlist/:id', auth(), wrap(async (req, res) => { await q('INSERT INTO shortlist (user_id, course_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, req.params.id]); res.json({ ok: true }); }));
app.delete('/api/me/shortlist/:id', auth(), wrap(async (req, res) => { await q('DELETE FROM shortlist WHERE user_id=$1 AND course_id=$2', [req.user.id, req.params.id]); res.json({ ok: true }); }));

// documents
const DOC_TYPES = ['Passport', '10th marksheet', '12th marksheet', 'Degree certificate', 'Transcripts', 'English test report', 'Bank statement', 'Loan sanction letter', 'Resume', 'LOR', 'Experience letter', 'Name affidavit', 'Offer letter', 'Other'];
app.get('/api/me/docs', auth(), wrap(async (req, res) => {
  const ctx = await studentContext(req.user.id);
  res.json({ types: DOC_TYPES, docs: ctx.docs, flags: ctx.flags.filter((f) => ['Documents', 'Funds'].includes(f.area)) });
}));
app.post('/api/me/docs', auth(), upload.single('file'), wrap(async (req, res) => {
  const type = req.body.doc_type; if (!DOC_TYPES.includes(type)) return bad(res, 'Choose a document type');
  let fields = {}; try { fields = JSON.parse(req.body.fields || '{}'); } catch { /* ignore */ }
  const f = req.file;
  if (f && !/^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.mimetype)) return bad(res, 'Upload a PDF or photo (JPG/PNG)');
  await q('INSERT INTO documents (user_id, doc_type, fields, file_name, mime, file) VALUES ($1,$2,$3,$4,$5,$6)', [req.user.id, type, JSON.stringify(fields), f && f.originalname, f && f.mimetype, f && f.buffer]);
  res.json({ ok: true });
}));
app.put('/api/me/docs/:id', auth(), wrap(async (req, res) => {
  await q("UPDATE documents SET fields=$1, status='uploaded' WHERE id=$2 AND user_id=$3", [JSON.stringify(req.body.fields || {}), req.params.id, req.user.id]); res.json({ ok: true });
}));
app.delete('/api/me/docs/:id', auth(), wrap(async (req, res) => { await q('DELETE FROM documents WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]); res.json({ ok: true }); }));
app.get('/api/docs/:id/file', auth(), wrap(async (req, res) => {
  const d = await one('SELECT d.file, d.mime, d.file_name, d.user_id, u.workspace_id FROM documents d JOIN users u ON u.id=d.user_id WHERE d.id=$1', [req.params.id]);
  if (!d || !d.file) return bad(res, 'Not found', 404);
  const me = req.user;
  const allowed = d.user_id === me.id || me.role === 'admin' || (['consultant', 'counsellor'].includes(me.role) && me.workspace_id && me.workspace_id === d.workspace_id);
  if (!allowed) return bad(res, 'Not allowed', 403);
  res.setHeader('Content-Type', d.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${(d.file_name || 'document').replace(/"/g, '')}"`);
  res.send(d.file);
}));

// SOP
app.get('/api/me/sops', auth(), wrap(async (req, res) => res.json(await all('SELECT * FROM sops WHERE user_id=$1 ORDER BY updated_at DESC', [req.user.id]))));
app.post('/api/me/sops', auth(), wrap(async (req, res) => {
  const { id, kind = 'SOP', target = '', answers = {}, body = '', status } = req.body || {};
  if (status === 'review' && !req.user.workspace_id && !(await hasAny(req.user.id, ['sop_expert', 'assisted']))) return res.status(402).json({ error: 'Expert review is part of the SOP + expert review pack.', upgrade: true });
  if (status && !['draft', 'review'].includes(status)) return bad(res, 'Invalid status');
  let row;
  if (id) row = await one('UPDATE sops SET kind=$1, target=$2, answers=$3, body=$4, status=COALESCE($5,status), updated_at=now() WHERE id=$6 AND user_id=$7 RETURNING *', [kind, target, JSON.stringify(answers), body, status || null, id, req.user.id]);
  else row = await one('INSERT INTO sops (user_id, kind, target, answers, body, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [req.user.id, kind, target, JSON.stringify(answers), body, status || 'draft']);
  res.json(row);
}));
app.post('/api/me/sops/draft', auth(), wrap(async (req, res) => {
  const p = (await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]) || {}).data || {};
  if (limit('draft:' + req.user.id, 20, 86400e3)) return bad(res, 'Daily draft limit reached', 429);
  const oneDoc = (await hasAny(req.user.id, ['sop_one'])) ? BILL.ONE_DOC_DRAFTS : 0; // ₹499 one-document pack
  if (!(await gate(req, res, 'ai_draft', BILL.FREE.ai_drafts + oneDoc, ['sop', 'journey'], 'AI drafts'))) return;
  const out = await AI.draftSop(req.body.answers || {}, req.body.target || '', p);
  await bump(req.user.id, 'ai_draft');
  res.json(out);
}));
app.post('/api/me/sops/check', auth(), wrap(async (req, res) => {
  const others = (await all('SELECT body FROM sops WHERE user_id<>$1 AND length(body)>300 ORDER BY updated_at DESC LIMIT 300', [req.user.id])).map((r) => r.body);
  res.json(C.sopCheck(req.body.body || '', req.body.target || '', others));
}));
app.delete('/api/me/sops/:id', auth(), wrap(async (req, res) => { await q('DELETE FROM sops WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]); res.json({ ok: true }); }));

// applications
app.get('/api/me/apps', auth(), wrap(async (req, res) => res.json((await studentContext(req.user.id)).apps)));
app.post('/api/me/apps', auth(), wrap(async (req, res) => {
  const b = req.body || {};
  let title = b.title;
  if (b.course_id && !title) { const c = await one('SELECT university, course FROM courses WHERE id=$1', [b.course_id]); title = c && `${c.university} · ${c.course}`; }
  if (!title) return bad(res, 'Add a title');
  if (b.id) await q('UPDATE applications SET title=$1, status=$2, deadline=$3, fee_paid=$4, portal_url=$5, notes=$6, updated_at=now() WHERE id=$7 AND user_id=$8', [title, b.status || 'Not started', b.deadline || null, !!b.fee_paid, b.portal_url || null, b.notes || null, b.id, req.user.id]);
  else await q('INSERT INTO applications (user_id, course_id, title, status, deadline, portal_url) VALUES ($1,$2,$3,$4,$5,$6)', [req.user.id, b.course_id || null, title, b.status || 'Not started', b.deadline || null, b.portal_url || null]);
  res.json({ ok: true });
}));
app.delete('/api/me/apps/:id', auth(), wrap(async (req, res) => { await q('DELETE FROM applications WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]); res.json({ ok: true }); }));

// visa
app.get('/api/me/visa', auth(), wrap(async (req, res) => {
  const ctx = await studentContext(req.user.id);
  const country = req.query.country || (ctx.rule && ctx.rule.country) || 'United Kingdom';
  const rule = await one('SELECT * FROM country_rules WHERE country=$1', [country]);
  if (!rule) return bad(res, 'Unknown country');
  const done = new Set((await all('SELECT item FROM visa_items WHERE user_id=$1 AND country=$2 AND done', [req.user.id, country])).map((r) => r.item));
  const checklist = rule.checklist.map((item) => ({ item, done: done.has(item) }));
  const bank = ctx.docs.filter((d) => ['Bank statement', 'Loan sanction letter'].includes(d.doc_type)).reduce((s, d) => s + (Number(d.fields.amount) || 0), 0);
  const target = ctx.shortlist.find((c) => c.country === country);
  const funds = C.fundsCheck(rule, { tuition_inr: target ? target.tuition_inr : 0, available_inr: bank });
  const flags = [...C.documentChecks(ctx.docs, ctx.profile, rule), ...C.profileFlags(ctx.profile)];
  if (funds && !funds.ok && bank > 0) flags.unshift({ level: 'high', area: 'Funds', title: `Funds proof short by about ₹${funds.short_inr.toLocaleString('en-IN')}`, why: `${country} needs about ₹${funds.required_inr.toLocaleString('en-IN')} (${funds.currency} ${funds.required_local.toLocaleString('en-IN')}) for tuition and living.`, fix: 'Add a loan top-up, a sponsor\'s statement or fixed deposits, and keep it for the required days.' });
  if (!bank) flags.unshift({ level: 'medium', area: 'Funds', title: 'No funds proof amount entered', why: 'Add the balance on your bank statement / loan letter so we can check it.', fix: 'Open Documents and enter the amount on each bank statement or loan letter.' });
  const countries = (await all('SELECT country FROM country_rules ORDER BY country')).map((r) => r.country);
  res.json({ country, countries, rule: { visa_name: rule.visa_name, currency: rule.currency, source_url: rule.source_url, notes: rule.notes, verified_at: rule.verified_at, hold_days: rule.funds_hold_days }, checklist, funds, flags, ready: checklist.filter((c) => c.done).length });
}));
app.post('/api/me/visa/item', auth(), wrap(async (req, res) => {
  const { country, item, done } = req.body;
  await q('INSERT INTO visa_items (user_id, country, item, done) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, country, item) DO UPDATE SET done=$4', [req.user.id, country, item, !!done]);
  res.json({ ok: true });
}));
app.post('/api/me/funds', auth(), wrap(async (req, res) => {
  const rule = await one('SELECT * FROM country_rules WHERE country=$1', [req.body.country]);
  res.json(C.fundsCheck(rule, req.body));
}));

// assistant + help
app.post('/api/me/assistant', auth(), wrap(async (req, res) => {
  if (limit('ask:' + req.user.id, 40, 86400e3)) return bad(res, 'Daily question limit reached. Talk to a counsellor for more help.', 429);
  const ctx = await studentContext(req.user.id);
  const small = { stage: C.STAGES[ctx.stage - 1], profile: ctx.profile, flags: ctx.flags.slice(0, 6).map((f) => f.title), shortlist: ctx.shortlist.map((c) => `${c.course}, ${c.country}`) };
  res.json(await AI.assistant(String(req.body.question || '').slice(0, 600), small));
}));
app.post('/api/me/help', auth(), wrap(async (req, res) => {
  await q('INSERT INTO leads (workspace_id, name, phone, interest, source, score) VALUES ($1,$2,$3,$4,$5,$6)', [req.user.workspace_id, req.user.name, req.user.phone, String(req.body.message || 'Wants to talk to a counsellor').slice(0, 500), 'app-help', 'hot']);
  alertStaff(req.user.workspace_id, `${req.user.name} (${req.user.phone}) asked for help: ${String(req.body.message || '').slice(0, 200)}`).catch(() => {});
  res.json({ ok: true });
}));

// ---------- consultant ----------
app.get('/api/c/overview', staff, wrap(async (req, res) => {
  const ws = req.user.workspace_id;
  const students = await all("SELECT id FROM users WHERE workspace_id=$1 AND role='student'", [ws]);
  const stageCounts = Array(10).fill(0); let flagged = 0; const topFlags = [];
  for (const s of students) {
    const ctx = await studentContext(s.id); stageCounts[ctx.stage - 1]++;
    const high = ctx.flags.filter((f) => f.level === 'high');
    if (high.length) { flagged++; if (topFlags.length < 8) topFlags.push({ student_id: s.id, name: ctx.profile.name, title: high[0].title }); }
  }
  const leads = await one("SELECT count(*)::int AS n, count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS recent FROM leads WHERE workspace_id=$1", [ws]);
  const ws2 = await one('SELECT name, code, plan FROM workspaces WHERE id=$1', [ws]);
  res.json({ workspace: ws2, students: students.length, flagged, leads, stages: C.STAGES.map((k, i) => ({ k, n: stageCounts[i] })), topFlags });
}));
app.get('/api/c/students', staff, wrap(async (req, res) => {
  const rows = await all("SELECT u.id, u.name, u.phone, p.data, p.counsellor_id FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.workspace_id=$1 AND u.role='student' ORDER BY u.created_at DESC", [req.user.workspace_id]);
  const out = [];
  for (const r of rows) { const ctx = await studentContext(r.id); out.push({ id: r.id, name: r.name, phone: r.phone, countries: (r.data || {}).countries || [], intake: (r.data || {}).intake, stage: ctx.stage, stageName: C.STAGES[ctx.stage - 1], score: ctx.score.score, high: ctx.flags.filter((f) => f.level === 'high').length }); }
  res.json(out);
}));
async function ownStudent(req, res) {
  const s = await one("SELECT id, name, phone, created_at FROM users WHERE id=$1 AND role='student' AND workspace_id=$2", [req.params.id, req.user.workspace_id]);
  if (!s) { bad(res, 'Student not found', 404); return null; } return s;
}
app.get('/api/c/students/:id', staff, wrap(async (req, res) => {
  const s = await ownStudent(req, res); if (!s) return;
  const ctx = await studentContext(s.id);
  const notes = await all('SELECT n.body, n.created_at, u.name AS author FROM notes n LEFT JOIN users u ON u.id=n.author_id WHERE n.student_id=$1 ORDER BY n.created_at DESC', [s.id]);
  res.json({ student: s, ...ctx, stageName: C.STAGES[ctx.stage - 1], stages: C.STAGES, notes });
}));
app.put('/api/c/students/:id/stage', staff, wrap(async (req, res) => {
  const s = await ownStudent(req, res); if (!s) return;
  const stage = Math.max(0, Math.min(10, Number(req.body.stage) || 0));
  await q('UPDATE profiles SET stage=$1 WHERE user_id=$2', [stage, s.id]);
  if (stage) await WA.notify(s.id, 'stage', `Your counsellor moved you to the next step: ${C.STAGES[stage - 1]}`, { toParent: true });
  res.json({ ok: true });
}));
app.post('/api/c/students/:id/notes', staff, wrap(async (req, res) => {
  const s = await ownStudent(req, res); if (!s) return;
  if (!req.body.body) return bad(res, 'Write a note');
  await q('INSERT INTO notes (student_id, author_id, body) VALUES ($1,$2,$3)', [s.id, req.user.id, String(req.body.body).slice(0, 2000)]);
  res.json({ ok: true });
}));
app.put('/api/c/docs/:id', staff, wrap(async (req, res) => {
  const d = await one('SELECT d.id, d.user_id, d.doc_type FROM documents d JOIN users u ON u.id=d.user_id WHERE d.id=$1 AND u.workspace_id=$2', [req.params.id, req.user.workspace_id]);
  if (!d) return bad(res, 'Not found', 404);
  const status = ['verified', 'rejected', 'uploaded'].includes(req.body.status) ? req.body.status : 'uploaded';
  await q('UPDATE documents SET status=$1, review_note=$2 WHERE id=$3', [status, req.body.note || null, d.id]);
  await WA.notify(d.user_id, 'doc', `${d.doc_type}: ${status === 'verified' ? 'approved' : status}${req.body.note ? ' — ' + req.body.note : ''}`);
  res.json({ ok: true });
}));
app.put('/api/c/sops/:id', staff, wrap(async (req, res) => {
  const s = await one('SELECT s.id, s.user_id FROM sops s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND u.workspace_id=$2', [req.params.id, req.user.workspace_id]);
  if (!s) return bad(res, 'Not found', 404);
  await q('UPDATE sops SET body=COALESCE($1, body), status=COALESCE($2,status), updated_at=now() WHERE id=$3', [req.body.body || null, req.body.status || null, s.id]);
  if (req.body.status === 'approved') await WA.notify(s.user_id, 'sop', 'Your SOP was approved by your counsellor.');
  if (req.body.status === 'draft') await WA.notify(s.user_id, 'sop', 'Your counsellor sent your SOP back with suggestions. Open SOP studio.');
  res.json({ ok: true });
}));
app.get('/api/c/review', staff, wrap(async (req, res) => {
  const docs = await all("SELECT d.id, d.doc_type, d.fields, d.status, d.file_name, d.created_at, u.name AS student, u.id AS student_id FROM documents d JOIN users u ON u.id=d.user_id WHERE u.workspace_id=$1 AND d.status='uploaded' ORDER BY d.created_at DESC LIMIT 100", [req.user.workspace_id]);
  const sops = await all("SELECT s.id, s.kind, s.target, s.status, s.body, s.updated_at, u.name AS student, u.id AS student_id FROM sops s JOIN users u ON u.id=s.user_id WHERE u.workspace_id=$1 AND s.status='review' ORDER BY s.updated_at DESC", [req.user.workspace_id]);
  res.json({ docs, sops });
}));
app.get('/api/c/leads', staff, wrap(async (req, res) => res.json(await all('SELECT * FROM leads WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 300', [req.user.workspace_id]))));
app.post('/api/c/leads', staff, wrap(async (req, res) => {
  const phone = cleanPhone(req.body.phone); if (!req.body.name || phone.length !== 10) return bad(res, 'Name and 10-digit mobile needed');
  await q('INSERT INTO leads (workspace_id, name, phone, interest, source, score) VALUES ($1,$2,$3,$4,$5,$6)', [req.user.workspace_id, req.body.name, phone, req.body.interest || null, req.body.source || 'manual', req.body.score || 'warm']);
  res.json({ ok: true });
}));
app.put('/api/c/leads/:id', staff, wrap(async (req, res) => {
  await q('UPDATE leads SET status=COALESCE($1,status), score=COALESCE($2,score) WHERE id=$3 AND workspace_id=$4', [req.body.status || null, req.body.score || null, req.params.id, req.user.workspace_id]); res.json({ ok: true });
}));
app.put('/api/c/workspace', auth('consultant', 'admin'), wrap(async (req, res) => {
  await q('UPDATE workspaces SET name=COALESCE($1,name), brand_color=COALESCE($2,brand_color) WHERE id=$3', [req.body.name || null, req.body.brand_color || null, req.user.workspace_id]); res.json({ ok: true });
}));
app.get('/api/c/team', staff, wrap(async (req, res) => res.json(await all('SELECT id, name, phone, role FROM users WHERE workspace_id=$1 AND role IN (\'consultant\',\'counsellor\') ORDER BY id', [req.user.workspace_id]))));
app.post('/api/c/team', auth('consultant', 'admin'), wrap(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (!req.body.name || phone.length !== 10) return bad(res, 'Name and 10-digit mobile needed');
  if (await one('SELECT 1 FROM users WHERE phone=$1', [phone])) return bad(res, 'This mobile already has an account');
  const temp = crypto.randomBytes(4).toString('hex');
  await q("INSERT INTO users (name, phone, password_hash, role, workspace_id) VALUES ($1,$2,$3,'counsellor',$4)", [req.body.name, phone, await bcrypt.hash(temp, 10), req.user.workspace_id]);
  res.json({ ok: true, temp_password: temp });
}));

// ---------- admin ----------
const admin = auth('admin');
app.get('/api/admin/stats', admin, wrap(async (req, res) => res.json({
  users: await all('SELECT role, count(*)::int AS n FROM users GROUP BY role'),
  recent: await all('SELECT u.id, u.name, u.phone, u.email, u.role, u.created_at, (u.google_sub IS NOT NULL) AS google, w.name AS workspace FROM users u LEFT JOIN workspaces w ON w.id=u.workspace_id ORDER BY u.created_at DESC LIMIT 50'),
  workspaces: await all('SELECT w.id, w.name, w.code, w.plan, w.created_at, w.custom_domain, w.requested_domain, w.domain_dns, (SELECT count(*)::int FROM users u WHERE u.workspace_id=w.id AND u.role=\'student\') AS students FROM workspaces w ORDER BY w.created_at DESC'),
  leads: await all('SELECT l.*, w.name AS workspace FROM leads l LEFT JOIN workspaces w ON w.id=l.workspace_id ORDER BY l.created_at DESC LIMIT 200'),
})));
app.put('/api/admin/workspaces/:id', admin, wrap(async (req, res) => { await q('UPDATE workspaces SET plan=$1 WHERE id=$2', [req.body.plan, req.params.id]); res.json({ ok: true }); }));
app.get('/api/admin/review', admin, wrap(async (req, res) => res.json(await all("SELECT s.id, s.kind, s.target, s.body, s.updated_at, u.name AS student, u.phone FROM sops s JOIN users u ON u.id=s.user_id WHERE u.workspace_id IS NULL AND s.status='review' ORDER BY s.updated_at"))));
app.put('/api/admin/sops/:id', admin, wrap(async (req, res) => {
  const st = ['approved', 'draft'].includes(req.body.status) ? req.body.status : null; if (!st) return bad(res, 'Invalid status');
  const s = await one('UPDATE sops SET status=$1, body=COALESCE($2, body), updated_at=now() WHERE id=$3 RETURNING user_id', [st, req.body.body || null, req.params.id]);
  if (!s) return bad(res, 'Not found', 404);
  await WA.notify(s.user_id, 'sop', st === 'approved' ? 'Your SOP was approved by our expert.' : 'Our expert sent your SOP back with suggestions. Open SOP studio.');
  res.json({ ok: true });
}));
app.get('/api/admin/courses', admin, wrap(async (req, res) => res.json(await all('SELECT * FROM courses ORDER BY country, university LIMIT 2000'))));
const COURSE_COLS = ['university', 'course', 'country', 'level', 'field', 'tuition_inr', 'living_inr', 'duration_months', 'min_percent', 'ielts', 'intakes', 'deadline', 'post_study_work', 'scholarship', 'url'];
const courseVals = (b) => COURSE_COLS.map((k) => (b[k] === '' || b[k] === undefined ? null : b[k]));
app.post('/api/admin/courses', admin, wrap(async (req, res) => { require('./seo').clearSeoCache();
  const b = req.body || {}; if (!b.university || !b.course || !b.country || !b.level || !b.field) return bad(res, 'University, course, country, level and field are required');
  if (b.id) await q(`UPDATE courses SET ${COURSE_COLS.map((k, i) => `${k}=$${i + 1}`).join(', ')}, is_sample=false, updated_at=now() WHERE id=$${COURSE_COLS.length + 1}`, [...courseVals(b), b.id]);
  else await q(`INSERT INTO courses (${COURSE_COLS.join(',')}) VALUES (${COURSE_COLS.map((_, i) => '$' + (i + 1)).join(',')})`, courseVals(b));
  res.json({ ok: true });
}));
app.delete('/api/admin/courses/:id', admin, wrap(async (req, res) => { require('./seo').clearSeoCache(); await q('DELETE FROM courses WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));
app.delete('/api/admin/sample-courses', admin, wrap(async (req, res) => { const r = await q('DELETE FROM courses WHERE is_sample'); res.json({ deleted: r.rowCount }); }));
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"') quoted = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
app.post('/api/admin/courses/import', admin, wrap(async (req, res) => { require('./seo').clearSeoCache();
  const rows = parseCsv(String(req.body.csv || '')); if (rows.length < 2) return bad(res, 'Paste a CSV with a header row');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  let n = 0; const errors = [];
  for (const [i, r] of rows.slice(1).entries()) {
    const b = {}; head.forEach((h, j) => { b[h] = (r[j] || '').trim(); });
    if (!b.university || !b.course || !b.country || !b.level || !b.field) { errors.push(`Row ${i + 2}: missing required column`); continue; }
    await q(`INSERT INTO courses (${COURSE_COLS.join(',')}) VALUES (${COURSE_COLS.map((_, k) => '$' + (k + 1)).join(',')})`, courseVals(b)); n++;
  }
  res.json({ imported: n, errors: errors.slice(0, 20) });
}));
app.get('/api/admin/rules', admin, wrap(async (req, res) => res.json(await all('SELECT * FROM country_rules ORDER BY country'))));
app.put('/api/admin/rules/:country', admin, wrap(async (req, res) => { require('./seo').clearSeoCache();
  const b = req.body || {};
  const checklist = Array.isArray(b.checklist) ? b.checklist : String(b.checklist || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const n = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  await q(`INSERT INTO country_rules (country, visa_name, currency, living_per_month, living_months, fixed_funds, inr_rate, funds_hold_days, statement_max_age_days, checklist, source_url, notes, verified_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           ON CONFLICT (country) DO UPDATE SET visa_name=$2, currency=$3, living_per_month=$4, living_months=$5, fixed_funds=$6, inr_rate=$7, funds_hold_days=$8, statement_max_age_days=$9, checklist=$10, source_url=$11, notes=$12, verified_at=$13`,
  [req.params.country, b.visa_name, b.currency, n(b.living_per_month), n(b.living_months), n(b.fixed_funds), n(b.inr_rate), n(b.funds_hold_days), n(b.statement_max_age_days), JSON.stringify(checklist), b.source_url || null, b.notes || null, b.verified ? new Date() : null]);
  res.json({ ok: true });
}));

// =====================================================================
// MODULES: payments, OTP + WhatsApp alerts, document reading, parent view,
// offer comparison, mock visa interview
// =====================================================================
const WA = require('./whatsapp');
const BILL = require('./billing');
const IV = require('./interview');

async function hasAny(uid, products) { const r = await one('SELECT 1 FROM entitlements WHERE user_id=$1 AND product = ANY($2) LIMIT 1', [uid, products]); return !!r; }
async function useCount(uid, kind) { const r = await one('SELECT n FROM usage WHERE user_id=$1 AND kind=$2', [uid, kind]); return r ? r.n : 0; }
async function bump(uid, kind) { await q('INSERT INTO usage (user_id, kind, n) VALUES ($1,$2,1) ON CONFLICT (user_id, kind) DO UPDATE SET n = usage.n + 1', [uid, kind]); }
async function gate(req, res, kind, freeN, products, what) {
  if (await hasAny(req.user.id, products)) return true;
  if (req.user.workspace_id) return true; // students of a consultant are covered by the consultant's plan
  if ((await useCount(req.user.id, kind)) < freeN) return true;
  res.status(402).json({ error: `You have used your free ${what}. Get a pack to continue.`, upgrade: true }); return false;
}
async function staffPhones(workspaceId) {
  if (workspaceId) return (await all("SELECT id FROM users WHERE workspace_id=$1 AND role='consultant'", [workspaceId])).map((r) => r.id);
  return (await all("SELECT id FROM users WHERE role='admin'")).map((r) => r.id);
}
async function alertStaff(workspaceId, msg) { for (const id of await staffPhones(workspaceId)) await WA.notify(id, 'lead', msg); }

// ---------- OTP login (WhatsApp) ----------
app.post('/api/auth/otp/send', wrap(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (phone.length !== 10) return bad(res, 'Enter your 10-digit mobile');
  if (!WA.enabled()) return bad(res, 'WhatsApp OTP is not set up yet. Please use your password.');
  if (limit('otp:' + phone, 4, 3600e3) || limit('otpip:' + req.ip, 15, 3600e3)) return bad(res, 'Too many OTP requests. Try again later.', 429);
  const code = String(crypto.randomInt(100000, 999999));
  await q("INSERT INTO otps (phone, code_hash, expires_at, attempts) VALUES ($1,$2, now() + interval '10 minutes', 0) ON CONFLICT (phone) DO UPDATE SET code_hash=$2, expires_at=now() + interval '10 minutes', attempts=0", [phone, await bcrypt.hash(code, 8)]);
  const sent = await WA.sendOtp(phone, code);
  if (!sent) return bad(res, 'Could not send the WhatsApp code. Please use your password.');
  res.json({ ok: true, exists: !!(await one('SELECT 1 FROM users WHERE phone=$1', [phone])) });
}));
app.post('/api/auth/otp/verify', wrap(async (req, res) => {
  const phone = cleanPhone(req.body.phone); const code = String(req.body.code || '').trim();
  const o = await one('SELECT * FROM otps WHERE phone=$1', [phone]);
  if (!o || new Date(o.expires_at) < new Date()) return bad(res, 'Code expired. Ask for a new one.');
  if (o.attempts >= 5) return bad(res, 'Too many wrong tries. Ask for a new code.', 429);
  if (!(await bcrypt.compare(code, o.code_hash))) { await q('UPDATE otps SET attempts=attempts+1 WHERE phone=$1', [phone]); return bad(res, 'Wrong code', 401); }
  await q('DELETE FROM otps WHERE phone=$1', [phone]);
  let u = await one('SELECT * FROM users WHERE phone=$1', [phone]);
  if (!u) {
    const name = String(req.body.name || '').trim();
    if (!name) return res.json({ ok: false, need_name: true });
    const br = await brandFor(req);
    u = await one("INSERT INTO users (name, phone, password_hash, role, workspace_id) VALUES ($1,$2,$3,$4,$5) RETURNING *", [name, phone, await bcrypt.hash(crypto.randomBytes(12).toString('hex'), 10), ADMIN_PHONES.includes(phone) ? 'admin' : 'student', br ? br.id : null]);
    await q('INSERT INTO profiles (user_id, data, stage) VALUES ($1,$2,0)', [u.id, JSON.stringify({ name })]);
    MAIL.signupAlert(u, { method: 'WhatsApp OTP', workspace: br ? br.name : null }).catch(() => {});
  }
  setSession(res, u); res.json({ ok: true, role: u.role });
}));
app.put('/api/me/settings', auth(), wrap(async (req, res) => {
  await q('UPDATE users SET wa_alerts=$1 WHERE id=$2', [req.body.wa_alerts !== false, req.user.id]); res.json({ ok: true });
}));
app.get('/api/me/settings', auth(), wrap(async (req, res) => res.json(await one('SELECT wa_alerts FROM users WHERE id=$1', [req.user.id]))));

// ---------- payments ----------
app.get('/api/billing/status', auth(), wrap(async (req, res) => {
  const role = ['consultant', 'counsellor'].includes(req.user.role) ? 'consultant' : 'student';
  const products = Object.entries(BILL.PRODUCTS).filter(([, p]) => p.who === role).map(([id, p]) => ({ id, name: p.name, amount: p.amount }));
  const owned = (await all('SELECT product FROM entitlements WHERE user_id=$1', [req.user.id])).map((r) => r.product);
  const ws = req.user.workspace_id ? await one('SELECT plan, plan_until FROM workspaces WHERE id=$1', [req.user.workspace_id]) : null;
  const usage = Object.fromEntries((await all('SELECT kind, n FROM usage WHERE user_id=$1', [req.user.id])).map((r) => [r.kind, r.n]));
  res.json({ enabled: BILL.enabled(), key_id: BILL.keyId() || null, products, owned, workspace: ws, limits: BILL.PLAN_LIMITS, free: BILL.FREE, usage, covered_by_consultant: role === 'student' && !!req.user.workspace_id });
}));
app.post('/api/billing/order', auth(), wrap(async (req, res) => {
  const p = BILL.PRODUCTS[req.body.product];
  if (!p) return bad(res, 'Unknown product');
  if (p.who === 'consultant' && req.user.role !== 'consultant') return bad(res, 'Only the consultancy owner can buy a plan', 403);
  if (!BILL.enabled()) return bad(res, 'Online payment is not switched on yet. Please contact us on WhatsApp.');
  const order = await BILL.createOrder(p.amount, `fs_${req.user.id}_${Date.now()}`, { user_id: String(req.user.id), product: req.body.product });
  await q('INSERT INTO payments (user_id, workspace_id, product, amount_paise, order_id) VALUES ($1,$2,$3,$4,$5)', [req.user.id, req.user.workspace_id, req.body.product, p.amount, order.id]);
  res.json({ key_id: BILL.keyId(), order_id: order.id, amount: p.amount, name: p.name, user: { name: req.user.name, phone: req.user.phone, email: req.user.email } });
}));
async function grant(orderId, paymentId) {
  const pay = await one("UPDATE payments SET status='paid', payment_id=$2, paid_at=now() WHERE order_id=$1 AND status<>'paid' RETURNING *", [orderId, paymentId]);
  if (!pay) return false; // already handled
  const p = BILL.PRODUCTS[pay.product];
  if (p.grants) for (const g of p.grants) await q('INSERT INTO entitlements (user_id, product) VALUES ($1,$2) ON CONFLICT DO NOTHING', [pay.user_id, g]);
  if (p.plan && pay.workspace_id) await q("UPDATE workspaces SET plan=$1, plan_until = GREATEST(COALESCE(plan_until, now()), now()) + interval '30 days' WHERE id=$2", [p.plan, pay.workspace_id]);
  await WA.notify(pay.user_id, 'payment', `Payment received: ${p.name} (₹${(pay.amount_paise / 100).toLocaleString('en-IN')}). Thank you!`);
  return true;
}
app.post('/api/billing/verify', auth(), wrap(async (req, res) => {
  const { order_id, payment_id, signature } = req.body || {};
  const pay = await one('SELECT * FROM payments WHERE order_id=$1 AND user_id=$2', [order_id, req.user.id]);
  if (!pay) return bad(res, 'Order not found', 404);
  if (!BILL.verifyPayment(order_id, payment_id, signature)) return bad(res, 'Payment could not be verified', 400);
  await grant(order_id, payment_id); res.json({ ok: true });
}));
app.get('/api/admin/payments', auth('admin'), wrap(async (req, res) => res.json(await all('SELECT p.*, u.name, u.phone FROM payments p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 300'))));

// ---------- AI document reading ----------
app.post('/api/me/docs/read', auth(), upload.single('file'), wrap(async (req, res) => {
  const f = req.file;
  if (!f) return bad(res, 'Choose a file first');
  if (!/^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.mimetype)) return bad(res, 'Upload a PDF or photo (JPG/PNG)');
  if (!process.env.ANTHROPIC_API_KEY) return res.json({ fields: {}, ai: false, message: 'Auto-reading is not switched on yet. Type the details.' });
  if (!(await gate(req, res, 'doc_read', BILL.FREE.doc_reads, ['visa', 'journey'], 'document reads'))) return;
  if (limit('read:' + req.user.id, 30, 86400e3)) return bad(res, 'Daily limit reached', 429);
  const r = await AI.readDocument(f.buffer, f.mimetype, req.body.doc_type || 'Other');
  await bump(req.user.id, 'doc_read');
  res.json(r);
}));

// ---------- offers ----------
app.put('/api/me/apps/:id/offer', auth(), wrap(async (req, res) => {
  const b = req.body || {}; const n = (v) => (v === '' || v === undefined || v === null ? null : Number(v));
  const offer = { type: b.type || 'Conditional', conditions: String(b.conditions || '').slice(0, 500), tuition_inr: n(b.tuition_inr), scholarship_inr: n(b.scholarship_inr), deposit_inr: n(b.deposit_inr), accept_by: b.accept_by || null };
  const r = await q("UPDATE applications SET offer=$1, status=CASE WHEN status ILIKE 'accepted%' THEN status ELSE $2 END, updated_at=now() WHERE id=$3 AND user_id=$4", [JSON.stringify(offer), offer.type === 'Unconditional' ? 'Offer - unconditional' : 'Offer - conditional', req.params.id, req.user.id]);
  if (!r.rowCount) return bad(res, 'Not found', 404);
  res.json({ ok: true });
}));
app.get('/api/me/offers', auth(), wrap(async (req, res) => {
  const rows = await all("SELECT a.id, a.title, a.status, a.offer, c.country, c.tuition_inr AS course_tuition, c.living_inr FROM applications a LEFT JOIN courses c ON c.id=a.course_id WHERE a.user_id=$1 AND (a.status ILIKE 'offer%' OR a.status ILIKE 'accepted%' OR a.offer <> '{}'::jsonb) ORDER BY a.updated_at DESC", [req.user.id]);
  const list = rows.map((r) => {
    const o = r.offer || {}; const tuition = o.tuition_inr || r.course_tuition || 0; const living = r.living_inr || 0;
    const net = tuition - (o.scholarship_inr || 0) + living;
    const days = o.accept_by ? Math.round((new Date(o.accept_by) - new Date()) / 86400000) : null;
    return { ...r, tuition, living, net_first_year: net, days_to_accept: days };
  });
  const uncond = list.filter((x) => (x.offer.type ? x.offer.type === 'Unconditional' : /unconditional/i.test(x.status)));
  const pool = (uncond.length ? uncond : list).filter((x) => x.net_first_year > 0);
  const best = pool.sort((a, b) => a.net_first_year - b.net_first_year)[0] || null;
  const flags = list.filter((x) => x.days_to_accept !== null && x.days_to_accept <= 7 && x.days_to_accept >= 0).map((x) => ({ level: 'high', area: 'Offers', title: `${x.title}: accept within ${x.days_to_accept} days`, why: 'Offers lapse after the acceptance date.', fix: 'Decide and pay the deposit, or ask the university for an extension.' }));
  res.json({ list, best: best && { id: best.id, title: best.title, net_first_year: best.net_first_year, reason: uncond.length ? 'Lowest first-year cost among unconditional offers' : 'Lowest first-year cost (offers still conditional)' }, flags });
}));

// ---------- mock visa interview ----------
app.get('/api/me/interview', auth(), wrap(async (req, res) => {
  const p = (await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]) || {}).data || {};
  const country = req.query.country || (p.countries && p.countries[0]) || 'United Kingdom';
  const past = await all('SELECT id, country, score, created_at FROM interviews WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10', [req.user.id]);
  res.json({ country, questions: IV.questions(country), past });
}));
app.post('/api/me/interview', auth(), wrap(async (req, res) => {
  if (!(await gate(req, res, 'interview', BILL.FREE.interviews, ['visa', 'journey'], 'mock interview'))) return;
  const country = req.body.country || 'United Kingdom'; const qs = IV.questions(country);
  const answers = (req.body.answers || []).slice(0, qs.length).map((a) => String(a || '').slice(0, 1500));
  let result = await AI.scoreInterview(country, qs.map((qq, i) => ({ q: qq, a: answers[i] })));
  let ai = !!result;
  if (!result) result = IV.scoreAnswers(qs, answers);
  const row = await one('INSERT INTO interviews (user_id, country, answers, score, feedback) VALUES ($1,$2,$3,$4,$5) RETURNING id', [req.user.id, country, JSON.stringify(answers), result.score, JSON.stringify(result)]);
  await bump(req.user.id, 'interview');
  res.json({ id: row.id, ai, ...result });
}));

// ---------- parent view ----------
app.get('/api/parent/overview', auth('parent'), wrap(async (req, res) => {
  const kids = await all("SELECT u.id, u.name FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.role='student' AND regexp_replace(COALESCE(p.data->>'parent_phone',''), '\\D', '', 'g') LIKE '%' || $1", [req.user.phone]);
  const out = [];
  for (const k of kids) {
    const ctx = await studentContext(k.id);
    const notes = await all('SELECT message, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 8', [k.id]);
    out.push({ id: k.id, name: k.name, stage: ctx.stage, stageName: C.STAGES[ctx.stage - 1], stages: C.STAGES, score: ctx.score.score,
      urgent: ctx.flags.filter((f) => f.level === 'high').map((f) => ({ title: f.title, fix: f.fix })),
      missingDocs: ctx.flags.filter((f) => /not uploaded/.test(f.title)).map((f) => f.doc_type),
      apps: ctx.apps.map((a) => ({ title: a.title, status: a.status, deadline: a.deadline, offer: a.offer })),
      countries: ctx.profile.countries || [], intake: ctx.profile.intake, updates: notes });
  }
  res.json({ children: out });
}));

// ---------- scheduled reminders (deadlines, offer acceptance) ----------
async function runReminders() {
  try {
    const apps = await all("SELECT a.id, a.user_id, a.title, a.status, a.deadline, a.offer FROM applications a WHERE (a.deadline IS NOT NULL AND a.deadline >= current_date AND a.deadline <= current_date + 7) OR (a.offer->>'accept_by' IS NOT NULL)");
    for (const a of apps) {
      if (a.deadline && !/submitted|offer|review|accepted|reject/i.test(a.status)) {
        const d = Math.round((new Date(a.deadline) - new Date(new Date().toDateString())) / 86400000);
        if ([7, 3, 1, 0].includes(d)) await WA.once(`app:${a.id}:${d}`, () => WA.notify(a.user_id, 'deadline', `${a.title}: application ${d === 0 ? 'closes TODAY' : 'closes in ' + d + ' day' + (d === 1 ? '' : 's')}. Open FlyStudies to finish it.`, { toParent: true }));
      }
      const by = a.offer && a.offer.accept_by;
      if (by && !/accepted/i.test(a.status)) {
        const d = Math.round((new Date(by) - new Date(new Date().toDateString())) / 86400000);
        if ([7, 3, 1].includes(d)) await WA.once(`offer:${a.id}:${d}`, () => WA.notify(a.user_id, 'offer', `${a.title}: accept your offer within ${d} day${d === 1 ? '' : 's'}.`, { toParent: true }));
      }
    }
  } catch (e) { console.error('reminders', e.message); }
}

// ---------- white-label: consultant brand by domain or ?c=CODE ----------
const MAIN_HOSTS = /(^|\.)flystudies\.com$|\.up\.railway\.app$|^localhost$|^127\.0\.0\.1$/;
const brandCache = new Map();
async function brandFor(req) {
  const host = String(req.hostname || '').toLowerCase().replace(/^www\./, '');
  const code = String(req.query.c || req.query.code || '').trim().toUpperCase();
  const key = host + '|' + code;
  const hit = brandCache.get(key); if (hit && Date.now() - hit.t < 60e3) return hit.v;
  let ws = null;
  if (!MAIN_HOSTS.test(host)) ws = await one('SELECT id, name, code, plan, brand_color, tagline, contact_phone, (logo IS NOT NULL) AS has_logo FROM workspaces WHERE custom_domain IN ($1, $2)', [host, 'www.' + host]);
  if (!ws && code) ws = await one('SELECT id, name, code, plan, brand_color, tagline, contact_phone, (logo IS NOT NULL) AS has_logo FROM workspaces WHERE upper(code)=$1', [code]);
  if (ws && ws.plan === 'paused') ws = null;
  const v = ws ? { id: ws.id, name: ws.name, code: ws.code, color: ws.brand_color, tagline: ws.tagline, phone: ws.contact_phone, logo: ws.has_logo ? `/brand/logo/${ws.id}` : null, own_domain: !MAIN_HOSTS.test(host) } : null;
  brandCache.set(key, { t: Date.now(), v }); return v;
}
app.get('/api/public/brand', wrap(async (req, res) => res.json({ brand: await brandFor(req) })));
app.get('/brand/logo/:id', wrap(async (req, res) => {
  const w = await one('SELECT logo, logo_mime FROM workspaces WHERE id=$1', [req.params.id]);
  if (!w || !w.logo) return res.status(404).end();
  res.setHeader('Content-Type', w.logo_mime); res.setHeader('Cache-Control', 'public, max-age=3600'); res.send(w.logo);
}));
app.post('/api/c/logo', auth('consultant'), upload.single('file'), wrap(async (req, res) => {
  const f = req.file; if (!f || !/^image\/(png|jpe?g|webp)$/.test(f.mimetype) || f.size > 500 * 1024) return bad(res, 'Upload a PNG/JPG logo under 500 KB');
  await q('UPDATE workspaces SET logo=$1, logo_mime=$2 WHERE id=$3', [f.buffer, f.mimetype, req.user.workspace_id]); brandCache.clear(); res.json({ ok: true });
}));
app.get('/api/c/brand', staff, wrap(async (req, res) => res.json(await one('SELECT name, code, brand_color, tagline, contact_phone, custom_domain, requested_domain, domain_dns, plan, (logo IS NOT NULL) AS has_logo FROM workspaces WHERE id=$1', [req.user.workspace_id]))));
const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
app.put('/api/c/brand', auth('consultant'), wrap(async (req, res) => {
  const b = req.body || {}; const dom = b.requested_domain ? String(b.requested_domain).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : null;
  if (dom && (!HOST_RE.test(dom) || /flystudies\.com$/.test(dom))) return bad(res, 'Enter a domain you own, like study.yourname.com');
  await q('UPDATE workspaces SET tagline=$1, contact_phone=$2, requested_domain=COALESCE($3, requested_domain) WHERE id=$4', [String(b.tagline || '').slice(0, 140) || null, cleanPhone(b.contact_phone) || null, dom, req.user.workspace_id]);
  if (dom) alertStaff(null, `Consultant domain request: ${dom}`).catch(() => {});
  brandCache.clear(); res.json({ ok: true });
}));
async function railwayAddDomain(domain) {
  const token = process.env.RAILWAY_API_TOKEN; const P = process.env.RAILWAY_PROJECT_ID, E = process.env.RAILWAY_ENVIRONMENT_ID, S = process.env.RAILWAY_SERVICE_ID;
  if (!token || !P || !E || !S) return { manual: true };
  const query = 'mutation($input: CustomDomainCreateInput!) { customDomainCreate(input: $input) { id domain status { verificationToken dnsRecords { hostlabel requiredValue status } } } }';
  const r = await fetch('https://backboard.railway.com/graphql/v2', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { input: { projectId: P, environmentId: E, serviceId: S, domain } } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) throw new Error((j.errors && j.errors[0] && j.errors[0].message) || 'Railway did not accept the domain');
  const st = j.data.customDomainCreate.status || {};
  const tok = st.verificationToken || '';
  return { records: [...(st.dnsRecords || []).map((d) => ({ type: 'CNAME', host: d.hostlabel || '@', value: d.requiredValue })), ...(tok ? [{ type: 'TXT', host: '_railway-verify.' + domain.split('.')[0], value: tok.startsWith('railway-verify=') ? tok : 'railway-verify=' + tok }] : [])] };
}
app.post('/api/admin/workspaces/:id/domain', auth('admin'), wrap(async (req, res) => {
  const dom = String(req.body.domain || '').trim().toLowerCase();
  if (!HOST_RE.test(dom)) return bad(res, 'Invalid domain');
  if (await one('SELECT 1 FROM workspaces WHERE custom_domain=$1 AND id<>$2', [dom, req.params.id])) return bad(res, 'Domain already used by another consultant');
  let out;
  try { out = await railwayAddDomain(dom); } catch (e) { return bad(res, e.message); }
  await q('UPDATE workspaces SET custom_domain=$1, requested_domain=NULL, domain_dns=$2 WHERE id=$3', [dom, out.records ? JSON.stringify(out.records) : null, req.params.id]);
  brandCache.clear();
  const owner = await one("SELECT id FROM users WHERE workspace_id=$1 AND role='consultant' ORDER BY id LIMIT 1", [req.params.id]);
  if (owner) WA.notify(owner.id, 'domain', `Your domain ${dom} is being connected. Open Team & settings in FlyStudies for the DNS records to add.`).catch(() => {});
  res.json({ ok: true, ...out });
}));
app.delete('/api/admin/workspaces/:id/domain', auth('admin'), wrap(async (req, res) => { await q('UPDATE workspaces SET custom_domain=NULL, domain_dns=NULL WHERE id=$1', [req.params.id]); brandCache.clear(); res.json({ ok: true }); }));

// ---------- application auto-fill helper ----------
app.get('/api/me/apps/:id/autofill', auth(), wrap(async (req, res) => {
  const a = await one('SELECT a.*, c.university, c.course, c.country FROM applications a LEFT JOIN courses c ON c.id=a.course_id WHERE a.id=$1 AND a.user_id=$2', [req.params.id, req.user.id]);
  if (!a) return bad(res, 'Not found', 404);
  const ctx = await studentContext(req.user.id); const p = ctx.profile;
  const doc = (t) => ctx.docs.find((d) => d.doc_type === t);
  const pass = doc('Passport'); const eng = doc('English test report');
  const name = (pass && pass.fields.name) || p.name || req.user.name;
  const parts = String(name).trim().split(/\s+/);
  const pct = C.academicPercent(p);
  const words = (a.title || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
  const sop = ctx.sops.find((s) => s.kind === 'SOP' && s.status === 'approved' && words.some((w) => (s.target || '').toLowerCase().includes(w)))
    || ctx.sops.find((s) => s.kind === 'SOP' && words.some((w) => (s.target || '').toLowerCase().includes(w)))
    || ctx.sops.find((s) => s.kind === 'SOP');
  const resume = ctx.sops.find((s) => s.kind === 'Resume'); const gap = ctx.sops.find((s) => s.kind === 'Gap letter');
  const sections = [
    { title: 'Personal details', fields: [
      ['First / given name(s)', parts.slice(0, -1).join(' ') || parts[0]], ['Last name / surname', parts.length > 1 ? parts.at(-1) : ''], ['Full name (as on passport)', name],
      ['Date of birth', (pass && pass.fields.dob) || p.dob], ['Nationality', 'Indian'], ['Country of residence', 'India'], ['City', p.city],
      ['Mobile', '+91 ' + req.user.phone], ['Email', req.user.email],
      ['Passport number', pass && pass.fields.number], ['Passport issue date', pass && pass.fields.issue_date], ['Passport expiry date', pass && pass.fields.expiry_date]] },
    { title: 'Education', fields: [
      ['Highest qualification', p.highest_qual], ['Score', p.score ? `${p.score}${p.score_type === 'cgpa10' ? ' / 10 CGPA' : p.score_type === 'cgpa4' ? ' / 4 GPA' : '%'}` : ''],
      ['Approx. percentage', pct ? Math.round(pct) + '%' : ''], ['Year of completion', p.pass_year], ['Backlogs', p.backlogs], ['Country of study', 'India']] },
    { title: 'English test', fields: [['Test', p.english_test], ['Overall score', p.english_score], ['Test date', eng && eng.fields.issue_date], ['Test reference / TRF number', eng && eng.fields.number]] },
    { title: 'Work & gaps', fields: [['Work experience (years)', p.work_years], ['Study gap (years)', p.gap_years], ['Gap explanation', p.gap_reason]] },
    { title: 'Statements', fields: [['Personal statement / SOP', sop && sop.body], ['CV / resume text', resume && resume.body], ['Gap explanation letter', gap && gap.body]] },
  ].map((s) => ({ ...s, fields: s.fields.map(([label, value]) => ({ label, value: value === undefined || value === null ? '' : String(value) })) }));
  const missing = sections.flatMap((s) => s.fields.filter((f) => !f.value && !/gap|backlog|resume|work/i.test(f.label)).map((f) => f.label));
  const uploads = ctx.docs.filter((d) => d.file_name).map((d) => ({ id: d.id, type: d.doc_type, file: d.file_name }));
  res.json({ title: a.title, portal_url: a.portal_url, sections, missing, uploads, flags: ctx.flags.filter((f) => f.level === 'high').slice(0, 5) });
}));

// ---------- partners (accommodation, loans, forex, insurance...) ----------
const PARTNER_TYPES = ['accommodation', 'loan', 'forex', 'insurance', 'flights', 'sim', 'other'];
app.get('/api/me/partners', auth(), wrap(async (req, res) => {
  const p = (await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]) || {}).data || {};
  const country = req.query.country || (p.countries && p.countries[0]) || null;
  const rows = await all("SELECT id, type, name, description, countries FROM partners WHERE active AND (cardinality(countries)=0 OR $1 = ANY(countries)) ORDER BY type, name", [country]);
  res.json({ country, partners: rows });
}));
// Short, trusted-looking links for weekly FlyStudies messages: /go/fs_<topic>?s=<source>&r=<ref>
// hands off to the YNeet backend's click tracker (/api/go/<topic>), which counts the click and
// redirects back here with UTM tags. Only fs_* topics, so this is never an open redirect.
const FS_TRACK = () => (process.env.FS_TRACK_URL || 'https://raiseacademy-production.up.railway.app/api/go').replace(/\/$/, '');
app.get('/go/:id', wrap(async (req, res, next) => {
  const topic = String(req.params.id || '').toLowerCase();
  if (!/^fs_[a-z_]{1,30}$/.test(topic)) return next();
  const qs = new URLSearchParams();
  if (req.query.s) qs.set('s', String(req.query.s).slice(0, 4));
  if (req.query.r) qs.set('r', String(req.query.r).slice(0, 40));
  res.redirect(302, `${FS_TRACK()}/${topic}${qs.size ? '?' + qs : ''}`);
}));
app.get('/go/:id', wrap(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.redirect('/blog');
  const pt = await one('SELECT id, url FROM partners WHERE id=$1 AND active', [req.params.id]);
  if (!pt || !/^https:\/\//.test(pt.url)) return res.redirect('/app#depart');
  let uid = null; try { uid = jwt.verify(req.cookies.fs_session || '', SECRET).id; } catch { /* anonymous */ }
  await q('INSERT INTO partner_clicks (partner_id, user_id) VALUES ($1,$2)', [pt.id, uid]);
  res.redirect(302, pt.url);
}));
app.get('/api/admin/partners', auth('admin'), wrap(async (req, res) => res.json(await all('SELECT p.*, (SELECT count(*)::int FROM partner_clicks c WHERE c.partner_id=p.id) AS clicks, (SELECT count(*)::int FROM partner_clicks c WHERE c.partner_id=p.id AND c.created_at > now() - interval \'30 days\') AS clicks_30d FROM partners p ORDER BY type, name'))));
app.post('/api/admin/partners', auth('admin'), wrap(async (req, res) => {
  const b = req.body || {};
  if (!PARTNER_TYPES.includes(b.type) || !b.name || !/^https:\/\//.test(b.url || '')) return bad(res, 'Type, name and an https:// link are required');
  const countries = (Array.isArray(b.countries) ? b.countries : String(b.countries || '').split(',')).map((x) => x.trim()).filter(Boolean);
  if (b.id) await q('UPDATE partners SET type=$1, name=$2, countries=$3, description=$4, url=$5, active=$6 WHERE id=$7', [b.type, b.name, countries, b.description || null, b.url, b.active !== false, b.id]);
  else await q('INSERT INTO partners (type, name, countries, description, url) VALUES ($1,$2,$3,$4,$5)', [b.type, b.name, countries, b.description || null, b.url]);
  res.json({ ok: true });
}));
app.delete('/api/admin/partners/:id', auth('admin'), wrap(async (req, res) => { await q('DELETE FROM partners WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

// ---------- pre-departure & arrival checklists ----------
const DEPART = ['Visa approved and passport collected', 'Flight booked (arrive before orientation)', 'Travel + health insurance arranged', 'Forex card / international debit card loaded', 'Accommodation confirmed (first 2–4 weeks at least)', 'Airport pickup or route from airport planned', 'International SIM / eSIM ready', 'Originals + 2 photocopies of all documents in hand luggage', 'Offer letter, CAS/I-20/CoE and visa printouts', 'Medicines with prescription (doctor letter)', 'Universal adapter, warm clothes as per season', 'Parents have your address and university contact'];
const ARRIVE = {
  'United Kingdom': ['Collect BRP / check eVisa status', 'Register with the university (enrolment)', 'Register with a GP (doctor)', 'Open a UK bank account', 'Get a UK SIM', 'Read Student visa work-hour rules'],
  Canada: ['Collect study permit at port of entry; check details', 'Apply for SIN (Social Insurance Number)', 'Open a bank account / GIC first payout', 'Get provincial health card or university insurance', 'Get a Canadian SIM', 'Read off-campus work rules'],
  Australia: ['Update address on ImmiAccount', 'Activate OSHC card', 'Get a Tax File Number (TFN)', 'Open a bank account', 'Get an Australian SIM', 'Read work-hour limits'],
  Germany: ['Register your address (Anmeldung) within 14 days', 'Activate blocked account payouts', 'Get German health insurance confirmation', 'Apply for residence permit appointment', 'Enrol at the university', 'Get a German SIM'],
  USA: ['Report to your DSO / international office (SEVIS check-in)', 'Attend orientation', 'Open a US bank account', 'Get a US SIM', 'Apply for SSN if you get a campus job', 'Read F-1 work rules (on-campus only)'],
  Ireland: ['Register with immigration (IRP card) appointment', 'Get a PPS number if working', 'Open a bank account', 'Get an Irish SIM', 'Register with the university', 'Read Stamp 2 work-hour rules'],
};
app.get('/api/me/depart', auth(), wrap(async (req, res) => {
  const p = (await one('SELECT data FROM profiles WHERE user_id=$1', [req.user.id]) || {}).data || {};
  const country = req.query.country || (p.countries && p.countries[0]) || 'United Kingdom';
  const done = new Set((await all('SELECT item FROM visa_items WHERE user_id=$1 AND country=$2 AND done', [req.user.id, 'depart:' + country])).map((r) => r.item));
  const mk = (list) => list.map((item) => ({ item, done: done.has(item) }));
  const intake = p.intake ? new Date(p.intake + '-01') : null;
  const daysLeft = intake ? Math.round((intake - new Date()) / 86400000) : null;
  res.json({ country, countries: Object.keys(ARRIVE), days_left: daysLeft, before: mk(DEPART), arrival: mk(ARRIVE[country] || ARRIVE['United Kingdom']) });
}));
app.post('/api/me/depart/item', auth(), wrap(async (req, res) => {
  await q('INSERT INTO visa_items (user_id, country, item, done) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, country, item) DO UPDATE SET done=$4', [req.user.id, 'depart:' + req.body.country, String(req.body.item).slice(0, 200), !!req.body.done]);
  res.json({ ok: true });
}));

// ---------- SEO pages ----------
const SEO = require('./seo');
SEO.register(app, wrap);
const BLOG = require('./blog');
BLOG.register(app, wrap, admin);
require('./answers').register(app, wrap);
require('./legal').register(app);

// ---------- pages ----------
const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub, { extensions: ['html'], maxAge: '1h' }));
app.get('/health', (req, res) => res.json({ ok: true }));
app.use('/api', (req, res) => bad(res, 'Not found', 404));
app.get(['/app', '/app/*rest'], (req, res) => res.sendFile(path.join(pub, 'app.html')));
app.get(['/consultant', '/consultant/*rest'], (req, res) => res.sendFile(path.join(pub, 'consultant.html')));
app.get(['/admin', '/admin/*rest'], (req, res) => res.sendFile(path.join(pub, 'admin.html')));
app.get(['/parent', '/parent/*rest'], (req, res) => res.sendFile(path.join(pub, 'parent.html')));
app.use((req, res) => res.status(404).sendFile(path.join(pub, 'index.html')));
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') return bad(res, 'File too large (max 5 MB)');
  bad(res, 'Something went wrong. Please try again.', 500);
});

async function grantFromWebhook(orderId, paymentId) { return grant(orderId, paymentId); }
const PORT = process.env.PORT || 3000;
if (require.main === module) {
  if (process.env.NODE_ENV === 'production' && SECRET === 'dev-only-change-me') { console.error('Set JWT_SECRET'); process.exit(1); }
  migrate().then(() => { app.listen(PORT, () => console.log('FlyStudies on :' + PORT)); try { require('./crm').start(); } catch (e) { console.error('CRM sync start failed:', e.message); } setTimeout(runReminders, 15000); setInterval(runReminders, 30 * 60e3); setTimeout(BLOG.tick, 20000); setInterval(BLOG.tick, 30 * 60e3); }).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { app, migrate, runReminders, blogTick: () => BLOG.tick() };
