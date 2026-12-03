// Every sitemap URL must return 200 with a title, description, canonical, one h1,
// valid JSON-LD and no "undefined"/"NaN" leaks.
const assert = require('assert');
const { app, migrate } = require('../src/server');
const { pool } = require('../src/db');

(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const sm = await (await fetch(base + '/sitemap.xml')).text();
  const urls = [...sm.matchAll(/<loc>https:\/\/www\.flystudies\.com([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert(urls.length >= 140, 'sitemap has ' + urls.length + ' urls');
  assert.strictEqual(new Set(urls).size, urls.length, 'no duplicate urls');
  const kinds = {}; let checked = 0;
  for (const u of urls) {
    const r = await fetch(base + u); assert.strictEqual(r.status, 200, u);
    const h = await r.text();
    if (u === '/') continue; // the app's homepage is a static page
    const k = u.split('/')[1].replace(/-.*/, ''); kinds[k] = (kinds[k] || 0) + 1;
    assert(/<title>[^<]{20,}<\/title>/.test(h), 'title ' + u);
    assert(/<meta name="description" content="[^"]{60,}"/.test(h), 'description ' + u);
    assert(h.includes(`<link rel="canonical" href="https://www.flystudies.com${u}">`), 'canonical ' + u);
    assert.strictEqual((h.match(/<h1/g) || []).length, 1, 'one h1 ' + u);
    assert(!/\bundefined\b|\bNaN\b|\[object Object\]/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), 'no leaks ' + u);
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
    assert(h.length > 3000, 'enough content ' + u);
    checked++;
  }
  // a course page has Course + FAQ schema and real numbers
  const cu = urls.find((u) => u.startsWith('/course/'));
  const ch = await (await fetch(base + cu)).text();
  assert(ch.includes('"@type":"Course"') && ch.includes('"@type":"FAQPage"') && /₹[\d.]+ lakh/.test(ch));
  // 404s
  assert.strictEqual((await fetch(base + '/course/does-not-exist')).status, 404);
  assert.strictEqual((await fetch(base + '/study-in-mars')).status, 404);
  assert.strictEqual((await fetch(base + '/masters/engineering-in-new-zealand')).status, 404, 'no empty combo pages');
  // robots still points to sitemap and blocks private areas
  const rb = await (await fetch(base + '/robots.txt')).text(); assert(rb.includes('Sitemap: https://www.flystudies.com/sitemap.xml') && rb.includes('Disallow: /app'));
  console.log('ALL SEO CHECKS PASSED', checked, 'pages', JSON.stringify(kinds));
  srv.close(); await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
