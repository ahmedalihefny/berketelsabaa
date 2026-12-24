// خريطة موقع ديناميكية: كل الأخبار والأنشطة وإعلانات السوق المنشورة. تُقدَّم على /sitemap.xml
const seo = require('../lib/seo.js');
const STATIC = ['', 'news.html', 'shops.html', 'market.html', 'offers.html', 'charity.html', 'add-business.html', 'app.html'];
const day = v => { const d = new Date(v); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };
module.exports = async (req, res) => {
  const out = [];
  const add = (loc, last, freq, pr) => out.push(`<url><loc>${seo.esc(loc)}</loc>${last ? `<lastmod>${last}</lastmod>` : ''}<changefreq>${freq}</changefreq><priority>${pr}</priority></url>`);
  STATIC.forEach(p => add(`${seo.SITE}/${p}`, '', 'daily', p === '' ? '1.0' : '0.8'));
  const safe = async p => { try { return await seo.rest(p); } catch { return []; } };
  const [news, shops, market] = await Promise.all([
    safe('news?status=eq.published&select=id,published_at,updated_at&order=published_at.desc&limit=1000'),
    safe('businesses?status=eq.published&select=id,published_at&order=published_at.desc&limit=1000'),
    safe('market_listings?status=eq.published&select=id,created_at&order=created_at.desc&limit=1000')
  ]);
  news.forEach(n => add(`${seo.SITE}/news.html?id=${n.id}`, day(n.updated_at || n.published_at), 'weekly', '0.9'));
  shops.forEach(b => add(`${seo.SITE}/business.html?id=${b.id}`, day(b.published_at), 'weekly', '0.7'));
  market.forEach(m => add(`${seo.SITE}/market.html?id=${m.id}`, day(m.created_at), 'weekly', '0.6'));
  res.status(200); res.setHeader('Content-Type', 'application/xml; charset=utf-8'); res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${out.join('')}</urlset>`);
};
