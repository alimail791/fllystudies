// FlyStudies blog: one article goes live every week (Monday 10:00 IST) from the hand-written
// queue in src/articles.js. When the queue runs out and ANTHROPIC_API_KEY is set, the AI drafts
// the next one from TOPICS. Each new article: sitemap + RSS, an IndexNow ping (Bing/ChatGPT
// search, Yandex, ...) and an email to the owner with one-tap share links.
const crypto = require('crypto');
const { q, one, all } = require('./db');
const SEO = require('./seo');
const MAIL = require('./mail');
const AI = require('./ai');
const BANK = require('./articles');

const { esc, SITE, page, cta, faqHtml, faqLd } = SEO;
// Public by design (IndexNow needs the key file reachable at /<key>.txt).
const INDEXNOW_KEY = process.env.INDEXNOW_KEY || 'f1y5tud1e5a7c3b9e2d4f6a8c0b1d3e5';

const TOPICS = [
  'Study in Ireland vs UK for Indian students: how to decide', 'MBBS abroad: questions to ask before choosing a university',
  'How to write a study gap explanation for each year of gap', 'Public vs private universities in Germany for Indian students',
  'How to read a university offer letter line by line', 'What to pack when moving abroad to study: a checklist from India',
  'How parents can track and support a study-abroad application', 'How to compare two master’s courses using modules and career outcomes',
  'Health insurance for international students: what to check', 'How to open a bank account and get a SIM after arriving abroad',
  'Choosing between January and September intakes', 'How to prepare original documents and attestations for study abroad',
  'Data science master’s abroad: how to choose a course', 'MBA vs MIM abroad for Indian graduates',
  'Nursing and healthcare courses abroad for Indian students', 'How to budget your first month abroad as a student',
  'How to use LinkedIn to research universities and alumni', 'Common reasons for student visa refusal and how to avoid them',
];

function slugify(s) { return String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80); }
const istDate = (d) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' });

async function migrate() {
  await q(`CREATE TABLE IF NOT EXISTS articles (
    id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
    body TEXT NOT NULL, faq JSONB NOT NULL DEFAULT '[]', tags TEXT[] NOT NULL DEFAULT '{}',
    position INT NOT NULL DEFAULT 1000, source TEXT NOT NULL DEFAULT 'bank',
    status TEXT NOT NULL DEFAULT 'queued', published_at TIMESTAMPTZ, updated_at TIMESTAMPTZ DEFAULT now(), created_at TIMESTAMPTZ DEFAULT now())`);
  // Load the bank once; later edits made in admin are kept.
  for (const [i, a] of BANK.entries()) {
    await q('INSERT INTO articles (slug, title, description, body, faq, tags, position, source) VALUES ($1,$2,$3,$4,$5,$6,$7,\'bank\') ON CONFLICT (slug) DO NOTHING',
      [a.slug, a.title, a.description, a.body, JSON.stringify(a.faq || []), a.tags || [], i + 1]);
  }
}

// ---------- weekly publishing ----------
// The weekly slot: most recent Monday 10:00 IST (04:30 UTC) at or before now.
function lastSlot(now = new Date()) {
  const d = new Date(now); d.setUTCHours(4, 30, 0, 0);
  const back = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - back);
  if (d > now) d.setUTCDate(d.getUTCDate() - 7);
  return d;
}

