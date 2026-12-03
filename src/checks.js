// FlyStudies "auto-correct" engine: deterministic checks that catch common mistakes.
// Every flag = { level: 'high'|'medium'|'low', area, title, why, fix }.

const STAGES = ['Profile & goals', 'Course selection', 'Test prep', 'Documents', 'SOP / LOR / Resume', 'Applications', 'Offer letters', 'Payments', 'Visa', 'Boarding & stay'];

const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

// Convert CGPA (10-point) to an approximate percentage when needed.
function academicPercent(p) {
  const v = num(p.score);
  if (v === null) return null;
  if (p.score_type === 'cgpa10') return Math.min(100, v * 9.5);
  if (p.score_type === 'cgpa4') return Math.min(100, v * 25);
  return v;
}

// IELTS-equivalent band from other tests (rough public concordance, for screening only).
function ieltsEquivalent(p) {
  const s = num(p.english_score);
  if (s === null) return null;
  switch (p.english_test) {
    case 'IELTS': return s;
    case 'PTE': return s >= 79 ? 8 : s >= 65 ? 7 : s >= 58 ? 6.5 : s >= 50 ? 6 : s >= 42 ? 5.5 : 5;
    case 'TOEFL': return s >= 110 ? 8 : s >= 94 ? 7 : s >= 79 ? 6.5 : s >= 60 ? 6 : s >= 46 ? 5.5 : 5;
    case 'Duolingo': return s >= 135 ? 7.5 : s >= 120 ? 7 : s >= 110 ? 6.5 : s >= 100 ? 6 : s >= 90 ? 5.5 : 5;
    default: return null;
  }
}

function profileScore(p = {}) {
  const items = [
    ['name', 'Full name as on passport', 8], ['dob', 'Date of birth', 5], ['highest_qual', 'Highest qualification', 10],
    ['score', 'Academic score', 12], ['target_level', 'Target level (UG / PG / Diploma…)', 8], ['field', 'Field of study', 10],
    ['countries', 'Preferred countries', 10], ['intake', 'Target intake', 7], ['budget_inr', 'Budget per year', 10],
    ['english_test', 'English test & score', 12], ['passport', 'Passport status', 4], ['gap_years', 'Study gap (years)', 4],
  ];
  let score = 0; const missing = [];
  for (const [k, label, w] of items) {
    const v = p[k];
    const filled = Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== '';
    if (filled) score += w; else missing.push(label);
  }
  return { score, missing };
}

function normName(s = '') {
  const map = { mohd: 'mohammed', md: 'mohammed', mohamed: 'mohammed', muhammad: 'mohammed', mohammad: 'mohammed', muhammed: 'mohammed' };
  return String(s).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).map((t) => map[t] || t);
}
function sameName(a, b) {
  const A = normName(a), B = normName(b);
  if (!A.length || !B.length) return true;
  return A.join(' ') === B.join(' ');
}
function looselySameName(a, b) {
  const A = new Set(normName(a)), B = new Set(normName(b));
  let common = 0; A.forEach((t) => { if (B.has(t)) common++; });
  return common >= Math.min(A.size, B.size) - 0;
}

function addMonths(d, m) { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; }
function intakeDate(p) {
  if (p.intake) { const d = new Date(p.intake + '-01'); if (!isNaN(d)) return d; }
  return addMonths(new Date(), 9);
}
const daysBetween = (a, b) => Math.round((b - a) / 86400000);
const fmt = (d) => d.toISOString().slice(0, 10);

