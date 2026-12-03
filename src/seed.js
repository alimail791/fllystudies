// Starter data. Every country rule ships UNVERIFIED (verified_at = null):
// the admin must check each against the official source before launch.
// Sample courses are flagged is_sample and should be replaced via Admin > Courses (CSV import).

const COMMON = ['Passport (valid for the whole course)', 'Offer / admission letter', 'Academic transcripts & certificates', 'English test score report', 'Statement of Purpose', 'Funds proof (bank statements / loan sanction)', 'Passport-size photos'];

const RULES = [
  { country: 'United Kingdom', visa_name: 'Student visa', currency: 'GBP', living_per_month: 1203, living_months: 9, fixed_funds: null, inr_rate: 112, funds_hold_days: 28, statement_max_age_days: 31,
    checklist: [...COMMON, 'CAS number from university', 'TB test certificate', 'ATAS certificate (only for some science courses)', 'Immigration Health Surcharge payment'],
    source_url: 'https://www.gov.uk/student-visa/money', notes: 'From 30 Nov 2026: 1,203 GBP/month outside London, 1,570 GBP/month in London (max 9 months). Funds must be held for 28 consecutive days. Confirm the current amounts on GOV.UK.' },
  { country: 'Canada', visa_name: 'Study permit', currency: 'CAD', living_per_month: null, living_months: null, fixed_funds: 23448, inr_rate: 62, funds_hold_days: 0, statement_max_age_days: 30,
    checklist: [...COMMON, 'Provincial Attestation Letter (PAL), if required', 'GIC certificate (if using GIC)', 'Medical exam (if required)', 'Biometrics'],
    source_url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html', notes: 'From 1 Sep 2026: CAD 23,448 living funds for a single applicant outside Quebec, plus first-year tuition and travel. Confirm the current amount on canada.ca.' },
  { country: 'Germany', visa_name: 'National student visa', currency: 'EUR', living_per_month: null, living_months: null, fixed_funds: 11904, inr_rate: 98, funds_hold_days: 0, statement_max_age_days: 30,
    checklist: [...COMMON, 'Blocked account confirmation', 'APS certificate', 'Health insurance', 'Motivation letter / CV (Europass)'],
    source_url: 'https://india.diplo.de', notes: 'Blocked account: EUR 11,904 per year (EUR 992 per month) for 2026. Confirm with the German Mission in India.' },
  { country: 'Australia', visa_name: 'Student visa (subclass 500)', currency: 'AUD', living_per_month: null, living_months: null, fixed_funds: 29710, inr_rate: 57, funds_hold_days: 0, statement_max_age_days: 30,
    checklist: [...COMMON, 'Confirmation of Enrolment (CoE)', 'Overseas Student Health Cover (OSHC)', 'Genuine Student (GS) statement', 'Health exam & biometrics'],
    source_url: 'https://immi.homeaffairs.gov.au', notes: 'Living cost amount is updated by Home Affairs. Confirm the current amount on the official website.' },
  { country: 'USA', visa_name: 'F-1 visa', currency: 'USD', living_per_month: null, living_months: null, fixed_funds: null, inr_rate: 86, funds_hold_days: 0, statement_max_age_days: 90,
    checklist: [...COMMON, 'Form I-20 from university', 'SEVIS fee receipt', 'DS-160 confirmation', 'Visa appointment letter'],
    source_url: 'https://travel.state.gov', notes: 'Funds required = amount shown on the I-20. Enter it in the funds calculator.' },
  { country: 'Ireland', visa_name: 'Study visa (Stamp 2)', currency: 'EUR', living_per_month: null, living_months: null, fixed_funds: 10000, inr_rate: 98, funds_hold_days: 180, statement_max_age_days: 30,
    checklist: [...COMMON, 'Tuition fee payment receipt', 'Private medical insurance'],
    source_url: 'https://www.irishimmigration.ie', notes: 'Verify current amounts on irishimmigration.ie.' },
  { country: 'New Zealand', visa_name: 'Fee paying student visa', currency: 'NZD', living_per_month: null, living_months: null, fixed_funds: 20000, inr_rate: 51, funds_hold_days: 0, statement_max_age_days: 30,
    checklist: [...COMMON, 'Medical & chest X-ray certificate', 'Insurance'],
    source_url: 'https://www.immigration.govt.nz', notes: 'Verify current amounts on immigration.govt.nz.' },
];

const SAMPLE_COURSES = [
  ['Sample University A', 'MSc Data Science', 'United Kingdom', 'PG', 'Computer Science & Data', 2600000, 1250000, 12, 60, 6.5, 'Sept, Jan', 'Rolling', '2 years (Graduate route)', 'Merit awards'],
  ['Sample University B', 'MSc Business Analytics', 'United Kingdom', 'PG', 'Business & Management', 2200000, 1100000, 12, 55, 6.5, 'Sept', 'Rolling', '2 years (Graduate route)', 'Early-bird discount'],
  ['Sample University C', 'MBA', 'United Kingdom', 'PG', 'Business & Management', 3000000, 1250000, 12, 60, 6.5, 'Sept, Jan', 'Rolling', '2 years (Graduate route)', ''],
  ['Sample College D', 'PG Diploma Data Analytics', 'Canada', 'Diploma', 'Computer Science & Data', 1100000, 1400000, 24, 55, 6.5, 'Sept, Jan, May', 'Varies', 'Up to 3 years (PGWP)', ''],
  ['Sample University E', 'MEng Software Engineering', 'Canada', 'PG', 'Engineering', 1800000, 1400000, 24, 65, 6.5, 'Sept', 'Jan', 'Up to 3 years (PGWP)', 'Entrance award'],
  ['Sample University F', 'MSc Computer Science', 'Germany', 'PG', 'Computer Science & Data', 50000, 1100000, 24, 65, 6.5, 'Oct, Apr', 'Varies', '18 months job search', 'DAAD (external)'],
  ['Sample University G', 'MSc Mechanical Engineering', 'Germany', 'PG', 'Engineering', 50000, 1100000, 24, 65, 6.5, 'Oct', 'Varies', '18 months job search', ''],
  ['Sample University H', 'Master of IT', 'Australia', 'PG', 'Computer Science & Data', 2400000, 1700000, 24, 60, 6.5, 'Feb, Jul', 'Rolling', '2–3 years', 'Merit scholarship'],
  ['Sample University I', 'Master of Public Health', 'Australia', 'PG', 'Health & Medicine', 2300000, 1700000, 24, 60, 7.0, 'Feb', 'Rolling', '2–3 years', ''],
  ['Sample University J', 'MS Computer Science', 'USA', 'PG', 'Computer Science & Data', 3500000, 1600000, 24, 65, 6.5, 'Fall, Spring', 'Varies', 'OPT 1 year (+2 STEM)', 'Assistantships'],
  ['Sample University K', 'BSc Nursing', 'Australia', 'UG', 'Health & Medicine', 2500000, 1700000, 36, 60, 7.0, 'Feb', 'Rolling', '2–3 years', ''],
  ['Sample University L', 'BBA', 'Canada', 'UG', 'Business & Management', 1700000, 1400000, 48, 60, 6.5, 'Sept', 'Feb', 'Up to 3 years (PGWP)', ''],
  ['Sample University M', 'MSc Finance', 'Ireland', 'PG', 'Business & Management', 1800000, 1100000, 12, 60, 6.5, 'Sept', 'Rolling', '2 years (Stamp 1G)', ''],
  ['Sample University N', 'MSc Artificial Intelligence', 'Ireland', 'PG', 'Computer Science & Data', 2000000, 1100000, 12, 60, 6.5, 'Sept', 'Rolling', '2 years (Stamp 1G)', ''],
];

async function seed({ q, one }) {
  for (const r of RULES) {
    await q(`INSERT INTO country_rules (country, visa_name, currency, living_per_month, living_months, fixed_funds, inr_rate, funds_hold_days, statement_max_age_days, checklist, source_url, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (country) DO NOTHING`,
      [r.country, r.visa_name, r.currency, r.living_per_month, r.living_months, r.fixed_funds, r.inr_rate, r.funds_hold_days, r.statement_max_age_days, JSON.stringify(r.checklist), r.source_url, r.notes]);
  }
  // Upgrade older seeded values (only rows an admin has not verified/edited).
  for (const r of RULES) {
    await q(`UPDATE country_rules SET living_per_month=$2, fixed_funds=$3, notes=$4
             WHERE country=$1 AND verified_at IS NULL AND (living_per_month IN (1171) OR fixed_funds IN (22895) OR (country='Germany' AND notes LIKE 'Blocked account amount is set yearly%'))`,
      [r.country, r.living_per_month, r.fixed_funds, r.notes]);
  }
  // Starter real course list: replaces demo courses once, only if no real courses exist yet.
  const real = await one('SELECT count(*)::int AS n FROM courses WHERE NOT is_sample');
  const loaded = await one("SELECT value FROM settings WHERE key='starter_courses_v1'");
  if (real.n === 0 && !loaded) {
    const { STARTER } = require('./starter-courses');
    const cols = Object.keys(STARTER[0]);
    for (const c of STARTER) await q(`INSERT INTO courses (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')})`, cols.map((k) => c[k]));
    await q('DELETE FROM courses WHERE is_sample');
    await q("INSERT INTO settings (key, value) VALUES ('starter_courses_v1', now()::text) ON CONFLICT DO NOTHING");
  }
  // Batch 2: add once, skipping any course that already exists (same university + course).
  if (!(await one("SELECT 1 FROM settings WHERE key='starter_courses_v2'"))) {
    const { STARTER_V2 } = require('./starter-courses');
    const cols = Object.keys(STARTER_V2[0]);
    for (const c of STARTER_V2) {
      if (await one('SELECT 1 FROM courses WHERE lower(university)=lower($1) AND lower(course)=lower($2)', [c.university, c.course])) continue;
      await q(`INSERT INTO courses (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')})`, cols.map((k) => c[k]));
    }
    await q("INSERT INTO settings (key, value) VALUES ('starter_courses_v2', now()::text) ON CONFLICT DO NOTHING");
  }
  const c = await one('SELECT count(*)::int AS n FROM courses');
  if (c.n === 0 && process.env.SEED_SAMPLE_COURSES === 'true') {
    for (const s of SAMPLE_COURSES) {
      await q(`INSERT INTO courses (university, course, country, level, field, tuition_inr, living_inr, duration_months, min_percent, ielts, intakes, deadline, post_study_work, scholarship, is_sample)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true)`, s);
    }
  }
}

module.exports = { seed, RULES };
