const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL || 'postgres://postgres@localhost:5432/flystudies';
const pool = new Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

const q = (text, params) => pool.query(text, params);
const one = async (text, params) => (await pool.query(text, params)).rows[0] || null;
const all = async (text, params) => (await pool.query(text, params)).rows;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS workspaces (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  brand_color TEXT DEFAULT '#1D4ED8',
  plan TEXT DEFAULT 'trial',
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  email TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',          -- student | parent | consultant | counsellor | admin
  workspace_id INT REFERENCES workspaces(id) ON DELETE SET NULL,
  parent_of INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}',
  stage INT NOT NULL DEFAULT 1,
  counsellor_id INT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS courses (
  id SERIAL PRIMARY KEY,
  university TEXT NOT NULL,
  course TEXT NOT NULL,
  country TEXT NOT NULL,
  level TEXT NOT NULL,                 -- UG | PG | Diploma | PhD | MBBS
  field TEXT NOT NULL,
  tuition_inr INT,                     -- per year, INR
  living_inr INT,                      -- per year, INR
  duration_months INT,
  min_percent NUMERIC,                 -- minimum academic %
  ielts NUMERIC,
  intakes TEXT,
  deadline TEXT,
  post_study_work TEXT,
  scholarship TEXT,
  url TEXT,
  is_sample BOOLEAN DEFAULT false,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS shortlist (
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  course_id INT REFERENCES courses(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, course_id)
);
CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  fields JSONB NOT NULL DEFAULT '{}',   -- name, dob, number, issue_date, expiry_date, amount, statement_date
  file_name TEXT,
  mime TEXT,
  file BYTEA,
  status TEXT NOT NULL DEFAULT 'uploaded',   -- uploaded | verified | rejected
  review_note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sops (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'SOP',
  target TEXT,
  answers JSONB NOT NULL DEFAULT '{}',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',      -- draft | review | approved
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS applications (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  course_id INT REFERENCES courses(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not started',
  deadline DATE,
  fee_paid BOOLEAN DEFAULT false,
  portal_url TEXT,
  notes TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS country_rules (
  country TEXT PRIMARY KEY,
  visa_name TEXT,
  currency TEXT,
  living_per_month NUMERIC,      -- in local currency, used for funds proof
  living_months INT,
  fixed_funds NUMERIC,           -- e.g. blocked account / fixed yearly amount (local currency)
  inr_rate NUMERIC,              -- INR per 1 unit of local currency
  funds_hold_days INT,
  statement_max_age_days INT,
  checklist JSONB NOT NULL DEFAULT '[]',
  source_url TEXT,
  notes TEXT,
  verified_at DATE
);
CREATE TABLE IF NOT EXISTS visa_items (
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  country TEXT,
  item TEXT,
  done BOOLEAN DEFAULT false,
  PRIMARY KEY (user_id, country, item)
);
CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  workspace_id INT REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  interest TEXT,
  source TEXT DEFAULT 'website',
  score TEXT DEFAULT 'warm',
  status TEXT DEFAULT 'new',
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notes (
  id SERIAL PRIMARY KEY,
  student_id INT REFERENCES users(id) ON DELETE CASCADE,
  author_id INT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT,
  message TEXT NOT NULL,
  read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  workspace_id INT REFERENCES workspaces(id) ON DELETE SET NULL,
  product TEXT NOT NULL,
  amount_paise INT NOT NULL,
  order_id TEXT UNIQUE,
  payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'created',   -- created | paid | failed
  created_at TIMESTAMPTZ DEFAULT now(),
  paid_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS entitlements (
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  product TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, product)
);
CREATE TABLE IF NOT EXISTS otps (
  phone TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS interviews (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  country TEXT,
  answers JSONB NOT NULL DEFAULT '[]',
  score INT,
  feedback JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS usage (
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  n INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind)
);
CREATE TABLE IF NOT EXISTS alerts_log (
  key TEXT PRIMARY KEY,
  sent_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS offer JSONB NOT NULL DEFAULT '{}';
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS plan_until TIMESTAMPTZ;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS custom_domain TEXT UNIQUE;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS requested_domain TEXT;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS domain_dns JSONB;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS logo BYTEA;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS logo_mime TEXT;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tagline TEXT;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS contact_phone TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS wa_alerts BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
CREATE TABLE IF NOT EXISTS partners (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,              -- accommodation | loan | forex | insurance | flights | sim | other
  name TEXT NOT NULL,
  countries TEXT[] NOT NULL DEFAULT '{}',   -- empty = all countries
  description TEXT,
  url TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS partner_clicks (
  id SERIAL PRIMARY KEY,
  partner_id INT REFERENCES partners(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_courses_country ON courses(country);
CREATE INDEX IF NOT EXISTS idx_docs_user ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_users_ws ON users(workspace_id);
`;

async function migrate() {
  await pool.query(SCHEMA);
  const { seed } = require('./seed');
  await seed({ q, one });
}

module.exports = { pool, q, one, all, migrate };