// ---------- Course matching ----------
function matchCourses(p = {}, courses = []) {
  const pct = academicPercent(p);
  const band = ieltsEquivalent(p);
  const budget = num(p.budget_inr);
  const countries = Array.isArray(p.countries) ? p.countries : [];
  return courses.map((c) => {
    let fit = 50; const reasons = []; const warnings = [];
    if (p.field && c.field === p.field) { fit += 18; reasons.push('Matches your field'); }
    else if (p.field) { fit -= 10; warnings.push('Different from your chosen field'); }
    if (p.target_level && c.level === p.target_level) fit += 8; else if (p.target_level) fit -= 15;
    if (countries.length && countries.includes(c.country)) { fit += 8; reasons.push('In your preferred country'); }
    const total = (c.tuition_inr || 0) + (c.living_inr || 0);
    if (budget) {
      if (total <= budget) { fit += 10; reasons.push('Within your yearly budget'); }
      else if (total <= budget * 1.15) { fit += 2; warnings.push('Slightly above budget'); }
      else { fit -= 15; warnings.push('Above your budget'); }
    }
    let chance = 'Unknown';
    if (pct !== null && c.min_percent) {
      const gap = pct - Number(c.min_percent);
      chance = gap >= 10 ? 'High' : gap >= 0 ? 'Medium' : 'Low';
      if (gap < 0) warnings.push(`Needs about ${c.min_percent}% (you have ~${Math.round(pct)}%)`);
    }
    if (band !== null && c.ielts) {
      if (band < Number(c.ielts)) { fit -= 8; warnings.push(`English: needs IELTS ${c.ielts} or equivalent`); if (chance === 'High') chance = 'Medium'; }
      else reasons.push('English score meets requirement');
    }
    if (num(p.backlogs) > 5 && chance !== 'Low') { chance = chance === 'High' ? 'Medium' : 'Low'; warnings.push('Many backlogs can reduce admit chances'); }
    fit = Math.max(5, Math.min(99, fit));
    return { ...c, fit, chance, total_inr: total, reasons, warnings };
  }).sort((a, b) => b.fit - a.fit);
}

// ---------- Funds check ----------
function fundsCheck(rule, { tuition_local = 0, tuition_inr = 0, available_inr = 0, months } = {}) {
  if (!rule) return null;
  const rate = Number(rule.inr_rate) || 1;
  let livingLocal = 0;
  if (rule.living_per_month) livingLocal = Number(rule.living_per_month) * Math.min(Number(rule.living_months) || 9, months || Number(rule.living_months) || 9);
  else if (rule.fixed_funds) livingLocal = Number(rule.fixed_funds);
  const tuitionLocal = Number(tuition_local) || (Number(tuition_inr) ? Number(tuition_inr) / rate : 0);
  const requiredLocal = Math.round(livingLocal + tuitionLocal);
  const requiredInr = Math.round(requiredLocal * rate);
  const shortInr = Math.max(0, requiredInr - Number(available_inr || 0));
  return {
    currency: rule.currency, living_local: Math.round(livingLocal), tuition_local: Math.round(tuitionLocal),
    required_local: requiredLocal, required_inr: requiredInr, available_inr: Number(available_inr || 0), short_inr: shortInr,
    ok: shortInr === 0, hold_days: rule.funds_hold_days, verified: !!rule.verified_at, source_url: rule.source_url,
    note: rule.living_per_month ? null : (rule.fixed_funds ? null : 'Enter the amount from your I-20 / university letter as tuition.'),
  };
}

// ---------- Document consistency ----------
const REQUIRED_BASE = ['Passport', '10th marksheet', '12th marksheet', 'Degree certificate', 'Transcripts', 'English test report', 'Bank statement', 'Resume'];

