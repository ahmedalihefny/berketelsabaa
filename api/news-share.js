// Vercel serverless endpoint: returns per-article Open Graph metadata for Facebook crawlers.
// Uses the public Supabase publishable key; never put a service-role/secret key here.
const SUPABASE_URL = 'https://eedoifqwlorhjaonqgls.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HCKpHpoI5aq_kO1KCEnG9Q_YUmVHTDT';
const SITE_URL = 'https://berketelsabaa.vercel.app';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

module.exports = async (req, res) => {
  const id = String(req.query?.id || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!doctype html><html lang="ar"><meta charset="utf-8"><title>رابط خبر غير صالح</title><p>رابط الخبر غير صالح.</p></html>');
  }

  try {
    const endpoint = `${SUPABASE_URL}/rest/v1/news?id=eq.${encodeURIComponent(id)}&status=eq.published&select=id,title,excerpt,content,image_url,published_at,updated_at`;
    const response = await fetch(endpoint, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
    });
    if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`);
    const rows = await response.json();
    const news = rows?.[0];
    if (!news) {
      res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end('<!doctype html><html lang="ar"><meta charset="utf-8"><title>الخبر غير موجود</title><p>الخبر غير موجود أو غير منشور.</p></html>');
    }

    const title = esc(news.title || 'أخبار بركة السبع وقراها');
    const plain = String(news.excerpt || news.content || 'تابع آخر أخبار بركة السبع وقراها').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const description = esc(plain.length > 240 ? plain.slice(0, 237) + '…' : plain);
    const rawImage = /^https:\/\//i.test(String(news.image_url || '')) ? String(news.image_url) : `${SITE_URL}/assets/lion-logo.jpg`;
    const image = esc(rawImage);
    const pageUrl = `${SITE_URL}/news.html?id=${encodeURIComponent(id)}`;
    const shareUrl = `${SITE_URL}/api/news-share?id=${encodeURIComponent(id)}`;
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | بوابة بركة السبع</title><meta name="description" content="${description}"><link rel="canonical" href="${pageUrl}"><meta property="og:type" content="article"><meta property="og:site_name" content="بوابة بركة السبع وقراها"><meta property="og:locale" content="ar_AR"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${image}"><meta property="og:image:secure_url" content="${image}"><meta property="og:image:alt" content="${title}"><meta property="og:url" content="${shareUrl}">${news.published_at ? `<meta property="article:published_time" content="${esc(news.published_at)}">` : ''}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}"><meta http-equiv="refresh" content="0;url=${pageUrl}"><script>location.replace(${JSON.stringify(pageUrl)})</script></head><body><p>جارٍ فتح الخبر… <a href="${pageUrl}">اضغط هنا إذا لم يتم التحويل</a></p></body></html>`;
    res.status(200);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.end(html);
  } catch (error) {
    res.status(502).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end('<!doctype html><html lang="ar"><meta charset="utf-8"><title>تعذر تجهيز مشاركة الخبر</title><p>تعذر تحميل بيانات الخبر الآن. حاول مرة أخرى لاحقًا.</p></html>');
  }
};
