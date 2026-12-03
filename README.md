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
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | for payments | Razorpay API keys (Dashboard → Settings → API Keys) |
| `RAZORPAY_WEBHOOK_SECRET` | for payments | Webhook secret; webhook URL `https://www.flystudies.com/api/billing/webhook`, events `payment.captured`, `order.paid` |
| `WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN` | for WhatsApp | Meta WhatsApp Cloud API (permanent system-user token) |
| `WA_OTP_TEMPLATE` | optional | Approved AUTHENTICATION template name (default `flystudies_otp`) |
| `WA_ALERT_TEMPLATE` | optional | Approved UTILITY template with one body variable (default `flystudies_alert`) |
| `WA_TEMPLATE_LANG` | optional | Template language code (default `en`) |
| `RAILWAY_API_TOKEN` | optional | Lets Admin connect consultant domains on Railway automatically (otherwise add them in Railway by hand) |

## Run locally
```
npm install
DATABASE_URL=postgres://... JWT_SECRET=dev ADMIN_PHONES=9xxxxxxxxx npm start
npm test   # end-to-end checks (drops and recreates the schema of the DB in DATABASE_URL!)
```

## Before going live
1. Admin → Country rules: check every value against the official source and tick "verified".
2. Admin → Courses: import the real course list (CSV), then delete the demo courses.

## Modules (v2)
- Payments: student packs (SOP, SOP+expert, visa, full journey, assisted) and consultant monthly plans via Razorpay Checkout; verified by signature and webhook.
- Free limits: 2 AI drafts, 3 AI document reads, 1 mock interview (students of a consultant are covered by the consultant).
- WhatsApp: OTP sign-in; alerts for deadlines (7/3/1/0 days), offer acceptance, document/SOP reviews, stage changes, payments; new-lead alerts to consultants.
- AI document reading (needs ANTHROPIC_API_KEY), parent view (/parent), offer comparison, mock visa interview with voice input.
- Starter course list of real universities (src/starter-courses.js), loaded once.

## v3
- 102 real courses (two batches, each loaded once; admin edits survive restarts).
- White-label: consultant brand (logo, colour, tagline, WhatsApp) on their own domain or via `/?c=CODE`; sign-ups and leads there join that consultant.
- Application auto-fill helper (copy-ready answers + files), partner referral links with click tracking (`/go/:id`), pre-departure and arrival checklists.

## Next ideas
Own-domain white-label for consultants, university application auto-fill, accommodation partners, Senda campaigns.
