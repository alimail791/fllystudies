# FlyStudies

AI one-stop study-abroad platform for Indian students and education consultants. Live at flystudies.com.

## What's in this version (MVP)
- **Website** (`/`): landing page, free course match, free funds-proof calculator, enquiry form, pricing.
- **Student app** (`/app`): profile + strength score, course finder with fit/admit chance/cost, shortlist (ambitious/moderate/safe), document vault with AI auto-correct (name/DOB mismatch, passport & test expiry, old bank statements, missing documents), SOP studio (draft + checker: coverage, generic phrases, originality), applications tracker with deadline warnings, visa checklist + funds proof + red-flag scan, assistant.
- **Consultant panel** (`/consultant`): dashboard, pipeline (10 stages), student 360, document/SOP review queue, leads, team & branding, student join code.
- **Admin** (`/admin`): consultant workspaces & plans, course database (add/edit/CSV import), country rules (verify against official sources), all leads.

## Environment variables
| Name | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `JWT_SECRET` | yes (prod) | Long random string for sessions |
| `ADMIN_PHONES` | yes | Comma-separated 10-digit mobiles that become admin on sign-up/sign-in |
| `NODE_ENV` | prod | `production` |
| `WHATSAPP_NUMBER` | optional | Shows the WhatsApp button on the website |
| `ANTHROPIC_API_KEY` | optional | Turns on AI SOP drafting and AI assistant answers (works without it using templates) |
| `AI_MODEL` | optional | Defaults to `claude-haiku-5-5` |

## Run locally
```
npm install
DATABASE_URL=postgres://... JWT_SECRET=dev ADMIN_PHONES=9xxxxxxxxx npm start
npm test   # end-to-end checks (drops and recreates the schema of the DB in DATABASE_URL!)
```

## Before going live
1. Admin → Country rules: check every value against the official source and tick "verified".
2. Admin → Courses: import the real course list (CSV), then delete the demo courses.

## Next phases
Payments (Razorpay), OTP login, OCR of uploads, WhatsApp alerts via Senda, offer comparison, parent view, mock visa interview, white-label domains.
