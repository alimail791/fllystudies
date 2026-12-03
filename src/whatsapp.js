// WhatsApp Business (Meta Cloud API) sender. Works only when configured; otherwise logs and returns false.
// Business-initiated messages need APPROVED templates in Meta Business Manager:
//   WA_OTP_TEMPLATE   – category AUTHENTICATION (body {{1}} = code, with a "copy code" button)
//   WA_ALERT_TEMPLATE – category UTILITY, body e.g. "FlyStudies update: {{1}}"
const { q, one } = require('./db');

const cfg = () => ({
  id: process.env.WA_PHONE_NUMBER_ID,
  token: process.env.WA_ACCESS_TOKEN,
  otpTpl: process.env.WA_OTP_TEMPLATE || 'flystudies_otp',
  alertTpl: process.env.WA_ALERT_TEMPLATE || 'flystudies_alert',
  lang: process.env.WA_TEMPLATE_LANG || 'en',
});
const enabled = () => !!(cfg().id && cfg().token);
const to91 = (p) => '91' + String(p).replace(/\D/g, '').slice(-10);

async function send(payload) {
  const c = cfg();
  if (!enabled()) { console.log('[wa disabled]', JSON.stringify(payload).slice(0, 200)); return false; }
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${c.id}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
    });
    if (!r.ok) { console.error('[wa error]', r.status, (await r.text()).slice(0, 300)); return false; }
    return true;
  } catch (e) { console.error('[wa fail]', e.message); return false; }
}

function sendOtp(phone, code) {
  const c = cfg();
  return send({ to: to91(phone), type: 'template', template: { name: c.otpTpl, language: { code: c.lang }, components: [
    { type: 'body', parameters: [{ type: 'text', text: code }] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
  ] } });
}

function sendAlert(phone, text) {
  const c = cfg();
  const clean = String(text).replace(/\s+/g, ' ').slice(0, 900);
  return send({ to: to91(phone), type: 'template', template: { name: c.alertTpl, language: { code: c.lang }, components: [
    { type: 'body', parameters: [{ type: 'text', text: clean }] },
  ] } });
}

// In-app notification + WhatsApp (if the user allows it). Also copies to a linked parent when asked.
async function notify(userId, kind, message, { toParent = false } = {}) {
  await q('INSERT INTO notifications (user_id, kind, message) VALUES ($1,$2,$3)', [userId, kind, message]);
  const u = await one('SELECT u.phone, u.wa_alerts, p.data->>\'parent_phone\' AS parent_phone FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1', [userId]);
  if (!u) return;
  if (u.wa_alerts) await sendAlert(u.phone, message);
  if (toParent && u.parent_phone) {
    const parent = await one("SELECT id, wa_alerts FROM users WHERE phone=$1 AND role='parent'", [String(u.parent_phone).replace(/\D/g, '').slice(-10)]);
    if (parent) {
      await q('INSERT INTO notifications (user_id, kind, message) VALUES ($1,$2,$3)', [parent.id, kind, message]);
      if (parent.wa_alerts) await sendAlert(String(u.parent_phone), message);
    }
  }
}

// Send once per key (dedupe for scheduled reminders).
async function once(key, fn) {
  const r = await q('INSERT INTO alerts_log (key) VALUES ($1) ON CONFLICT DO NOTHING', [key]);
  if (r.rowCount) await fn();
}

module.exports = { enabled, sendOtp, sendAlert, notify, once };
