// Email via Resend's HTTPS API (Railway blocks SMTP ports). No extra library needed.
// Env: RESEND_API_KEY, RESEND_FROM_EMAIL (a sender on a domain verified in Resend),
// SIGNUP_ALERT_EMAIL (owner inbox for new-registration alerts; default alimail791@gmail.com).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const enabled = () => !!process.env.RESEND_API_KEY;

async function send({ to, subject, html, replyTo }) {
  if (!enabled()) { console.log('[mail] RESEND_API_KEY not set; skipped:', subject); return false; }
  const text = html.replace(/<\/(p|div|tr|h\d|li)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim();
  const body = { from: process.env.RESEND_FROM_EMAIL || 'FlyStudies <noreply@yneet.in>', to: Array.isArray(to) ? to : [to], subject, html, text };
  if (replyTo) body.reply_to = replyTo;
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!r.ok) { console.error('[mail] failed', r.status, (await r.text()).slice(0, 300)); return false; }
    return true;
  } catch (e) { console.error('[mail] error', e.message); return false; }
}

const ownerEmail = () => (process.env.SIGNUP_ALERT_EMAIL || 'alimail791@gmail.com').split(',').map((s) => s.trim()).filter(Boolean);

// New registration alert to the owner.
async function signupAlert(u, { method = 'password', workspace = null, ip = '' } = {}) {
  const rows = [['Name', u.name], ['Role', u.role], ['Mobile', u.phone && !/^g/.test(u.phone) ? '+91 ' + u.phone : '—'], ['Email', u.email || '—'], ['Signed up with', method], ['Consultant workspace', workspace || '—'], ['Time (IST)', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })]];
  const wa = u.phone && /^\d{10}$/.test(u.phone) ? `<p><a href="https://wa.me/91${u.phone}?text=${encodeURIComponent(`Hi ${u.name}, welcome to FlyStudies! I'm Akbar. Which country and course are you planning for?`)}" style="background:#16A34A;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Say hi on WhatsApp</a></p>` : '';
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px"><h2 style="color:#0F1B2D;margin:0 0 6px">New FlyStudies registration ✈️</h2>
<table style="border-collapse:collapse;width:100%;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;color:#555">${esc(k)}</td><td style="padding:6px 10px;border-bottom:1px solid #eee"><b>${esc(v)}</b></td></tr>`).join('')}</table>
${wa}<p style="font-size:13px;color:#555">See all users in <a href="https://www.flystudies.com/admin">FlyStudies Admin</a>.</p></div>`;
  return send({ to: ownerEmail(), subject: `New FlyStudies ${u.role}: ${u.name}`, html, replyTo: u.email || undefined });
}

// New website enquiry (lead) alert to the owner.
async function leadAlert(l) {
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px"><h2 style="color:#0F1B2D;margin:0 0 6px">New FlyStudies enquiry</h2>
<p><b>${esc(l.name)}</b> · +91 ${esc(l.phone)}${l.email ? ' · ' + esc(l.email) : ''}</p><p>${esc(l.interest || 'General enquiry')} <span style="color:#888">(${esc(l.source || 'website')}, ${esc(l.score || '')})</span></p>
<p><a href="https://wa.me/91${esc(l.phone)}" style="background:#16A34A;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Reply on WhatsApp</a></p></div>`;
  return send({ to: ownerEmail(), subject: `New FlyStudies enquiry: ${l.name}`, html, replyTo: l.email || undefined });
}

module.exports = { send, enabled, signupAlert, leadAlert, esc };
