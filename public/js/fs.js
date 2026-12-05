// Shared helpers for every FlyStudies page.
const FS = {
  async api(path, opts = {}) {
    const o = { credentials: 'same-origin', headers: {}, ...opts };
    if (o.body && !(o.body instanceof FormData)) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
    const r = await fetch(path, o);
    let j = null; try { j = await r.json(); } catch { /* not json */ }
    if (r.status === 401 && !location.pathname.startsWith('/login') && !location.pathname.startsWith('/admin-login')) { location.href = location.pathname.startsWith('/admin') ? '/admin-login' : '/login?next=' + encodeURIComponent(location.pathname + location.hash); throw new Error('auth'); }
    if (r.status === 402 && j && j.upgrade) { FS.upgrade(j.error); const e = new Error(j.error); e.upgrade = true; throw e; }
    if (!r.ok) { const e = new Error((j && j.error) || 'Request failed'); FS.toast(e.message); throw e; }
    return j;
  },
  toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
  },
  esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  inr(n) { if (n === null || n === undefined || n === '') return '—'; const v = Number(n); if (v >= 100000) return '₹' + (v / 100000).toFixed(v >= 1000000 ? 1 : 2).replace(/\.0+$/, '') + ' L'; return '₹' + v.toLocaleString('en-IN'); },
  date(d) { return d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; },
  flag(f) {
    return `<div class="flag ${f.level}"><div class="row"><b>${FS.esc(f.title)}</b><span class="pill ${f.level === 'high' ? 'bad' : f.level === 'medium' ? 'warn' : ''}">${f.level === 'high' ? 'Fix now' : f.level === 'medium' ? 'Check' : 'Tip'}</span></div>
      <span class="why">${FS.esc(f.why)}</span>${f.fix ? `<span class="fix">How to fix: ${FS.esc(f.fix)}</span>` : ''}</div>`;
  },
  form(el) { const o = {}; new FormData(el).forEach((v, k) => { o[k] = v; }); return o; },
  async busy(btn, fn) { const t = btn.textContent; btn.disabled = true; btn.textContent = 'Please wait…'; try { return await fn(); } finally { btn.disabled = false; btn.textContent = t; } },
  upgrade(msg) {
    const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'alert');
    d.innerHTML = `${FS.esc(msg)} <a href="/app#plans" style="color:#FDBA74;font-weight:700;margin-left:6px">See packs</a>`;
    document.body.appendChild(d); setTimeout(() => d.remove(), 7000);
  },
  loadScript(src) { return new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); },
  // Opens Razorpay checkout for a product id; resolves true when paid and verified.
  async pay(product) {
    const o = await FS.api('/api/billing/order', { method: 'POST', body: { product } });
    await FS.loadScript('https://checkout.razorpay.com/v1/checkout.js');
    return new Promise((resolve) => {
      const rz = new window.Razorpay({ key: o.key_id, order_id: o.order_id, amount: o.amount, currency: 'INR', name: 'FlyStudies', description: o.name,
        prefill: { name: o.user.name, contact: '+91' + o.user.phone, email: o.user.email || '' }, theme: { color: '#1D4ED8' },
        handler: async (r) => { try { await FS.api('/api/billing/verify', { method: 'POST', body: { order_id: r.razorpay_order_id, payment_id: r.razorpay_payment_id, signature: r.razorpay_signature } }); FS.toast('Payment successful. Thank you!'); resolve(true); } catch { resolve(false); } },
        modal: { ondismiss: () => resolve(false) } });
      rz.open();
    });
  },
  async logout() { await fetch('/api/auth/logout', { method: 'POST' }); location.href = '/'; },
};
const COUNTRIES = ['United Kingdom', 'Canada', 'Germany', 'Australia', 'USA', 'Ireland', 'New Zealand'];
const FIELDS = ['Computer Science & Data', 'Business & Management', 'Engineering', 'Health & Medicine'];
const LEVELS = ['UG', 'PG', 'Diploma', 'PhD', 'MBBS'];
