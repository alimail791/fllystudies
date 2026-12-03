// Policy pages required by Razorpay: Terms, Privacy, Refund & Cancellation, Delivery, Contact.
// Business details come from env vars so they can be corrected without a code change.
const { page } = require('./seo');

const biz = () => ({
  name: process.env.BUSINESS_NAME || 'Raise Academy',
  brand: 'FlyStudies',
  address: process.env.BUSINESS_ADDRESS || 'Muthapudupet, Avadi, Chennai, Tamil Nadu, India',
  city: process.env.BUSINESS_CITY || 'Chennai',
  email: process.env.CONTACT_EMAIL || '',
  phone: process.env.CONTACT_PHONE || process.env.WHATSAPP_NUMBER || '',
  updated: process.env.POLICY_DATE || '3 December 2026',
});
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const contactLine = (b) => [b.email && `email <a href="mailto:${esc(b.email)}">${esc(b.email)}</a>`, b.phone && `call or WhatsApp <a href="https://wa.me/91${esc(b.phone)}">+91 ${esc(b.phone)}</a>`].filter(Boolean).join(' or ');
const meta = (b) => `<p class="muted small">Last updated: ${esc(b.updated)}. ${esc(b.brand)} (www.flystudies.com) is operated by ${esc(b.name)}, ${esc(b.address)}.</p>`;

