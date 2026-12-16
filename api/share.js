// Universal Open Graph endpoint for published portal content.
// Uses only the public Supabase publishable key.
const SUPABASE_URL = 'https://eedoifqwlorhjaonqgls.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HCKpHpoI5aq_kO1KCEnG9Q_YUmVHTDT';
const SITE = 'https://berketelsabaa.vercel.app';
const TYPES = {
  business: { table: 'businesses', filter: 'status=eq.published', fields: 'id,name,description,cover_image_url,address,phone', page: 'business.html', title: r => r.name, description: r => [r.address, r.description].filter(Boolean).join(' — '), image: r => r.cover_image_url },
  market: { table: 'market_listings', filter: 'status=eq.published', fields: 'id,title,description,image_urls,price,item_condition,address,seller_name', page: 'market.html', title: r => r.title, description: r => `${r.price != null ? `السعر: ${r.price} جنيه. ` : ''}${r.item_condition === 'new' ? 'جديد. ' : 'مستعمل. '}${r.address ? `${r.address}. ` : ''}${r.description || ''}`, image: r => Array.isArray(r.image_urls) ? r.image_urls[0] : r.image_urls },
  news: { table: 'news', filter: 'status=eq.published', fields: 'id,title,excerpt,content,image_url', page: 'news.html', title: r => r.title, description: r => r.excerpt || r.content, image: r => r.image_url },
  offer: { table: 'offers', filter: 'active=eq.true', fields: 'id,details,image_url,expires_at,active', page: 'offers.html', title: r => 'عرض من محلات بركة السبع وقراها', description: r => `${r.details || ''}${r.expires_at ? ` — ساري حتى ${r.expires_at}` : ''}`, image: r => r.image_url },
  charity: { table: 'charity_cases', filter: 'status=eq.published', fields: 'id,title,details,image_url,donation_method,donation_details,contact_info', page: 'charity.html', title: r => r.title, description: r => [r.details, r.donation_method, r.donation_details, r.contact_info].filter(Boolean).join(' — '), image: r => r.image_url }
};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports = async (req, res) => {
  const type = String(req.query?.type || '');
  const id = String(req.query?.id || '');
  const cfg = TYPES[type];
  if (!cfg || !/^[0-9a-f-]{8,64}$/i.test(id)) return res.status(400).send('رابط مشاركة غير صالح.');
  try {
    const endpoint = `${SUPABASE_URL}/rest/v1/${cfg.table}?id=eq.${encodeURIComponent(id)}&${cfg.filter}&select=${encodeURIComponent(cfg.fields)}`;
    const response = await fetch(endpoint, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
    if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`);
    const row = (await response.json())?.[0];
    if (!row) return res.status(404).send('المحتوى غير موجود أو غير منشور.');
    if (type === 'offer' && row.expires_at && row.expires_at < new Date().toISOString().slice(0,10)) return res.status(404).send('انتهى هذا العرض.');
    const title = esc(cfg.title(row) || 'بوابة بركة السبع وقراها');
    const rawDescription = String(cfg.description(row) || 'تابع التفاصيل عبر بوابة بركة السبع وقراها').replace(/\s+/g, ' ').trim();
    const description = esc(rawDescription.slice(0, 300));
    let rawImage = cfg.image(row) || `${SITE}/assets/header-banner.jpg`;
    if (typeof rawImage === 'string' && rawImage.startsWith('/')) rawImage = `${SITE}${rawImage}`;
    const image = esc(rawImage);
    const pageUrl = `${SITE}/${cfg.page}?id=${encodeURIComponent(id)}`;
    const shareUrl = `${SITE}/api/share?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | بوابة بركة السبع</title><meta name="description" content="${description}"><link rel="canonical" href="${pageUrl}"><meta property="og:type" content="article"><meta property="og:site_name" content="بوابة بركة السبع وقراها"><meta property="og:locale" content="ar_AR"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${image}"><meta property="og:image:secure_url" content="${image}"><meta property="og:image:alt" content="${title}"><meta property="og:url" content="${shareUrl}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}"><meta http-equiv="refresh" content="1;url=${pageUrl}"></head><body><p>جارٍ فتح المحتوى… <a href="${pageUrl}">اضغط هنا</a></p></body></html>`;
    res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.end(html);
  } catch (error) {
    console.error('share metadata error:', error);
    return res.status(502).send('تعذر تجهيز رابط المشاركة حاليًا.');
  }
};