async function aiDraft() {
  const used = new Set((await all('SELECT title FROM articles')).map((r) => r.title.toLowerCase()));
  const topic = TOPICS.find((t) => ![...used].some((u) => u.includes(t.toLowerCase().slice(0, 25))));
  if (!topic) return null;
  const sys = 'You write evergreen, practical blog articles for FlyStudies, a study-abroad platform for Indian students. Plain, friendly Indian-English, short sentences. NEVER state specific fees, visa fund amounts, exchange rates, work-hour limits, dates or statistics: say the rules vary and tell readers to confirm on official government or university websites. No invented quotes or facts. Return ONLY JSON: {"title": string (50-70 chars), "description": string (130-160 chars), "body_html": string (550-800 words using only <p>, <h2>, <ul>, <ol>, <li>, <b>; end with one sentence on how FlyStudies helps), "faq": [[question, answer] x3]}';
  const out = await AI.llm(sys, `Topic: ${topic}`, 2600);
  if (!out) return null;
  let j; try { j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { return null; }
  if (!j.title || !j.body_html || String(j.body_html).length < 1500) return null;
  const body = String(j.body_html).replace(/<(?!\/?(p|h2|ul|ol|li|b)\b)[^>]*>/gi, '').replace(/\son\w+="[^"]*"/gi, '')
    + '<p><a href="/login?mode=register">Start free on FlyStudies</a>.</p>';
  const faq = (Array.isArray(j.faq) ? j.faq : []).filter((x) => Array.isArray(x) && x[0] && x[1]).slice(0, 4).map(([a, b]) => [String(a).slice(0, 200), String(b).slice(0, 600)]);
  let slug = slugify(j.title); if (await one('SELECT 1 FROM articles WHERE slug=$1', [slug])) slug += '-' + crypto.randomInt(100, 999);
  return one("INSERT INTO articles (slug, title, description, body, faq, tags, source, status) VALUES ($1,$2,$3,$4,$5,'{ai}','ai','queued') RETURNING *",
    [slug, String(j.title).slice(0, 110), String(j.description || j.title).slice(0, 170), body, JSON.stringify(faq)]);
}

async function publishNext({ force = false } = {}) {
  let a = await one("SELECT * FROM articles WHERE status='queued' ORDER BY position, id LIMIT 1");
  if (!a) a = await aiDraft();
  if (!a) return null;
  const row = await one("UPDATE articles SET status='published', published_at=now(), updated_at=now() WHERE id=$1 AND status='queued' RETURNING *", [a.id]);
  if (!row) return null;
  SEO.clearSeoCache();
  announce(row, force).catch((e) => console.error('blog announce', e.message));
  return row;
}

async function announce(a) {
  const url = `${SITE}/blog/${a.slug}`;
  if (process.env.NODE_ENV === 'production') {
    fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: [url, `${SITE}/blog`, `${SITE}/sitemap.xml`] }), signal: AbortSignal.timeout(10000) })
      .catch(() => {});
  }
  const text = `${a.title}\n${url}`;
  const share = [['WhatsApp', `https://wa.me/?text=${encodeURIComponent(text)}`], ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`], ['X', `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`]];
  await MAIL.send({ to: (process.env.SIGNUP_ALERT_EMAIL || 'alimail791@gmail.com').split(',')[0].trim(), subject: `New FlyStudies article live: ${a.title}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px"><h2 style="color:#0F1B2D">This week's FlyStudies article is live</h2><p><a href="${esc(url)}"><b>${esc(a.title)}</b></a></p><p>${esc(a.description)}</p>
<p>Share it in one tap:</p><p>${share.map(([n, u]) => `<a href="${esc(u)}" style="display:inline-block;margin:0 8px 8px 0;background:#0F1B2D;color:#fff;padding:9px 14px;border-radius:8px;text-decoration:none">${n}</a>`).join('')}</p>
<p style="font-size:13px;color:#555">${a.source === 'ai' ? 'Drafted by AI from the topic list. ' : ''}Edit or unpublish in <a href="${SITE}/admin#articles">Admin → Articles</a>. Search engines were pinged (IndexNow).</p></div>` });
}

async function tick() {
  try {
    const n = Number((await one("SELECT count(*)::int AS n FROM articles WHERE status='published'")).n);
    if (n < 2) { // first run: start the blog with two articles
      for (let i = n; i < 2; i++) await publishNext();
      return;
    }
    const last = await one("SELECT max(published_at) AS t FROM articles WHERE status='published'");
    if (!last.t || new Date(last.t) < lastSlot()) await publishNext();
  } catch (e) { console.error('blog tick', e.message); }
}

// ---------- pages ----------
async function published() { return all("SELECT * FROM articles WHERE status='published' ORDER BY published_at DESC, id DESC"); }

async function indexPage() {
  const list = await published();
  return page({ title: 'FlyStudies Blog: Study Abroad Advice for Indian Students', desc: 'Weekly study-abroad advice for Indian students and parents: choosing a country, SOPs, loans, scholarships, visa interviews, offers and life abroad.', path: '/blog', crumbs: [{ name: 'Blog', path: '/blog' }], h1: 'FlyStudies Blog',
    body: `<p style="font-size:18px">A new practical guide every week. Written for Indian students and parents planning to study abroad.</p>
<div class="stack" style="margin-top:18px">${list.map((a) => `<a class="card" style="text-decoration:none;color:inherit" href="/blog/${esc(a.slug)}"><span class="small muted">${istDate(a.published_at)}</span><b style="font-size:18px">${esc(a.title)}</b><span class="muted small">${esc(a.description)}</span></a>`).join('') || '<p class="muted">The first article is on its way.</p>'}</div>
${cta()}<p class="links"><a href="/guides">Study abroad guides</a><a href="/courses">All courses</a><a href="/blog/rss.xml">RSS feed</a></p>`,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Blog', name: 'FlyStudies Blog', url: SITE + '/blog', publisher: { '@type': 'Organization', name: 'FlyStudies', logo: { '@type': 'ImageObject', url: SITE + '/img/logo-512.png' } } }] });
}

async function articlePage(slug) {
  const a = await one("SELECT * FROM articles WHERE slug=$1 AND status='published'", [slug]);
  if (!a) return null;
  const more = await all("SELECT slug, title FROM articles WHERE status='published' AND id<>$1 ORDER BY published_at DESC LIMIT 5", [a.id]);
  const faq = a.faq || [];
  const words = a.body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const body = `<p class="small muted">${istDate(a.published_at)} · ${Math.max(2, Math.round(words / 200))} min read · FlyStudies team</p>
<p style="font-size:18px;color:#334155">${esc(a.description)}</p>
${a.body}
${cta('Get your study-abroad plan checked free', 'Course match, SOP checker, document mistake check, funds check and deadline reminders.')}
${faq.length ? faqHtml(faq) : ''}
${more.length ? `<h2>More from the blog</h2><p class="links">${more.map((m) => `<a href="/blog/${esc(m.slug)}">${esc(m.title)}</a>`).join('<br>')}</p>` : ''}
<p class="small muted" style="margin-top:20px">Rules, fees and visa requirements change. Always confirm on the official university and government websites.</p>`;
  return page({ title: `${a.title} | FlyStudies`, desc: a.description, path: `/blog/${a.slug}`, h1: a.title, crumbs: [{ name: 'Blog', path: '/blog' }, { name: a.title, path: `/blog/${a.slug}` }], body,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.title, description: a.description, datePublished: new Date(a.published_at).toISOString(), dateModified: new Date(a.updated_at || a.published_at).toISOString(),
      author: { '@type': 'Organization', name: 'FlyStudies', url: SITE }, publisher: { '@type': 'Organization', name: 'FlyStudies', logo: { '@type': 'ImageObject', url: SITE + '/img/logo-512.png' } }, image: SITE + '/img/og.png', mainEntityOfPage: `${SITE}/blog/${a.slug}`, wordCount: words },
    ...(faq.length ? [faqLd(faq)] : [])] });
}

async function rss() {
  const list = (await published()).slice(0, 30);
  const x = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>FlyStudies Blog</title><link>${SITE}/blog</link><description>Study abroad advice for Indian students</description>
${list.map((a) => `<item><title>${x(a.title)}</title><link>${SITE}/blog/${a.slug}</link><guid>${SITE}/blog/${a.slug}</guid><pubDate>${new Date(a.published_at).toUTCString()}</pubDate><description>${x(a.description)}</description></item>`).join('\n')}
</channel></rss>`;
}