const PAGES = {
  terms: { title: 'Terms and Conditions', desc: 'Terms and conditions for using FlyStudies, the study-abroad platform for Indian students, parents and education consultants.',
    body: (b) => `${meta(b)}
<p>By creating an account or using www.flystudies.com ("FlyStudies", "we", "us"), you agree to these terms. If you do not agree, please do not use the service.</p>
<h2>1. The service</h2><p>FlyStudies provides software and guidance tools for students planning to study abroad: course matching, profile and document checks, SOP drafting and checking, application tracking, visa checklists, funds calculators, mock interviews, reminders, and optional human review. Education consultants can use FlyStudies to manage their students under their own brand.</p>
<h2>2. No guarantee of admission or visa</h2><p>Admission decisions are made only by universities, and visa decisions only by the relevant government. FlyStudies does not guarantee any admission, scholarship, visa, job or outcome. Fees, requirements and visa rules shown on FlyStudies are for guidance, may change, and must be confirmed on the official university and government websites before you act on them.</p>
<h2>3. Your account</h2><ul><li>You must give true and accurate information and keep your password and OTPs private.</li><li>You are responsible for activity under your account.</li><li>Users under 18 should use FlyStudies with a parent's or guardian's consent.</li></ul>
<h2>4. Your responsibilities</h2><ul><li>Documents you upload must be genuine and your own (or ones you are authorised to share). Uploading forged or altered documents is prohibited and may be reported.</li><li>Statements of Purpose and other writing must reflect your own experience. AI drafts are a starting point; you are responsible for the final content you submit.</li><li>You will not misuse the service, attempt to access other users' data, or disrupt the platform.</li></ul>
<h2>5. Consultants</h2><p>Consultants are independent businesses, not employees or agents of FlyStudies. A consultant is responsible for the advice and services they give their students and for having their students' consent to use their data. FlyStudies may suspend a consultant account for misuse.</p>
<h2>6. Payments</h2><p>Prices are shown in Indian Rupees on the website before you pay, and include applicable taxes unless stated otherwise. Payments are processed securely by Razorpay; we do not store your card or bank details. Refunds are covered by our <a href="/refund-policy">Refund and Cancellation Policy</a>, and how paid services are provided by our <a href="/delivery-policy">Delivery Policy</a>.</p>
<h2>7. Partner links</h2><p>FlyStudies may show third-party services (such as education loans, accommodation, forex or insurance) and may receive a referral fee. Your dealings with those providers are between you and them; please read their terms before you buy.</p>
<h2>8. Intellectual property</h2><p>The FlyStudies platform, design and content belong to us. Content you create (such as your SOP) remains yours; you give us permission to store and process it to provide the service.</p>
<h2>9. Limitation of liability</h2><p>FlyStudies is provided on an "as is" basis. To the extent permitted by law, we are not liable for indirect or consequential losses, or for decisions made by universities, governments, lenders or other third parties. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.</p>
<h2>10. Suspension and termination</h2><p>You may stop using FlyStudies at any time. We may suspend or close accounts that break these terms.</p>
<h2>11. Changes</h2><p>We may update these terms. The date at the top shows the latest version; continued use means you accept the updated terms.</p>
<h2>12. Governing law</h2><p>These terms are governed by the laws of India. Courts in ${esc(b.city)}, Tamil Nadu have jurisdiction over any dispute.</p>
<h2>13. Contact</h2><p>Questions about these terms: ${contactLine(b) || 'see our <a href="/contact">Contact page</a>'}.</p>` },

  privacy: { title: 'Privacy Policy', desc: 'How FlyStudies collects, uses, shares and protects personal data of students, parents and consultants.',
    body: (b) => `${meta(b)}
<p>This policy explains what personal data FlyStudies collects, why, and the choices you have. We process personal data in line with applicable Indian law, including the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023.</p>
<h2>1. Data we collect</h2><ul><li><b>Account details:</b> name, mobile number, email (optional), password (stored only as a secure hash).</li><li><b>Profile:</b> education, scores, test results, study plans, budget, countries of interest, parent's mobile (if you add it).</li><li><b>Documents you upload:</b> such as passport, marksheets, test reports, bank or loan letters, and the details you enter from them.</li><li><b>Content you create:</b> SOPs, applications, offers, interview answers, notes.</li><li><b>Payments:</b> order and payment IDs and status from Razorpay. We do not receive or store card, UPI PIN or bank login details.</li><li><b>Technical data:</b> basic logs (IP address, device and browser) for security and troubleshooting, and essential cookies to keep you signed in.</li></ul>
<h2>2. How we use it</h2><ul><li>To provide the service: course matching, document and SOP checks, reminders and tracking.</li><li>To send service messages by WhatsApp, SMS or email (OTP codes, deadline and document alerts). You can switch WhatsApp alerts off in your profile.</li><li>To process payments and prevent fraud.</li><li>To improve FlyStudies using aggregated or de-identified data.</li></ul>
<h2>3. Who can see your data</h2><ul><li><b>You.</b></li><li><b>Your consultant</b>, if you joined using a consultant's code or website, so they can guide you.</li><li><b>Your parent</b>, if you add their mobile number: a read-only summary of your progress.</li><li><b>Service providers</b> that run FlyStudies for us: hosting and database (Railway), payments (Razorpay), WhatsApp messaging (Meta), and AI processing (Anthropic) when AI features such as document reading or SOP drafting are used. They may only use the data to provide their service to us.</li><li><b>Authorities</b>, when required by law.</li></ul>
<p>We do not sell your personal data. We share data with a university, lender or other partner only when you choose to apply or click through to them.</p>
<h2>4. How long we keep it</h2><p>We keep your data while your account is active. You can delete individual documents at any time. If you ask us to delete your account, we will delete or anonymise your personal data within 30 days, except where the law requires us to keep records (such as payment records).</p>
<h2>5. Security</h2><p>Data is sent over HTTPS, passwords are hashed, and documents can only be opened by you, your linked consultant and FlyStudies administrators. No system is completely secure, so please keep your login details private.</p>
<h2>6. Your rights</h2><p>You can access and correct your data in the app, withdraw consent for optional processing, and ask us to delete your account. To make a request or a complaint (grievance), ${contactLine(b) || 'see our <a href="/contact">Contact page</a>'}. We aim to respond within 7 working days.</p>
<h2>7. Children</h2><p>Students under 18 should use FlyStudies with the consent and involvement of a parent or guardian.</p>
<h2>8. Changes</h2><p>We may update this policy; the date at the top shows the latest version.</p>` },

  'refund-policy': { title: 'Refund and Cancellation Policy', desc: 'Refunds and cancellations for FlyStudies student packs and consultant plans.',
    body: (b) => `${meta(b)}
<p>FlyStudies sells digital services. This policy explains when you can cancel and get a refund.</p>
<h2>1. Student packs</h2><p>(SOP / LOR / Resume pack, SOP pack with expert review, Visa pack, Full journey packs)</p><ul>
<li><b>Within 7 days of payment, if you have not used the paid features</b> (no AI drafts, document reads or mock interviews beyond the free limit, and no expert review started): full refund.</li>
<li><b>Expert review:</b> once an expert has started reviewing your SOP, the review part is not refundable.</li>
<li><b>Full journey with counsellor:</b> refundable in full within 7 days if no counselling session has taken place; after that, we may refund the unused part at our discretion.</li>
<li>Packs do not expire, so you can use them across intakes.</li></ul>
<h2>2. Consultant plans</h2><ul><li>Plans are paid one month at a time and do not renew automatically.</li><li>You can stop at any time by not paying for the next month; your account stays available until the paid period ends.</li><li>The current month is not refundable once the plan has been used, except where the service was unavailable for a significant period because of our fault.</li></ul>
<h2>3. Payment failures and duplicate charges</h2><p>If money was debited but your pack or plan was not activated, or you were charged twice, we will activate the service or refund the extra amount in full.</p>
<h2>4. How to request</h2><p>${contactLine(b) ? contactLine(b)[0].toUpperCase() + contactLine(b).slice(1) : 'Contact us'} with your registered mobile number and the payment ID (shown in your Razorpay receipt). We reply within 2 working days.</p>
<h2>5. Refund timeline</h2><p>Approved refunds are processed within 5–7 working days to the original payment method (card, UPI or bank account). Your bank may take a few more days to show the credit.</p>
<h2>6. Third-party fees</h2><p>University application fees, visa fees, test fees, tuition deposits and partner services (loans, accommodation, forex, insurance) are paid to those organisations, not to FlyStudies, and follow their own refund rules.</p>` },

  'delivery-policy': { title: 'Delivery Policy', desc: 'How FlyStudies delivers its digital services after payment. No physical goods are shipped.',
    body: (b) => `${meta(b)}
<p>FlyStudies provides digital services only. We do not ship any physical products.</p>
<h2>1. Activation</h2><ul><li>Packs and plans are activated in your FlyStudies account immediately after successful payment, and you get a confirmation in the app (and on WhatsApp if alerts are on).</li><li>If activation takes longer than 1 hour, contact us and we will activate it manually.</li></ul>
<h2>2. Service timelines</h2><ul><li><b>AI tools</b> (SOP drafts and checks, document reading, mock interviews, funds and visa checks): available instantly, 24×7.</li><li><b>Expert SOP review:</b> completed within 3 working days of you sending your SOP for review.</li><li><b>Counsellor support</b> (Full journey with counsellor): first contact within 2 working days on WhatsApp or phone.</li><li><b>Consultant plans:</b> active for 30 days from payment.</li></ul>
<h2>3. Access</h2><p>All services are delivered at www.flystudies.com (or your consultant's branded site) using your registered mobile number. Contact: ${contactLine(b) || 'see our <a href="/contact">Contact page</a>'}.</p>` },

  contact: { title: 'Contact Us', desc: 'Contact FlyStudies for help with your study-abroad journey, payments, refunds or consultant plans.',
    body: (b) => `<p>We're happy to help with your account, payments, refunds or consultant plans.</p>
<div class="kv" style="margin:16px 0">
<div><span>Business</span><b>${esc(b.brand)}, operated by ${esc(b.name)}</b></div>
<div><span>Address</span><b>${esc(b.address)}</b></div>
${b.phone ? `<div><span>Phone / WhatsApp</span><b><a href="https://wa.me/91${esc(b.phone)}">+91 ${esc(b.phone)}</a></b></div>` : ''}
${b.email ? `<div><span>Email</span><b><a href="mailto:${esc(b.email)}">${esc(b.email)}</a></b></div>` : ''}
<div><span>Hours</span><b>Mon–Sat, 10 am – 7 pm IST</b></div></div>
<p>For refunds, include your registered mobile number and the Razorpay payment ID. See our <a href="/refund-policy">Refund and Cancellation Policy</a>.</p>` },
};

function register(app) {
  for (const [slug, p] of Object.entries(PAGES)) {
    app.get('/' + slug, (req, res) => {
      const b = biz();
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.type('html').send(page({ title: `${p.title} | FlyStudies`, desc: p.desc, path: '/' + slug, h1: p.title, crumbs: [{ name: p.title, path: '/' + slug }], body: p.body(b) }));
    });
  }
}
module.exports = { register, LEGAL_SLUGS: Object.keys(PAGES) };