function documentChecks(docs = [], p = {}, rule = null) {
  const flags = [];
  const byType = {}; docs.forEach((d) => { (byType[d.doc_type] = byType[d.doc_type] || []).push(d); });
  const passport = (byType['Passport'] || [])[0];
  const refName = (passport && passport.fields.name) || p.name;
  const refDob = (passport && passport.fields.dob) || p.dob;
  const start = intakeDate(p);
  const courseMonths = num(p.duration_months) || (p.target_level === 'UG' ? 36 : 24);

  const needUG = p.target_level !== 'UG';
  const required = REQUIRED_BASE.filter((t) => needUG || t !== 'Degree certificate');
  required.forEach((t) => {
    if (!byType[t]) flags.push({ level: t === 'Passport' ? 'high' : 'medium', area: 'Documents', title: `${t} not uploaded`, why: 'Universities and visa officers need this document.', fix: `Upload your ${t.toLowerCase()} in the Document vault.`, doc_type: t });
  });

  for (const d of docs) {
    const f = d.fields || {};
    if (refName && f.name && !sameName(refName, f.name)) {
      const minor = looselySameName(refName, f.name);
      flags.push({ level: 'high', area: 'Documents', doc_id: d.id, title: `Name differs on ${d.doc_type}`,
        why: `Passport/profile says "${refName}" but ${d.doc_type} says "${f.name}". ${minor ? 'Short forms or spelling differences' : 'Different names'} cause rejections.`,
        fix: 'Get a notarised "one and the same person" affidavit, or ask the issuer for a corrected copy, and upload it.' });
    }
    if (refDob && f.dob && refDob !== f.dob) {
      flags.push({ level: 'high', area: 'Documents', doc_id: d.id, title: `Date of birth differs on ${d.doc_type}`, why: `Expected ${refDob}, found ${f.dob}.`, fix: 'Get the document corrected by the issuing authority before applying.' });
    }
    if (d.doc_type === 'Passport' && f.expiry_date) {
      const exp = new Date(f.expiry_date); const need = addMonths(start, courseMonths + 6);
      if (exp < need) flags.push({ level: 'high', area: 'Documents', doc_id: d.id, title: 'Passport expires too early', why: `It expires on ${f.expiry_date}; it should be valid until at least ${fmt(need)} (course end + 6 months).`, fix: 'Apply for passport re-issue now (Passport Seva) before visa filing.' });
    }
    if (d.doc_type === 'English test report' && f.issue_date) {
      const valid = addMonths(new Date(f.issue_date), 24);
      if (valid < start) flags.push({ level: 'high', area: 'Documents', doc_id: d.id, title: 'English test will expire before intake', why: `Test scores are usually valid for 2 years (till ${fmt(valid)}).`, fix: 'Plan a retest or choose an earlier intake.' });
    }
    if (d.doc_type === 'Bank statement' && f.statement_date) {
      const age = daysBetween(new Date(f.statement_date), new Date());
      const maxAge = (rule && rule.statement_max_age_days) || 31;
      if (age > maxAge) flags.push({ level: 'medium', area: 'Funds', doc_id: d.id, title: 'Bank statement is too old', why: `It is ${age} days old; ${rule ? rule.country : 'most countries'} expects it within ${maxAge} days of applying.`, fix: 'Download a fresh statement just before visa filing.' });
    }
    if (f.expiry_date && d.doc_type !== 'Passport' && new Date(f.expiry_date) < new Date()) {
      flags.push({ level: 'medium', area: 'Documents', doc_id: d.id, title: `${d.doc_type} has expired`, why: `Expiry date ${f.expiry_date} has passed.`, fix: 'Upload a valid, current version.' });
    }
  }
  return flags;
}

// ---------- Profile / visa risk ----------
const FIELD_KEYWORDS = {
  'Computer Science & Data': ['computer', 'cse', 'it', 'information', 'data', 'software', 'bca', 'mca', 'ai', 'electronics', 'ece'],
  'Business & Management': ['bba', 'mba', 'commerce', 'b.com', 'bcom', 'business', 'management', 'economics', 'finance'],
  'Engineering': ['engineering', 'b.tech', 'btech', 'b.e', 'mechanical', 'civil', 'electrical', 'ece', 'eee'],
  'Health & Medicine': ['nursing', 'mbbs', 'pharmacy', 'bds', 'physiotherapy', 'biology', 'bsc', 'medical', 'health'],
};
function profileFlags(p = {}) {
  const flags = [];
  const gap = num(p.gap_years);
  if (gap && gap >= 1 && !(p.gap_reason && p.gap_reason.trim().length > 15)) {
    flags.push({ level: 'medium', area: 'Profile', title: `${gap}-year study gap without explanation`, why: 'Visa officers and universities ask about gaps. Unexplained gaps look risky.', fix: 'Add a gap explanation (job, preparation, family reason) with proof such as an experience letter.' });
  }
  if (p.field && p.highest_qual) {
    const kws = FIELD_KEYWORDS[p.field];
    const q = String(p.highest_qual).toLowerCase();
    if (kws && !kws.some((k) => q.includes(k))) flags.push({ level: 'medium', area: 'Profile', title: 'Course is unrelated to past study', why: `You studied "${p.highest_qual}" but chose ${p.field}.`, fix: 'Explain the switch clearly in your SOP (skills, projects, career goal), or pick a related course.' });
  }
  const band = ieltsEquivalent(p);
  if (p.english_test && band !== null && band < 6) flags.push({ level: 'high', area: 'Test prep', title: 'English score is below most requirements', why: 'Most PG courses ask for IELTS 6.5 overall or equivalent.', fix: 'Take test prep and a retest before applying.' });
  if (!p.english_test) flags.push({ level: 'low', area: 'Test prep', title: 'No English test yet', why: 'Nearly every university and visa needs one.', fix: 'Take the free diagnostic and book IELTS / PTE / TOEFL.' });
  if (p.passport === 'no') flags.push({ level: 'high', area: 'Documents', title: 'No passport yet', why: 'Passport is needed for applications and visa.', fix: 'Apply on Passport Seva now; it can take weeks.' });
  return flags;
}