function register(app, wrap, admin) {
  const send = (res, html) => { if (!html) return res.status(404).type('html').send(page({ title: 'Article not found | FlyStudies', desc: 'This article does not exist or is not published yet.', path: '/404', crumbs: [], body: '<p>This article does not exist. See <a href="/blog">all articles</a>.</p>' })); res.setHeader('Cache-Control', 'public, max-age=900'); res.type('html').send(html); };
  app.get('/blog', wrap(async (req, res) => send(res, await indexPage())));
  app.get(['/blog/rss.xml', '/feed.xml'], wrap(async (req, res) => { res.type('application/rss+xml').send(await rss()); }));
  app.get('/blog/:slug', wrap(async (req, res) => send(res, await articlePage(req.params.slug))));
  app.get(`/${INDEXNOW_KEY}.txt`, (req, res) => res.type('text/plain').send(INDEXNOW_KEY));
  SEO.extraUrls.push(async () => ['/blog', ...(await published()).map((a) => '/blog/' + a.slug)]);

  // admin
  app.get('/api/admin/articles', admin, wrap(async (req, res) => res.json({ ai: !!process.env.ANTHROPIC_API_KEY, next_slot: new Date(lastSlot().getTime() + 7 * 864e5),
    list: await all('SELECT id, slug, title, description, status, source, position, published_at FROM articles ORDER BY (status=\'published\') DESC, published_at DESC NULLS LAST, position, id') })));
  app.get('/api/admin/articles/:id', admin, wrap(async (req, res) => res.json(await one('SELECT * FROM articles WHERE id=$1', [req.params.id]))));
  app.post('/api/admin/articles/publish-next', admin, wrap(async (req, res) => { const a = await publishNext({ force: true }); res.json({ ok: !!a, article: a && { slug: a.slug, title: a.title } }); }));
  app.put('/api/admin/articles/:id', admin, wrap(async (req, res) => {
    const b = req.body || {};
    if (b.status && !['queued', 'published', 'hidden'].includes(b.status)) return res.status(400).json({ error: 'Bad status' });
    await q(`UPDATE articles SET title=COALESCE($1,title), description=COALESCE($2,description), body=COALESCE($3,body), status=COALESCE($4,status),
      published_at=CASE WHEN $4='published' AND published_at IS NULL THEN now() ELSE published_at END, updated_at=now() WHERE id=$5`,
    [b.title || null, b.description || null, b.body || null, b.status || null, req.params.id]);
    SEO.clearSeoCache(); res.json({ ok: true });
  }));
  app.post('/api/admin/articles', admin, wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.title || !b.description || !b.body) return res.status(400).json({ error: 'Title, description and body are required' });
    let slug = slugify(b.title); if (await one('SELECT 1 FROM articles WHERE slug=$1', [slug])) slug += '-' + crypto.randomInt(100, 999);
    const r = await one("INSERT INTO articles (slug, title, description, body, source, position) VALUES ($1,$2,$3,$4,'admin',(SELECT COALESCE(max(position),0)+1 FROM articles)) RETURNING id", [slug, b.title, b.description, b.body]);
    res.json({ ok: true, id: r.id });
  }));
}

module.exports = { migrate, register, tick, publishNext, lastSlot, INDEXNOW_KEY };
