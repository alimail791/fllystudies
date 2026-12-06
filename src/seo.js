// Public, server-rendered SEO pages for www.flystudies.com, built from the course
// database and country rules (like YNeet's practice pages). Every page has real data,
// a canonical URL, schema.org JSON-LD, breadcrumbs and internal links.
const { all, one } = require('./db');
const C = require('./checks');

const SITE = (process.env.PUBLIC_URL || 'https://www.flystudies.com').replace(/\/$/, '');
const CACHE_MS = 60 * 60 * 1000;
const COUNTRY = {
  uk: { name: 'United Kingdom', short: 'UK' }, canada: { name: 'Canada', short: 'Canada' }, germany: { name: 'Germany', short: 'Germany' },
  australia: { name: 'Australia', short: 'Australia' }, ireland: { name: 'Ireland', short: 'Ireland' }, usa: { name: 'USA', short: 'USA' },
  'new-zealand': { name: 'New Zealand', short: 'New Zealand' },
};
const slugOfCountry = (name) => Object.keys(COUNTRY).find((k) => COUNTRY[k].name === name);
const FIELDS = {
  'computer-science-and-data': { name: 'Computer Science & Data', label: 'Computer Science, Data Science & AI' },
  'business-and-management': { name: 'Business & Management', label: 'Business, Management & Finance' },
  engineering: { name: 'Engineering', label: 'Engineering' },
  'health-and-medicine': { name: 'Health & Medicine', label: 'Public Health & Healthcare' },
};
const slugOfField = (name) => Object.keys(FIELDS).find((k) => FIELDS[k].name === name);
const slugify = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lakh = (n) => (n ? '₹' + (n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1') + ' lakh' : '—');
const courseSlug = (c) => slugify(`${c.course} ${c.university}`);
const uniSlug = (u) => slugify(u);

// ---------- data cache ----------
let cache = null;
async function data() {
  if (cache && Date.now() - cache.t < CACHE_MS) return cache;
  const courses = (await all('SELECT * FROM courses WHERE NOT is_sample ORDER BY country, university, course'))
    .map((c) => ({ ...c, slug: courseSlug(c), uslug: uniSlug(c.university), cslug: slugOfCountry(c.country), fslug: slugOfField(c.field), total: (c.tuition_inr || 0) + (c.living_inr || 0) }));
  const rules = Object.fromEntries((await all('SELECT * FROM country_rules')).map((r) => [r.country, r]));
  const bySlug = new Map(); courses.forEach((c) => { if (!bySlug.has(c.slug)) bySlug.set(c.slug, c); });
  cache = { t: Date.now(), courses, rules, bySlug };
  return cache;
}
function clearSeoCache() { cache = null; }

// ---------- layout ----------
function page({ title, desc, path, h1, crumbs = [], body, jsonld = [] }) {
  const url = SITE + path;
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ name: 'FlyStudies', path: '/' }, ...crumbs].map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path })) };
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><!-- Google Tag Manager --><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-5T7QXQTC');window.gtag=window.gtag||function(){dataLayer.push(arguments);};</script><!-- End Google Tag Manager --><script async src="https://www.googletagmanager.com/gtag/js?id=G-CGFKRX51XZ"></script><script>gtag('js',new Date());gtag('config','G-CGFKRX51XZ');</script><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:site_name" content="FlyStudies">
<meta name="theme-color" content="#0F1B2D"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta property="og:image" content="https://www.flystudies.com/img/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="https://www.flystudies.com/img/og.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/fs.css">
<style>.seo h2{font-size:24px;margin:28px 0 10px}.seo h3{font-size:18px;margin:18px 0 6px}.seo p,.seo li{color:#334155;font-size:16px;line-height:1.65}.seo ul{padding-left:20px;margin:6px 0}.crumb{font-size:13px;color:#4B5563}.crumb a{color:#4B5563}.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.kv div{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px 14px}.kv span{display:block;font-size:12px;color:#4B5563}.kv b{font-size:17px}.cta{background:#0F1B2D;color:#fff;border-radius:16px;padding:22px;display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;margin:26px 0}.cta p{color:#CBD5E1;margin:4px 0 0}.links a{display:inline-block;margin:0 10px 8px 0}</style>
${[bc, ...jsonld].map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('')}
</head><body><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-5T7QXQTC" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<header style="background:#fff;border-bottom:1px solid var(--line)"><div class="wrap row" style="min-height:64px">
<a href="/" style="display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink)"><span class="logo">FS</span><b class="h" style="font-size:20px">FlyStudies</b></a>
<nav aria-label="Main" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><a href="/courses" style="color:var(--ink);font-weight:600;font-size:14px;text-decoration:none">Courses</a><a href="/guides" style="color:var(--ink);font-weight:600;font-size:14px;text-decoration:none">Guides</a><a href="/blog" style="color:var(--ink);font-weight:600;font-size:14px;text-decoration:none">Blog</a><a class="btn sm" href="/login?mode=register">Start free</a></nav></div></header>
<main class="wrap seo" style="padding-top:20px;padding-bottom:40px;max-width:980px">
<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a>${crumbs.map((c, i) => ` › ${i === crumbs.length - 1 ? esc(c.name) : `<a href="${esc(c.path)}">${esc(c.name)}</a>`}`).join('')}</nav>
<h1 style="font-size:clamp(28px,4vw,40px);margin:12px 0 8px">${esc(h1 || title.replace(/ \| FlyStudies$/, ''))}</h1>
${body}
</main>
<footer style="background:var(--ink);color:#CBD5E1;padding:28px 0;font-size:14px"><div class="wrap stack" style="gap:10px">
<div class="links">${Object.entries(COUNTRY).map(([s, c]) => `<a style="color:#CBD5E1" href="/study-in-${s}">Study in ${esc(c.short)}</a>`).join('')}</div>
<div class="links">${Object.entries(COUNTRY).map(([s, c]) => `<a style="color:#CBD5E1" href="/visa-funds/${s}">${esc(c.short)} visa funds</a>`).join('')}<a style="color:#CBD5E1" href="/guides">All guides</a></div>
<div class="links"><a style="color:#CBD5E1" href="/blog">Blog</a><a style="color:#CBD5E1" href="/cheapest-countries-to-study-abroad-for-indian-students">Cheapest countries</a><a style="color:#CBD5E1" href="/compare">Compare countries</a><a style="color:#CBD5E1" href="/answers">Questions answered</a><a style="color:#CBD5E1" href="https://raiseacademy.in/portfolio" rel="noopener">A Raise Academy product</a></div>
<div class="links"><span>Our websites:</span><a style="color:#CBD5E1" href="https://www.yneet.in/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">YNeet</a><a style="color:#CBD5E1" href="https://raiseacademy.in/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">Raise Academy</a><a style="color:#CBD5E1" href="https://testmandi.in/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">TestMandi</a><a style="color:#CBD5E1" href="https://www.classcoach.in/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">ClassCoach</a><a style="color:#CBD5E1" href="https://vasulbook.com/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">VasulBook</a><a style="color:#CBD5E1" href="https://enikah.vasulbook.com/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">ENikah</a><a style="color:#CBD5E1" href="https://edeal.vasulbook.com/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">EDeal</a><a style="color:#CBD5E1" href="https://emart.vasulbook.com/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">EMart</a><a style="color:#CBD5E1" href="https://senda.vasulbook.com/?utm_source=flystudies&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">Senda</a></div>
<div class="links"><span>For NEET teachers &amp; YouTubers:</span><a style="color:#CBD5E1" href="https://partners.neetseries.in/?utm_source=flystudies&amp;utm_medium=footer" target="_blank" rel="noopener">Start your own NEET test series → NEET Series</a></div>
<div class="links"><a style="color:#CBD5E1" href="/terms">Terms</a><a style="color:#CBD5E1" href="/privacy">Privacy</a><a style="color:#CBD5E1" href="/refund-policy">Refunds &amp; cancellation</a><a style="color:#CBD5E1" href="/delivery-policy">Delivery</a><a style="color:#CBD5E1" href="/contact">Contact</a></div>
<span>© ${new Date().getFullYear()} FlyStudies · Fees and rules change; always confirm on the university and official government websites. We never promise admission or visa.</span></div></footer>
</body></html>`;
}
const cta = (text = 'Check your chances for this course', sub = 'Free course match, SOP checker, document mistake check and visa funds check.') =>
  `<div class="cta"><div><b style="font-size:20px">${esc(text)}</b><p>${esc(sub)}</p></div><a class="btn amber" href="/login?mode=register">Start free</a></div>`;
const faqLd = (qa) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (qa) => `<h2>Frequently asked questions</h2>${qa.map(([q, a]) => `<details class="card" style="margin-bottom:8px"><summary><b>${esc(q)}</b></summary><p style="margin-top:8px">${esc(a)}</p></details>`).join('')}`;
const courseTable = (list) => `<div class="tbl"><table><tr><th>Course</th><th>University</th><th>Tuition / year</th><th>Total / year*</th><th>IELTS</th></tr>
${list.map((c) => `<tr><td><a href="/course/${c.slug}">${esc(c.course)}</a></td><td><a href="/university/${c.uslug}">${esc(c.university)}</a></td><td>${lakh(c.tuition_inr)}</td><td>${lakh(c.total)}</td><td>${esc(c.ielts || '—')}</td></tr>`).join('')}</table></div>
<p class="small muted">*Tuition plus the living-cost amount used for the visa. Fees converted to rupees at approximate rates; confirm on the course page.</p>`;

function fundsFor(rule, tuitionInr) {
  if (!rule) return null;
  return C.fundsCheck(rule, { tuition_inr: tuitionInr || 0, available_inr: 0 });
}

// ---------- pages ----------
async function coursePage(slug) {
  const d = await data(); const c = d.bySlug.get(slug); if (!c) return null;
  const rule = d.rules[c.country]; const f = fundsFor(rule, c.tuition_inr);
  const cs = COUNTRY[c.cslug] || { short: c.country };
  const similar = d.courses.filter((x) => x.field === c.field && x.country === c.country && x.slug !== c.slug).sort((a, b) => Math.abs(a.total - c.total) - Math.abs(b.total - c.total)).slice(0, 6);
  const qa = [
    [`What is the fee for ${c.course} at ${c.university} for Indian students?`, `International tuition is about ${lakh(c.tuition_inr)} per year. With living costs used for the visa (about ${lakh(c.living_inr)}), plan for roughly ${lakh(c.total)} for the first year. Confirm the latest fee on the university's website.`],
    [`What IELTS score is needed for ${c.course} at ${c.university}?`, c.ielts ? `Usually IELTS ${c.ielts} overall or an accepted equivalent (PTE, TOEFL, Duolingo where allowed). Check sub-score rules on the course page.` : 'Check the English language requirement on the course page.'],
    [`How much bank balance is needed for the ${cs.short} student visa for this course?`, f ? `Using the ${c.country} visa rule in our database, about ${lakh(f.required_inr)} (tuition plus living costs)${f.hold_days ? `, held for ${f.hold_days} days` : ''}. Rules change, so confirm on the official website.` : 'Check the official visa website for the current amount.'],
    [`Can I work in ${cs.short} after ${c.course}?`, c.post_study_work ? `Post-study work: ${c.post_study_work}. Eligibility depends on the course and current rules.` : 'Check the current post-study work rules for this country.'],
  ];
  const ld = { '@context': 'https://schema.org', '@type': 'Course', name: c.course, description: `${c.course} at ${c.university}, ${c.country}: fees in INR, entry requirements, intakes and visa funds for Indian students.`,
    provider: { '@type': 'CollegeOrUniversity', name: c.university, ...(c.url ? { sameAs: c.url } : {}) },
    offers: c.tuition_inr ? [{ '@type': 'Offer', category: 'Tuition', price: c.tuition_inr, priceCurrency: 'INR' }] : undefined,
    hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'Onsite', location: c.country, ...(c.duration_months ? { courseWorkload: `P${c.duration_months}M` } : {}) } };
  const body = `<p style="font-size:18px">${esc(c.university)} · ${esc(c.country)} · ${esc(c.level === 'PG' ? 'Postgraduate' : c.level)} · ${esc(c.field)}</p>
<div class="kv" style="margin:16px 0">
<div><span>Tuition per year</span><b>${lakh(c.tuition_inr)}</b></div><div><span>Living (visa amount)</span><b>${lakh(c.living_inr)}</b></div>
<div><span>First-year total</span><b>${lakh(c.total)}</b></div><div><span>Duration</span><b>${c.duration_months ? c.duration_months + ' months' : '—'}</b></div>
<div><span>IELTS (overall)</span><b>${esc(c.ielts || '—')}</b></div><div><span>Typical entry marks</span><b>${c.min_percent ? c.min_percent + '%+' : '—'}</b></div>
<div><span>Intakes</span><b>${esc(c.intakes || '—')}</b></div><div><span>Post-study work</span><b>${esc(c.post_study_work || '—')}</b></div></div>
${c.scholarship ? `<p><b>Scholarships:</b> ${esc(c.scholarship)}</p>` : ''}
${cta()}
<h2>Is ${esc(c.course)} at ${esc(c.university)} right for you?</h2>
<p>This programme suits students with a background in ${esc(c.field.toLowerCase())} or a related subject who want an international ${c.level === 'PG' ? 'master\'s' : 'qualification'} in ${esc(c.country)}. Indian students usually need around ${c.min_percent ? c.min_percent + '%' : 'a good score'} in their previous degree (or the CGPA equivalent) and IELTS ${esc(c.ielts || '6.5')} overall, though each university decides case by case.</p>
<h2>Cost for Indian students</h2>
<p>Tuition is about <b>${lakh(c.tuition_inr)}</b> a year. Add living costs (we use the visa amount, about <b>${lakh(c.living_inr)}</b>), plus flights, visa fees and health cover. A realistic first-year budget is <b>${lakh(c.total)}</b> or more. Education loans and scholarships can reduce what you pay up front.</p>
${f ? `<h2>Visa funds you need to show</h2><p>For the ${esc(rule.visa_name || 'student visa')}, the ${esc(c.country)} rule in our database works out to about <b>${lakh(f.required_inr)}</b> (${esc(f.currency)} ${f.required_local.toLocaleString('en-IN')})${f.hold_days ? `, kept in your account for <b>${f.hold_days} consecutive days</b>` : ''}. <a href="/visa-funds/${c.cslug}">See the full ${esc(cs.short)} funds guide</a>.</p>` : ''}
<h2>Documents to prepare</h2><ul><li>Passport valid until well after the course ends</li><li>10th, 12th and degree marksheets and certificates (same name spelling on all)</li><li>English test score report</li><li>Statement of Purpose, CV and recommendation letters</li><li>Funds proof: bank statements and/or education loan letter</li></ul>
<p>FlyStudies checks these for name, date-of-birth and expiry mismatches before you apply.</p>
${faqHtml(qa)}
${similar.length ? `<h2>Similar courses in ${esc(cs.short)}</h2>${courseTable(similar)}` : ''}
<p class="links" style="margin-top:20px"><a href="/university/${c.uslug}">All ${esc(c.university)} courses</a><a href="/study-in-${c.cslug}">Study in ${esc(cs.short)}</a>${c.fslug ? `<a href="/masters/${c.fslug}-in-${c.cslug}">${esc(FIELDS[c.fslug].label)} in ${esc(cs.short)}</a>` : ''}${c.url ? `<a href="${esc(c.url)}" rel="nofollow noopener" target="_blank">Official course page</a>` : ''}</p>`;
  return page({ title: `${c.course} at ${c.university}: Fees in INR, IELTS, Intakes | FlyStudies`, desc: `${c.course} at ${c.university} (${c.country}) for Indian students: tuition ${lakh(c.tuition_inr)}/year, first-year total about ${lakh(c.total)}, IELTS ${c.ielts || '—'}, intakes ${c.intakes || '—'}, visa funds and documents.`,
    path: `/course/${c.slug}`, h1: `${c.course} at ${c.university}`, crumbs: [{ name: 'Courses', path: '/courses' }, { name: `Study in ${cs.short}`, path: `/study-in-${c.cslug}` }, { name: c.course, path: `/course/${c.slug}` }], body, jsonld: [ld, faqLd(qa)] });
}

