// Optional LLM layer. Works without a key (falls back to templates / rule answers).
const KEY = () => process.env.ANTHROPIC_API_KEY;
const MODEL = () => process.env.AI_MODEL || 'claude-haiku-5-5';

async function llm(system, user, maxTokens = 1400) {
  if (!KEY()) return null;
  const content = typeof user === 'string' ? user : user; // string or content blocks
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': KEY(), 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL(), max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }),
    });
    if (!r.ok) { console.error('LLM error', r.status, await r.text()); return null; }
    const j = await r.json();
    return (j.content || []).map((c) => c.text || '').join('').trim();
  } catch (e) { console.error('LLM fail', e.message); return null; }
}

function templateSop(a = {}, target = '') {
  const p = (x) => (x || '').trim();
  return [
    p(a.moment) && `${p(a.moment)}`,
    p(a.background) && `During my studies, ${p(a.background)}`,
    p(a.why_course) && `This is why I want to pursue this course. ${p(a.why_course)}`,
    (p(a.why_university) || target) && `I have chosen ${target || 'this university'} because ${p(a.why_university) || '[add something specific: a module, a professor, a lab or a project]'}.`,
    p(a.why_country) && `${p(a.why_country)}`,
    p(a.career) && `After the course, ${p(a.career)}`,
    'I am confident this course is the right next step, and I am ready to contribute and learn.',
  ].filter(Boolean).join('\n\n');
}

async function draftSop(answers, target, profile) {
  const sys = 'You help an Indian student write their own Statement of Purpose. Write ONLY from the facts they give; never invent achievements, grades, employers or numbers. Plain, specific, honest English, first person, 800–950 words, no clichés (no "since childhood", "esteemed", "dream"). Where a fact is missing, leave a bracketed note like [add: a module you like]. Output the SOP text only.';
  const user = `Target: ${target || 'not specified'}\nProfile: ${JSON.stringify({ qual: profile.highest_qual, field: profile.field, level: profile.target_level, work_years: profile.work_years, gap_years: profile.gap_years, gap_reason: profile.gap_reason })}\nStudent's answers:\n${Object.entries(answers || {}).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`;
  const out = await llm(sys, user, 1800);
  return { body: out || templateSop(answers, target), ai: !!out };
}

const FAQ = [
  [/part[- ]?time|work while|job/i, 'Most study visas allow limited part-time work during term and more during official holidays. The exact hours differ by country and change over time, so check the Visa centre rules for your country and confirm on the official immigration website.'],
  [/funds|bank|money|financ/i, 'Funds proof shows you can pay tuition and living costs. Open the Visa centre → Funds calculator: it uses your country\'s rule and tells you if you are short and how long money must stay in the account.'],
  [/sop|statement of purpose/i, 'Open SOP studio, answer the 6 questions in your own words, then press "Draft". The checker tells you what is missing, flags generic lines, and checks originality.'],
  [/ielts|pte|toefl|english/i, 'Most PG courses need IELTS 6.5 overall (or PTE/TOEFL equivalent). Add your score in your profile; the course finder hides courses you do not yet qualify for and shows the gap.'],
  [/gap/i, 'A study gap is fine if explained. Add the reason in your profile (job, preparation, family) and keep proof such as an experience letter. Mention it briefly in your SOP.'],
  [/next|what should i do|start/i, 'Your next step is shown on the dashboard\'s "Next action" card. It follows the 10 stages: profile → courses → test → documents → SOP → applications → offers → payments → visa → departure.'],
];

async function assistant(question, ctx) {
  const sys = 'You are FlyStudies, a careful study-abroad assistant for Indian students. Answer briefly (under 120 words) in simple English. Use the student context. Never promise admission or visa. For rules that change (visa, work hours, fees) say to confirm on the official website. If unsure, suggest talking to a counsellor.';
  const out = await llm(sys, `Student context: ${JSON.stringify(ctx).slice(0, 4000)}\n\nQuestion: ${question}`, 500);
  if (out) return { answer: out, ai: true };
  const hit = FAQ.find(([re]) => re.test(question));
  return { answer: hit ? hit[1] : 'I can help with courses, documents, SOP, funds and visa steps. For anything specific to your case, tap "Talk to counsellor" and a human will reply on WhatsApp.', ai: false };
}

// Read key fields from an uploaded document (image or PDF). Returns {} when AI is off or it fails.
async function readDocument(buffer, mime, docType) {
  if (!KEY() || !buffer) return { fields: {}, ai: false };
  const b64 = buffer.toString('base64');
  const block = mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } };
  const sys = 'You extract fields from Indian students\' documents for a study-abroad app. Reply with ONLY a JSON object, no prose. Use null when a field is not printed. Dates as YYYY-MM-DD. Copy names exactly as printed (do not correct spelling).';
  const ask = `Document type: ${docType}. Return JSON with keys: name, dob, number, issue_date, expiry_date, statement_date, amount (closing balance or sanctioned amount in INR, digits only), score (overall test score if any). Also "doc_type_guess" and "readable" (true/false).`;
  const out = await llm(sys, [block, { type: 'text', text: ask }], 600);
  if (!out) return { fields: {}, ai: false };
  try {
    const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    const fields = {}; ['name', 'dob', 'number', 'issue_date', 'expiry_date', 'statement_date', 'amount'].forEach((k) => { if (j[k] !== null && j[k] !== undefined && j[k] !== '') fields[k] = String(j[k]).replace(k === 'amount' ? /[^0-9]/g : /^$/, ''); });
    return { fields, ai: true, readable: j.readable !== false, guess: j.doc_type_guess || null, score: j.score || null };
  } catch { return { fields: {}, ai: true, readable: false }; }
}

async function scoreInterview(country, qa) {
  const sys = 'You are a strict but fair visa-interview coach for Indian students. Score each answer 0-10 for clarity, honesty, specifics (course, university, funding, career plan) and red flags (intent to settle, agent-driven, unclear funds). Reply ONLY JSON: {"score":0-100,"summary":"...","per":[{"q":"...","score":n,"notes":["..."]}]}. Notes short and practical.';
  const out = await llm(sys, `Country: ${country}\n` + qa.map((x, i) => `Q${i + 1}: ${x.q}\nA${i + 1}: ${x.a || '(no answer)'}`).join('\n\n'), 1500);
  if (!out) return null;
  try { const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); if (typeof j.score === 'number' && Array.isArray(j.per)) return j; } catch { /* fall back */ }
  return null;
}

module.exports = { draftSop, assistant, llm, readDocument, scoreInterview };
