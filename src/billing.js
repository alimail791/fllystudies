// Razorpay payments. Prices are in paise. Works when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are set.
const crypto = require('crypto');

const PRODUCTS = {
  // Entry pack (Dec 2026): 5 more AI drafts — enough for one document. Once per student.
  sop_one: { name: 'One document (AI)', amount: 49900, who: 'student', grants: ['sop_one'] },
  sop: { name: 'SOP / LOR / Resume pack (AI)', amount: 199900, who: 'student', grants: ['sop'] },
  sop_expert: { name: 'SOP pack + expert review', amount: 399900, who: 'student', grants: ['sop', 'sop_expert'] },
  visa: { name: 'Visa pack', amount: 499900, who: 'student', grants: ['visa'] },
  journey: { name: 'Full journey (self-serve)', amount: 999900, who: 'student', grants: ['sop', 'visa', 'journey'] },
  journey_assisted: { name: 'Full journey with counsellor', amount: 2499900, who: 'student', grants: ['sop', 'sop_expert', 'visa', 'journey', 'assisted'] },
  plan_starter: { name: 'Consultant Starter (1 month)', amount: 149900, who: 'consultant', plan: 'starter' },
  plan_growth: { name: 'Consultant Growth (1 month)', amount: 499900, who: 'consultant', plan: 'growth' },
  plan_agency: { name: 'Consultant Agency (1 month)', amount: 1299900, who: 'consultant', plan: 'agency' },
};
const PLAN_LIMITS = { trial: 15, starter: 40, growth: 150, agency: 600, paused: 0 };
// What free users get before a pack is needed.
const FREE = { ai_drafts: 2, doc_reads: 3, interviews: 1 };
// Extra AI drafts the one-document pack (sop_one) adds on top of the free ones.
const ONE_DOC_DRAFTS = 5;

const keys = () => ({ id: process.env.RAZORPAY_KEY_ID, secret: process.env.RAZORPAY_KEY_SECRET, webhook: process.env.RAZORPAY_WEBHOOK_SECRET });
const enabled = () => !!(keys().id && keys().secret);

async function createOrder(amount, receipt, notes) {
  const k = keys();
  const r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${k.id}:${k.secret}`).toString('base64'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, currency: 'INR', receipt, notes }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.description) || 'Could not start payment');
  return j;
}

const safeEq = (a, b) => { const A = Buffer.from(String(a)); const B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); };
function verifyPayment(orderId, paymentId, signature) {
  const h = crypto.createHmac('sha256', keys().secret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEq(h, signature);
}
function verifyWebhook(rawBody, signature) {
  if (!keys().webhook) return false;
  const h = crypto.createHmac('sha256', keys().webhook).update(rawBody).digest('hex');
  return safeEq(h, signature);
}

module.exports = { PRODUCTS, PLAN_LIMITS, FREE, enabled, createOrder, verifyPayment, verifyWebhook, keyId: () => keys().id, ONE_DOC_DRAFTS };