async function universityPage(uslug) {
  const d = await data(); const list = d.courses.filter((c) => c.uslug === uslug); if (!list.length) return null;
  const u = list[0]; const cs = COUNTRY[u.cslug] || { short: u.country };
  const min = Math.min(...list.map((c) => c.tuition_inr || Infinity)); const max = Math.max(...list.map((c) => c.tuition_inr || 0));
  const qa = [[`What are the fees at ${u.university} for Indian students?`, `Tuition for the courses listed here ranges from about ${lakh(min)} to ${lakh(max)} per year, plus living costs. Fees vary by course; confirm on the university website.`],
    [`Which courses at ${u.university} can I apply to?`, `FlyStudies lists ${list.length} course${list.length === 1 ? '' : 's'} at ${u.university}, including ${list.slice(0, 3).map((c) => c.course).join(', ')}.`]];
  const body = `<p style="font-size:18px">${esc(u.country)} · ${list.length} course${list.length === 1 ? '' : 's'} for Indian students · tuition ${lakh(min)}${max !== min ? '–' + lakh(max) : ''} per year</p>
${courseTable(list)}${cta(`Check your admit chances at ${u.university}`)}
<h2>Applying to ${esc(u.university)} from India</h2><p>Shortlist 1–2 courses here alongside safer options elsewhere, prepare your SOP for each course separately, and keep your documents consistent. You'll usually need your degree transcripts, an English test score, an SOP, recommendation letters and funds proof for the ${esc(cs.short)} student visa.</p>
${faqHtml(qa)}<p class="links"><a href="/study-in-${u.cslug}">Study in ${esc(cs.short)}</a><a href="/visa-funds/${u.cslug}">${esc(cs.short)} visa funds</a></p>`;
  return page({ title: `${u.university} for Indian Students: Courses & Fees in INR | FlyStudies`, desc: `${list.length} courses at ${u.university} with tuition in rupees (${lakh(min)}–${lakh(max)}/year), IELTS, intakes and visa funds guidance for Indian students.`,
    path: `/university/${uslug}`, crumbs: [{ name: `Study in ${cs.short}`, path: `/study-in-${u.cslug}` }, { name: u.university, path: `/university/${uslug}` }], body, jsonld: [{ '@context': 'https://schema.org', '@type': 'CollegeOrUniversity', name: u.university, address: { '@type': 'PostalAddress', addressCountry: u.country } }, faqLd(qa)] });
}

