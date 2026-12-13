// FlyStudies → Raise CRM (product "flystudies"). Read-only. See crmSync.js.
// Direct students and parents, consultants/counsellors with their workspace plan,
// and consultants' own clients (counted, but never put on our message lists).
const { all } = require('./db');
const { createCrmSync } = require('./crmSync');

async function collect() {
  const now = new Date();
  const rows = await all(`
    SELECT u.id, u.name, u.phone, u.email, u.role, u.workspace_id, u.created_at, u.wa_alerts,
           w.name AS ws_name, w.plan AS ws_plan, w.plan_until AS ws_until,
           pay.total_paise, pay.last_paid, p.updated_at AS profile_updated
    FROM users u
    LEFT JOIN workspaces w ON w.id = u.workspace_id
    LEFT JOIN profiles p ON p.user_id = u.id
    LEFT JOIN (SELECT user_id, SUM(amount_paise)::bigint AS total_paise, MAX(paid_at) AS last_paid
               FROM payments WHERE status = 'paid' GROUP BY user_id) pay ON pay.user_id = u.id
    WHERE u.role <> 'admin'`);
  const out = [];
  for (const u of rows) {
    const b2b = u.role === 'consultant' || u.role === 'counsellor';
    const client = !b2b && !!u.workspace_id; // a consultant's own client: counted, never messaged by us
    let status = 'lead';
    let plan = null;
    let expires = null;
    if (b2b) {
      plan = u.ws_plan || 'trial';
      expires = u.ws_until || null;
      status = plan === 'trial' ? 'trial' : expires && new Date(expires) < now ? 'expired' : 'paid';
    } else if (u.total_paise) {
      status = 'paid';
    }
    out.push({
      phone: u.phone,
      name: u.name,
      email: u.email,
      role: b2b ? 'consultant' : client ? 'consultant-client' : u.role,
      product: 'flystudies',
      status,
      plan,
      amount_inr: u.total_paise ? Number(u.total_paise) / 100 : null,
      expires_at: expires,
      last_active_at: u.last_paid || u.profile_updated || u.created_at,
      segment: b2b || client ? String(u.ws_name || '').slice(0, 60) || (b2b ? 'consultant' : 'client') : u.role,
      ...(client ? { consent_whatsapp: false } : {}),
      external_id: `user-${u.id}`,
      opted_out: u.wa_alerts === false
    });
  }
  return out;
}

module.exports = createCrmSync({ name: 'flystudies', collect });
