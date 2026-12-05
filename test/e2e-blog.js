// Blog: first tick publishes 2, weekly slot logic, pages/RSS/IndexNow key, answer + compare pages, llms.txt.
const assert = require('assert');
const { app, migrate, blogTick } = require('../src/server');
const { pool } = require('../src/db');
const BLOG = require('../src/blog');

(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const get = async (p) => { const r = await fetch(base + p, { redirect: 'manual' }); return { s: r.status, t: await r.text(), loc: r.headers.get('location') }; };
  assert.strictEqual((await pool.query("SELECT count(*)::int n FROM articles WHERE status='queued'")).rows[0].n, 12);
  await blogTick();
  assert.strictEqual((await pool.query("SELECT count(*)::int n FROM articles WHERE status='published'")).rows[0].n, 2);
  await blogTick(); // same week: nothing more
  assert.strictEqual((await pool.query("SELECT count(*)::int n FROM articles WHERE status='published'")).rows[0].n, 2);
  // pretend the last post was 8 days ago -> next tick publishes one
  await pool.query("UPDATE articles SET published_at = now() - interval '8 days' WHERE status='published'");
  await blogTick();
  assert.strictEqual((await pool.query("SELECT count(*)::int n FROM articles WHERE status='published'")).rows[0].n, 3);
  // slot: Monday 04:30 UTC
  const s = BLOG.lastSlot(new Date('2026-12-09T12:00:00Z')); assert.strictEqual(s.toISOString(), '2026-12-07T04:30:00.000Z');
  assert.strictEqual(BLOG.lastSlot(new Date('2026-12-07T04:00:00Z')).toISOString(), '2026-11-30T04:30:00.000Z');
  const idx = await get('/blog'); assert.strictEqual(idx.s, 200); assert(idx.t.includes('How to Choose the Right Country'));
  const art = await get('/blog/how-to-choose-country-to-study-abroad'); assert.strictEqual(art.s, 200); assert(art.t.includes('BlogPosting') && art.t.includes('FAQPage'));
  assert.strictEqual((await get('/blog/backlogs-study-abroad')).s, 404, 'queued article is not public');
  assert((await get('/blog/rss.xml')).t.includes('<item>'));
  assert.strictEqual((await get('/' + BLOG.INDEXNOW_KEY + '.txt')).t, BLOG.INDEXNOW_KEY);
  const sm = (await get('/sitemap.xml')).t;
  for (const u of ['/blog/how-to-choose-country-to-study-abroad', '/compare/uk-vs-canada', '/answers/free-sop-checker', '/cheapest-countries-to-study-abroad-for-indian-students']) assert(sm.includes(u), 'sitemap ' + u);
  assert.strictEqual((await get('/compare/canada-vs-uk')).loc, '/compare/uk-vs-canada');
  const llms = await get('/llms.txt'); assert(llms.t.startsWith('# FlyStudies') && llms.t.includes('/compare'));
  srv.close(); await pool.end();
  console.log('ALL BLOG CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