async function countryPage(cslug) {
  const cs = COUNTRY[cslug]; if (!cs) return null;
  const d = await data(); const list = d.courses.filter((c) => c.cslug === cslug); const rule = d.rules[cs.name];
  const f = fundsFor(rule, 0);
  const avgT = list.length ? Math.round(list.reduce((t, c) => t + (c.tuition_inr || 0), 0) / list.length) : 0;
  const unis = [...new Set(list.map((c) => c.university))];
  const fields = Object.entries(FIELDS).filter(([, fl]) => list.some((c) => c.field === fl.name));
  const qa = [
    [`How much does it cost to study in ${cs.short} from India?`, list.length ? `For the courses on FlyStudies, tuition averages about ${lakh(avgT)} per year${f ? `, and the living-cost amount used for the visa is about ${lakh(f.required_inr)}` : ''}. Your total depends on the course, city and lifestyle.` : 'Costs depend on the course and city.'],
    [`How much bank balance is required for a ${cs.short} student visa?`, f ? `The living-cost part is about ${lakh(f.required_inr)} (${f.currency} ${f.required_local.toLocaleString('en-IN')}) under the rule in our database, plus your first-year tuition${f.hold_days ? `, held for ${f.hold_days} days` : ''}. Always confirm on the official website.` : 'Check the official immigration website.'],
    [`Which visa do Indian students need for ${cs.short}?`, rule ? `The ${rule.visa_name}. Apply after you receive your admission document from the university.` : 'A student visa for that country.'],
  ];
  const body = `<p style="font-size:18px">${list.length} courses at ${unis.length} universities · ${esc(rule ? rule.visa_name : 'Student visa')}</p>
${cta(`Plan your ${cs.short} study journey free`)}
<h2>Popular courses in ${esc(cs.short)}</h2>${list.length ? courseTable(list.slice(0, 40)) : '<p>Courses coming soon.</p>'}
${fields.length ? `<h2>By subject</h2><p class="links">${fields.map(([s, fl]) => `<a href="/masters/${s}-in-${cslug}">${esc(fl.label)} in ${esc(cs.short)}</a>`).join('')}</p>` : ''}
<h2>Universities</h2><p class="links">${unis.map((u) => `<a href="/university/${uniSlug(u)}">${esc(u)}</a>`).join('')}</p>
${rule ? `<h2>${esc(rule.visa_name)}: documents checklist</h2><ul>${(rule.checklist || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p><a href="/visa-funds/${cslug}">How much money you need to show →</a></p>` : ''}
${faqHtml(qa)}`;
  return page({ title: `Study in ${cs.short} from India: Courses, Fees in INR, Visa | FlyStudies`, desc: `Study in ${cs.short} for Indian students: ${list.length} courses with fees in rupees, universities, ${rule ? rule.visa_name + ' ' : ''}document checklist and visa funds.`,
    path: `/study-in-${cslug}`, crumbs: [{ name: `Study in ${cs.short}`, path: `/study-in-${cslug}` }], body, jsonld: [faqLd(qa)] });
}

async function fieldPage(fslug, cslug) {
  const fl = FIELDS[fslug]; const cs = COUNTRY[cslug]; if (!fl || !cs) return null;
  const d = await data(); const list = d.courses.filter((c) => c.field === fl.name && c.cslug === cslug).sort((a, b) => a.total - b.total);
  if (!list.length) return null;
  const cheapest = list[0];
  const qa = [[`Which is the most affordable ${fl.label} master's in ${cs.short} on FlyStudies?`, `${cheapest.course} at ${cheapest.university}, at about ${lakh(cheapest.tuition_inr)} tuition per year (first year about ${lakh(cheapest.total)} with living costs).`],
    [`What do I need to apply for ${fl.label} in ${cs.short}?`, 'A related bachelor\'s degree, an English test score (usually IELTS 6.5 overall or equivalent), a Statement of Purpose, a CV, recommendation letters and funds proof for the visa.']];
  const body = `<p style="font-size:18px">${list.length} courses · tuition from ${lakh(cheapest.tuition_inr)} per year · sorted by first-year cost</p>
${courseTable(list)}${cta(`Find your best-fit ${fl.label} course`)}
<h2>How to choose</h2><ul><li>Match the modules to the job you want; read each course page's module list.</li><li>Balance your list: 2 ambitious, 3 moderate and 2 safe options.</li><li>Compare the full first-year cost in rupees, not just tuition.</li><li>Check post-study work rules: ${esc(cheapest.post_study_work || 'see the country guide')}.</li></ul>
${faqHtml(qa)}<p class="links"><a href="/study-in-${cslug}">Study in ${esc(cs.short)}</a><a href="/visa-funds/${cslug}">${esc(cs.short)} visa funds</a></p>`;
  return page({ title: `Masters in ${fl.label} in ${cs.short} for Indian Students: Fees in INR | FlyStudies`, desc: `${list.length} master's courses in ${fl.label} in ${cs.short} with tuition in rupees (from ${lakh(cheapest.tuition_inr)}/year), IELTS and intakes for Indian students.`,
    path: `/masters/${fslug}-in-${cslug}`, crumbs: [{ name: `Study in ${cs.short}`, path: `/study-in-${cslug}` }, { name: `${fl.label}`, path: `/masters/${fslug}-in-${cslug}` }], body, jsonld: [faqLd(qa)] });
}

async function fundsPage(cslug) {
  const cs = COUNTRY[cslug]; if (!cs) return null;
  const d = await data(); const rule = d.rules[cs.name]; if (!rule) return null;
  const f = fundsFor(rule, 0); const rate = Number(rule.inr_rate) || 1;
  const sample = d.courses.filter((c) => c.cslug === cslug).sort((a, b) => a.tuition_inr - b.tuition_inr);
  const ex = sample[Math.floor(sample.length / 2)];
  const exF = ex ? fundsFor(rule, ex.tuition_inr) : null;
  const qa = [[`How much bank balance is required for a ${cs.short} student visa from India?`, `Living costs: about ${lakh(f.required_inr)} (${f.currency} ${f.required_local.toLocaleString('en-IN')}) under the rule in our database, plus unpaid first-year tuition${f.hold_days ? `. Funds should be held for ${f.hold_days} consecutive days` : ''}. Confirm on the official website before you apply.`],
    ['Can an education loan be used as funds proof?', 'In most countries a sanction letter from a recognised lender is accepted. Check the exact rules for your visa before relying on it.'],
    ['How old can my bank statement be?', `Our ${cs.short} rule uses a statement dated within ${rule.statement_max_age_days || 30} days of applying. Get a fresh statement just before you file.`]];
  const body = `<p style="font-size:18px">${esc(rule.visa_name)} · updated from FlyStudies' country rules${rule.verified_at ? ` (verified ${new Date(rule.verified_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})` : ''}</p>
<div class="kv" style="margin:16px 0"><div><span>Living costs to show</span><b>${f.currency} ${f.required_local.toLocaleString('en-IN')}</b></div><div><span>In rupees (approx.)</span><b>${lakh(f.required_inr)}</b></div>
${f.hold_days ? `<div><span>Hold funds for</span><b>${f.hold_days} days</b></div>` : ''}<div><span>Statement age</span><b>≤ ${rule.statement_max_age_days || 30} days</b></div></div>
${rule.notes ? `<p>${esc(rule.notes)}</p>` : ''}
${exF ? `<h2>Worked example</h2><p>For <a href="/course/${ex.slug}">${esc(ex.course)} at ${esc(ex.university)}</a> (tuition about ${lakh(ex.tuition_inr)}), you would show roughly <b>${lakh(exF.required_inr)}</b> in total: tuition not yet paid plus living costs. Paying part of the tuition before you apply usually reduces the amount you need to show.</p>` : ''}
<div class="cta"><div><b style="font-size:20px">Check your own funds in 30 seconds</b><p>Enter your tuition and savings. Free, no sign-up.</p></div><a class="btn amber" href="/#tools">Open funds calculator</a></div>
<h2>Common mistakes that cause refusals</h2><ul><li>Money not held for the full required period</li><li>Statement older than allowed, or missing the bank's seal/signature</li><li>Large unexplained deposits just before applying</li><li>Sponsor's relationship or income not documented</li><li>Loan letter that is only "in principle" where a sanction is required</li></ul>
<p>Exchange rate used: about ₹${rate} per ${esc(rule.currency)}. <a href="${esc(rule.source_url || '#')}" rel="nofollow noopener" target="_blank">Official source</a>.</p>
${faqHtml(qa)}`;
  return page({ title: `${cs.short} Student Visa Funds Required in INR (Bank Balance) | FlyStudies`, desc: `How much bank balance Indian students need for the ${rule.visa_name}: about ${lakh(f.required_inr)} for living costs plus tuition${f.hold_days ? `, held ${f.hold_days} days` : ''}. Worked example and common mistakes.`,
    path: `/visa-funds/${cslug}`, crumbs: [{ name: `Study in ${cs.short}`, path: `/study-in-${cslug}` }, { name: 'Visa funds', path: `/visa-funds/${cslug}` }], body, jsonld: [faqLd(qa)] });
}

async function coursesIndex() {
  const d = await data();
  const body = `<p style="font-size:18px">${d.courses.length} courses for Indian students with fees converted to rupees.</p>${cta('Get your personalised course match')}
${Object.entries(COUNTRY).map(([s, c]) => { const l = d.courses.filter((x) => x.cslug === s); return l.length ? `<h2><a href="/study-in-${s}">Study in ${esc(c.short)}</a> <span class="muted small">(${l.length})</span></h2>${courseTable(l)}` : ''; }).join('')}`;
  return page({ title: 'Study Abroad Courses for Indian Students: Fees in INR | FlyStudies', desc: `${d.courses.length} master's and graduate courses in the UK, Ireland, Canada, Germany, Australia and the USA with tuition in rupees, IELTS and intakes.`, path: '/courses', crumbs: [{ name: 'Courses', path: '/courses' }], body });
}

// ---------- guides (evergreen, data-backed where possible) ----------
const GUIDES = {
  'name-mismatch-affidavit-study-abroad': { title: 'Name Mismatch in Documents: How to Fix It Before You Apply Abroad', desc: 'Different name spellings on your passport and marksheets can delay admission or visa. How to spot mismatches and fix them with an affidavit or corrected certificate.',
    body: () => `<p>One of the most common problems in Indian students' files is a name written differently across documents: "Mohd" on a marksheet and "Mohammed" on the passport, a missing surname, or initials in one place and the full name in another. Universities may query it, and visa officers can treat inconsistencies as a risk.</p>
<h2>Check every document against your passport</h2><p>Your passport is the reference. Compare it with your 10th and 12th marksheets, degree certificate, transcripts, English test report, bank statements and any loan letter. Check spelling, order of names, and date of birth.</p>
<h2>How to fix a mismatch</h2><ul><li><b>Small differences</b> (short forms, initials, spacing): get a notarised "one and the same person" affidavit stating both versions refer to you.</li><li><b>Wrong spelling or date of birth</b> on a certificate: apply to the board or university for a corrected copy. Start early, as it can take weeks.</li><li><b>Passport is the wrong one</b>: re-issue the passport through Passport Seva so it matches your educational records.</li></ul>
<h2>Keep it consistent from now on</h2><p>Use exactly the passport spelling on every application form, your SOP, the English test booking and your bank or loan documents.</p>
<p>FlyStudies compares the names and dates on all your uploaded documents automatically and tells you which one differs.</p>` },
  'study-gap-explanation-letter': { title: 'Study Gap Explanation for Study Abroad: What to Write', desc: 'How Indian students can explain a study gap to universities and visa officers, what proof to attach, and mistakes to avoid.',
    body: () => `<p>A gap between your last qualification and your planned course is common and usually acceptable, as long as you explain it honestly and back it with evidence.</p>
<h2>Good reasons, with proof</h2><ul><li>Work experience: offer letter, experience letter, payslips</li><li>Competitive exam or English test preparation: coaching receipts, score reports</li><li>Health or family reasons: a brief note, with documents where appropriate</li><li>Skill courses or internships: certificates</li></ul>
<h2>How to write it</h2><p>Keep it short and factual: dates, what you did, what you learned and how it connects to the course you are applying for. Mention it briefly in your SOP too, so your story is consistent.</p>
<h2>What to avoid</h2><ul><li>Leaving the gap unexplained</li><li>Vague statements without dates</li><li>Claims you can't support with documents</li></ul>
<p>FlyStudies flags an unexplained gap in your profile and reminds you to add the reason before you apply.</p>` },
  'sop-mistakes-indian-students': { title: 'SOP Mistakes Indian Students Make (and How to Fix Them)', desc: 'The most common Statement of Purpose mistakes for study-abroad applications, with a simple structure to follow.',
    body: () => `<p>Your Statement of Purpose is often the only place a university hears your voice. Template-style SOPs are easy to spot and weaken strong profiles.</p>
<h2>Common mistakes</h2><ul><li>Opening lines like "since my childhood" or "it has always been my dream"</li><li>Praising the university in general terms ("esteemed", "world-class") instead of naming specific modules, labs or staff</li><li>No clear career goal or reason for choosing the country</li><li>Not explaining a gap or a change of field</li><li>Copying parts of samples found online</li><li>Ignoring the university's word limit</li></ul>
<h2>A simple structure</h2><ol><li>A real moment or project that led you to this field</li><li>What you studied or built so far, with specifics</li><li>Why this course: the skills you want to gain</li><li>Why this university: one or two specific reasons</li><li>Why this country</li><li>Your career plan after the course</li></ol>
<p>FlyStudies' SOP studio drafts from your own answers and checks coverage, generic phrases, length and originality.</p>` },
  'passport-validity-for-student-visa': { title: 'Passport Validity for Student Visa: How Long Should It Be Valid?', desc: 'Why your passport should be valid well beyond your course end date, and when to renew it before applying to study abroad.',
    body: () => `<p>Your passport must be valid for your travel and stay. As a safe rule, make sure it is valid until at least six months after your course ends, which avoids problems at visa stage and when extending your stay or switching to a post-study work visa.</p>
<h2>When to renew</h2><ul><li>If it expires during your course or soon after, renew before applying for the visa.</li><li>If your name or other details differ from your educational documents, fix this at renewal.</li></ul>
<h2>Timing</h2><p>Passport Seva timelines vary by location. Start early so the new passport is ready before you need it for the university's admission document and the visa.</p>
<p>FlyStudies checks your passport expiry against your intake and course length and warns you if it is too short.</p>` },
  'english-test-score-validity': { title: 'IELTS, PTE and TOEFL Score Validity for Study Abroad', desc: 'How long English test scores are usually valid, why they must be valid at your application and visa dates, and how to plan your test.',
    body: () => `<p>English test scores (IELTS, PTE Academic, TOEFL iBT) are generally treated as valid for two years from the test date. Universities and visa authorities usually need the score to be valid when they assess your application.</p>
<h2>Plan your test date</h2><ul><li>Take it early enough to apply before deadlines, and with time for a retake.</li><li>Check that it will still be valid when you apply for the visa.</li><li>Check sub-score (band) requirements, not just the overall score.</li></ul>
<h2>Which test?</h2><p>Most universities accept IELTS; many also accept PTE and TOEFL, and some accept Duolingo. Always check the course page and the visa rules for your country.</p>
<p>FlyStudies warns you if your score will expire before your intake.</p>` },
  'how-many-universities-to-apply': { title: 'How Many Universities Should I Apply To for Masters Abroad?', desc: 'A practical way for Indian students to build a balanced shortlist of ambitious, moderate and safe universities.',
    body: () => `<p>Most students apply to between five and eight courses. That is enough to get a few offers without spreading your time and application fees too thin.</p>
<h2>Balance your list</h2><ul><li><b>2 ambitious</b> options where your marks are at or slightly below the usual entry level</li><li><b>3 moderate</b> options where you clearly meet the requirements</li><li><b>2 safe</b> options where you comfortably exceed them</li></ul>
<h2>Compare the right things</h2><ul><li>Full first-year cost in rupees, not just tuition</li><li>Course modules versus the job you want</li><li>Post-study work options in that country</li><li>Intake dates and deadlines</li></ul>
<p>FlyStudies' shortlist labels each course ambitious, moderate or safe based on your profile, and <a href="/courses">the course list</a> shows costs in rupees.</p>` },
  'germany-blocked-account': { title: 'Germany Blocked Account for Indian Students', desc: 'What a German blocked account is, how much you need to deposit and how monthly payouts work, from FlyStudies\' country rules.',
    body: async () => { const d = await data(); const r = d.rules.Germany; const amt = r && r.fixed_funds ? Number(r.fixed_funds) : null;
      return `<p>To get a German national student visa, most students prove they can cover living costs by opening a blocked account (Sperrkonto) with an approved provider. You deposit a year's living costs up front, and a fixed amount is released to you each month after you arrive.</p>
<h2>How much</h2><p>${amt ? `The amount in FlyStudies' Germany rule is <b>€${amt.toLocaleString('en-IN')}</b> per year (about ${lakh(amt * (Number(r.inr_rate) || 98))}), released at about €${Math.round(amt / 12).toLocaleString('en-IN')} per month.` : 'The amount is set each year.'} Confirm the current figure with the German Mission in India before you transfer money.</p>
<h2>Steps</h2><ol><li>Choose an approved blocked-account provider and open the account online.</li><li>Transfer the full amount from India (education loan or family funds).</li><li>Download the confirmation and add it to your visa file.</li><li>After arrival, register your address and activate monthly payouts.</li></ol>
<p><a href="/visa-funds/germany">Germany visa funds</a> · <a href="/study-in-germany">Study in Germany</a></p>`; } },
  'uk-student-visa-28-day-rule': { title: 'UK Student Visa 28-Day Rule for Funds, Explained', desc: 'How the UK student visa funds rule works for Indian students: how much to show, the 28-day holding period and statement dates.',
    body: async () => { const d = await data(); const r = d.rules['United Kingdom']; const f = r && fundsFor(r, 0);
      return `<p>For a UK Student visa you usually have to show you can pay your course fees (any amount not yet paid) and living costs. The money must be held for a continuous period, the "28-day rule", ending within a set number of days before you apply.</p>
<h2>How much</h2><p>${f ? `FlyStudies' UK rule uses <b>£${Number(r.living_per_month).toLocaleString('en-IN')} per month</b> outside London for up to ${r.living_months} months, so about <b>£${f.required_local.toLocaleString('en-IN')}</b> (${lakh(f.required_inr)}) for living costs, plus unpaid tuition. ${esc(r.notes || '')}` : 'Check the current amount on GOV.UK.'}</p>
<h2>The 28 days</h2><ul><li>The full amount must stay in the account every day for 28 consecutive days.</li><li>If the balance drops below the required amount even for one day, the 28 days restart.</li><li>The last day of the 28 days should be within ${r ? r.statement_max_age_days : 31} days of your application.</li></ul>
<p><a href="/visa-funds/uk">UK visa funds calculator</a> · <a href="/study-in-uk">Study in the UK</a></p>`; } },
};

async function guidePage(slug) {
  const g = GUIDES[slug]; if (!g) return null;
  const body = (await g.body()) + cta('Let FlyStudies check your file for mistakes', 'Free: document checks, SOP checker, funds check and deadline reminders.') +
    `<h2>More guides</h2><p class="links">${Object.entries(GUIDES).filter(([s]) => s !== slug).map(([s, x]) => `<a href="/guides/${s}">${esc(x.title)}</a>`).join('<br>')}</p>`;
  return page({ title: `${g.title} | FlyStudies`, desc: g.desc, path: `/guides/${slug}`, h1: g.title, crumbs: [{ name: 'Guides', path: '/guides' }, { name: g.title, path: `/guides/${slug}` }], body,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.desc, publisher: { '@type': 'Organization', name: 'FlyStudies', url: SITE }, mainEntityOfPage: SITE + '/guides/' + slug }] });
}
function guidesIndex() {
  return page({ title: 'Study Abroad Guides for Indian Students | FlyStudies', desc: 'Practical guides: name mismatch affidavits, study gap letters, SOP mistakes, passport validity, English test validity, funds rules and more.', path: '/guides', crumbs: [{ name: 'Guides', path: '/guides' }],
    body: `<div class="stack">${Object.entries(GUIDES).map(([s, g]) => `<a class="card" style="text-decoration:none;color:inherit" href="/guides/${s}"><b>${esc(g.title)}</b><span class="muted small">${esc(g.desc)}</span></a>`).join('')}</div>${cta()}` });
}

// ---------- sitemap ----------
const extraUrls = []; // async () => ['/path', ...] from blog.js and answers.js
async function sitemap() {
  const d = await data(); const today = new Date().toISOString().slice(0, 10);
  const urls = ['/', '/courses', '/guides', '/terms', '/privacy', '/refund-policy', '/delivery-policy', '/contact', ...Object.keys(GUIDES).map((s) => '/guides/' + s)];
  Object.keys(COUNTRY).forEach((s) => { if (d.courses.some((c) => c.cslug === s) || d.rules[COUNTRY[s].name]) urls.push('/study-in-' + s); if (d.rules[COUNTRY[s].name]) urls.push('/visa-funds/' + s); });
  const combos = new Set(); d.courses.forEach((c) => { if (c.fslug && c.cslug) combos.add(`/masters/${c.fslug}-in-${c.cslug}`); });
  urls.push(...combos, ...new Set(d.courses.map((c) => '/university/' + c.uslug)), ...[...d.bySlug.keys()].map((k) => '/course/' + k));
  for (const fn of extraUrls) urls.push(...(await fn()));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...new Set(urls)].map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`;
}

function register(app, wrap) {
  const send = (res, html) => { if (!html) return res.status(404).send(page({ title: 'Page not found | FlyStudies', desc: 'Not found', path: '/404', crumbs: [], body: '<p>This page does not exist. Browse <a href="/courses">all courses</a> or <a href="/guides">guides</a>.</p>' })); res.setHeader('Cache-Control', 'public, max-age=1800'); res.type('html').send(html); };
  app.get('/sitemap.xml', wrap(async (req, res) => { res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600'); res.send(await sitemap()); }));
  app.get('/courses', wrap(async (req, res) => send(res, await coursesIndex())));
  app.get('/course/:slug', wrap(async (req, res) => send(res, await coursePage(req.params.slug))));
  app.get('/university/:slug', wrap(async (req, res) => send(res, await universityPage(req.params.slug))));
  app.get(/^\/study-in-([a-z-]+)$/, wrap(async (req, res) => send(res, await countryPage(req.params[0]))));
  app.get('/visa-funds/:country', wrap(async (req, res) => send(res, await fundsPage(req.params.country))));
  app.get(/^\/masters\/([a-z-]+)-in-([a-z-]+)$/, wrap(async (req, res) => {
    // field slugs contain "-and-", so split on the LAST "-in-<country>"
    const m = req.path.match(/^\/masters\/(.+)-in-([a-z-]+)$/);
    send(res, m ? await fieldPage(m[1], m[2]) : null);
  }));
  app.get('/guides', (req, res) => send(res, guidesIndex()));
  app.get('/guides/:slug', wrap(async (req, res) => send(res, await guidePage(req.params.slug))));
}

module.exports = { register, clearSeoCache, sitemap, page, extraUrls, data, cta, faqHtml, faqLd, esc, lakh, fundsFor, SITE, COUNTRY, FIELDS, _internal: { courseSlug, COUNTRY, FIELDS } };
