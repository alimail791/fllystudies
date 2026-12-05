// Applies a consultant's brand when the site is opened on their domain or with ?c=CODE.
// Markup hooks: [data-brand-name] text, [data-brand-logo] logo box, [data-hide-branded] hidden,
// a[data-brand-link] get &code=, inputs [name=workspace_code] prefilled.
window.FSApplyBrand = async (forceCode) => {
  const P = new URLSearchParams(location.search);
  const c = forceCode || P.get('c') || P.get('code') || sessionStorage.getItem('fs_code') || '';
  let brand = null;
  try { brand = (await (await fetch('/api/public/brand' + (c ? '?c=' + encodeURIComponent(c) : ''))).json()).brand; } catch { /* default */ }
  window.FS_BRAND = brand;
  if (!brand) return;
  sessionStorage.setItem('fs_code', brand.code);
  if (brand.color && /^#[0-9a-f]{6}$/i.test(brand.color)) {
    document.documentElement.style.setProperty('--blue', brand.color);
    document.documentElement.style.setProperty('--blue-d', brand.color);
  }
  document.querySelectorAll('[data-brand-name]').forEach((el) => { el.textContent = brand.name; });
  document.querySelectorAll('[data-brand-logo]').forEach((el) => {
    el.style.backgroundImage = 'none';
    if (brand.logo) { el.innerHTML = ''; const img = document.createElement('img'); img.src = brand.logo; img.alt = brand.name + ' logo'; img.style.cssText = 'width:100%;height:100%;object-fit:contain;border-radius:10px;background:#fff'; el.appendChild(img); }
    else { el.textContent = brand.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(); el.style.background = brand.color || ''; el.style.color = '#fff'; }
  });
  document.querySelectorAll('[data-brand-tagline]').forEach((el) => { if (brand.tagline) el.textContent = brand.tagline; });
  document.querySelectorAll('[data-powered]').forEach((el) => { el.hidden = false; });
  document.querySelectorAll('[data-hide-branded]').forEach((el) => { el.hidden = true; el.style.display = 'none'; });
  document.querySelectorAll('a[data-brand-link]').forEach((a) => { const u = new URL(a.href, location.origin); u.searchParams.set('code', brand.code); a.href = u.pathname + u.search + u.hash; });
  document.querySelectorAll('input[name=workspace_code]').forEach((i) => { i.value = brand.code; const w = i.closest('label'); if (w) w.hidden = true; });
  if (brand.phone) document.querySelectorAll('[data-brand-wa]').forEach((a) => { a.href = 'https://wa.me/91' + brand.phone + '?text=' + encodeURIComponent('Hi ' + brand.name + ', I want to study abroad.'); a.style.display = 'inline-flex'; });
  document.title = document.title.replace('FlyStudies', brand.name);
};
window.FSApplyBrand();
