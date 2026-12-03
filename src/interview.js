// Mock visa interview: question banks + rule-based scoring (AI scoring used when a key is set).
const QUESTIONS = {
  'United Kingdom': ['Why did you choose this course?', 'Why this university and not one in India?', 'How will you fund your studies and living costs?', 'What did you study before, and how does it connect to this course?', 'What will you do after you finish the course?', 'Tell me about your accommodation plans.'],
  USA: ['Why do you want to study in the United States?', 'Why did you choose this university?', 'Who is sponsoring your education, and what do they do?', 'What are your plans after graduation?', 'Do you have relatives in the US?', 'What other universities did you apply to?'],
  Canada: ['Why did you choose Canada and this program?', 'How does this program connect to your previous studies or work?', 'How will you pay your tuition and living costs?', 'What are your career plans after the program?', 'What ties do you have to India?'],
  Australia: ['Why did you choose this course and provider?', 'What do you know about the course structure and location?', 'How will this course help your career in India?', 'How will you support yourself financially?', 'Explain any gap in your studies.'],
  Germany: ['Why Germany and why this university?', 'Describe the course modules you are most interested in.', 'How are you financing your studies? (blocked account)', 'Do you speak any German? How will you manage daily life?', 'What will you do after graduation?'],
  default: ['Why did you choose this course and country?', 'How will you fund your studies?', 'What are your plans after the course?', 'How does this course connect to your past studies?', 'Why this university?'],
};
const RED = [
  [/settle|permanent(ly)? stay|never come back|green card|pr (after|visa)/i, 'Sounds like you plan to settle abroad. Focus on study and career goals instead.'],
  [/my agent|consultant (told|said|chose)|don'?t know|not sure|no idea/i, 'Sounds unprepared or agent-driven. Show your own reasons.'],
  [/earn (money|a lot)|work (full|more) time|send money home/i, 'Focus on study, not earning money.'],
  [/loan shark|borrowed from friends|someone will (give|lend)/i, 'Funding sounds unclear. Name sponsors and documents.'],
];
const GOOD = [
  [/module|curriculum|subject|lab|professor|faculty|research/i, 'Mentions specific course details'],
  [/fund|loan|sponsor|father|mother|parents|savings|scholarship|bank|blocked account|gic/i, 'Explains funding'],
  [/return|india|career|job|role|company|industry/i, 'Clear career plan'],
  [/b\.?tech|degree|bachelor|graduat|project|intern|experience|worked/i, 'Links to background'],
];

function questions(country) { return QUESTIONS[country] || QUESTIONS.default; }

function scoreAnswers(qs, answers) {
  const per = qs.map((qq, i) => {
    const a = String(answers[i] || '').trim(); const words = a.split(/\s+/).filter(Boolean).length;
    let s = 0; const notes = [];
    if (!a) return { q: qq, score: 0, notes: ['No answer'] };
    const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (answers.slice(0, i).some((prev) => norm(prev) === norm(a))) return { q: qq, score: 1, notes: ['Same answer as an earlier question. Answer this question specifically.'] };
    s += words >= 25 ? 4 : words >= 12 ? 3 : 1;
    if (words < 12) notes.push('Too short: answer in 2–4 clear sentences.');
    if (words > 120) { s -= 1; notes.push('Too long: keep it focused.'); }
    GOOD.forEach(([re, label]) => { if (re.test(a)) { s += 1.5; notes.push('✓ ' + label); } });
    RED.forEach(([re, tip]) => { if (re.test(a)) { s -= 3; notes.push('! ' + tip); } });
    return { q: qq, score: Math.max(0, Math.min(10, Math.round(s))), notes };
  });
  const total = Math.round((per.reduce((t, p) => t + p.score, 0) / (qs.length * 10)) * 100);
  return { score: total, per, summary: total >= 75 ? 'Strong. Practise saying it aloud with confidence.' : total >= 50 ? 'Fair. Add specifics: modules, funding documents, a clear career plan.' : 'Needs work. Prepare clear, honest answers with specifics.' };
}

module.exports = { questions, scoreAnswers };