// ---------- SOP checker ----------
const GENERIC = ['since my childhood', 'since childhood', 'i have always been passionate', 'esteemed university', 'prestigious university', 'world-class', 'dream of studying', 'in today\'s world', 'ever since i was a child', 'reputed university', 'golden opportunity', 'it has always been my dream', 'last but not least'];
const COVERAGE = [
  ['Why this course', ['course', 'program', 'programme', 'modules', 'curriculum']],
  ['Why this university', ['university', 'faculty', 'professor', 'lab', 'campus']],
  ['Why this country', ['country', 'uk', 'canada', 'germany', 'australia', 'usa', 'ireland', 'new zealand', 'america', 'britain']],
  ['Academic background', ['degree', 'graduat', 'project', 'studied', 'subject', 'cgpa', 'semester']],
  ['Career goals', ['career', 'goal', 'future', 'plan', 'aspire', 'return to india', 'role']],
];
function shingles(text, n = 5) {
  const w = String(text).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const s = new Set(); for (let i = 0; i + n <= w.length; i++) s.add(w.slice(i, i + n).join(' ')); return s;
}
function sopCheck(body = '', target = '', others = []) {
  const text = String(body);
  const lower = text.toLowerCase();
  const words = text.split(/\s+/).filter(Boolean).length;
  const generic = GENERIC.filter((g) => lower.includes(g));
  const coverage = COVERAGE.map(([k, kws]) => ({ k, ok: kws.some((w) => lower.includes(w)) }));
  if (target) {
    const t = target.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 3);
    const named = t.some((x) => lower.includes(x));
    coverage.find((c) => c.k === 'Why this university').ok = coverage.find((c) => c.k === 'Why this university').ok && named;
  }
  const mine = shingles(text); let maxSim = 0;
  for (const o of others) { const s = shingles(o); if (!mine.size || !s.size) continue; let inter = 0; mine.forEach((x) => { if (s.has(x)) inter++; }); maxSim = Math.max(maxSim, inter / mine.size); }
  const originality = Math.round((1 - maxSim) * 100);
  const issues = [];
  if (words < 600) issues.push('Too short: most universities expect 800–1,000 words.');
  if (words > 1100) issues.push('Too long: keep it under about 1,000 words unless the university says otherwise.');
  if (generic.length) issues.push(`Generic phrases to rewrite: "${generic.join('", "')}"`);
  coverage.filter((c) => !c.ok).forEach((c) => issues.push(`Missing or weak: ${c.k}${c.k === 'Why this university' && target ? ` (name ${target} and something specific about it)` : ''}`));
  if (originality < 85) issues.push(`Looks similar to other SOPs (originality ${originality}%). Rewrite in your own words.`);
  return { words, generic, coverage, originality, issues, ok: issues.length === 0 };
}

function computeStage(ctx) {
  const { profile = {}, shortlistCount = 0, docs = [], sops = [], apps = [] } = ctx;
  const ps = profileScore(profile).score;
  if (ps < 60) return 1;
  if (!shortlistCount) return 2;
  if (!profile.english_test) return 3;
  if (docs.length < 5) return 4;
  if (!sops.some((s) => s.status !== 'draft' || s.body.length > 500)) return 5;
  if (!apps.length || apps.every((a) => a.status === 'Not started')) return 6;
  if (!apps.some((a) => /offer/i.test(a.status))) return 7;
  if (!apps.some((a) => /accepted|deposit/i.test(a.status))) return 8;
  return 9;
}

module.exports = { STAGES, profileScore, matchCourses, fundsCheck, documentChecks, profileFlags, sopCheck, computeStage, academicPercent, ieltsEquivalent, sameName };
