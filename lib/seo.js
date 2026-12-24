// أدوات مشتركة لصفحات الأرشفة (Google/Bing) — مفتاح Supabase العام فقط، ولا مفاتيح سرية هنا.
const SUPABASE_URL = 'https://eedoifqwlorhjaonqgls.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HCKpHpoI5aq_kO1KCEnG9Q_YUmVHTDT';
const SITE = 'https://berketelsabaa.vercel.app';
const SITE_NAME = 'بوابة بركة السبع وقراها';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const httpsOnly = u => /^https:\/\//i.test(String(u || '')) ? String(u) : '';
async function rest(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
  if (!r.ok) throw new Error('Supabase ' + r.status);
  return r.json();
}
// فقرات نصية آمنة من نص الخبر/الوصف
const paragraphs = text => String(text || '').replace(/<[^>]*>/g, ' ').split(/\n+/).map(s => s.trim()).filter(Boolean).map(s => `<p>${esc(s)}</p>`).join('');
const clip = (t, n) => { const s = String(t || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const jsonLd = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
// صفحة كاملة للزواحف: محتوى حقيقي + بيانات منظّمة + canonical، بلا أي تحويل (Googlebot ينفّذ JS)
function seoPage({ title, description, canonical, image, ogType = 'article', ld, body }) {
  const t = esc(title), d = esc(description), c = esc(canonical), im = esc(image);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t} | ${SITE_NAME}</title><meta name="description" content="${d}"><link rel="canonical" href="${c}"><meta name="robots" content="index,follow,max-image-preview:large"><meta property="og:type" content="${ogType}"><meta property="og:site_name" content="${SITE_NAME}"><meta property="og:locale" content="ar_AR"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:image" content="${im}"><meta property="og:url" content="${c}"><meta name="twitter:card" content="summary_large_image">${ld ? jsonLd(ld) : ''}</head><body><header><a href="${SITE}/">${SITE_NAME}</a> · <a href="${SITE}/news.html">الأخبار</a> · <a href="${SITE}/shops.html">المحلات والخدمات</a> · <a href="${SITE}/market.html">سوق البركة</a></header><main>${body}</main></body></html>`;
}
module.exports = { SUPABASE_URL, SUPABASE_KEY, SITE, SITE_NAME, esc, httpsOnly, rest, paragraphs, clip, jsonLd, seoPage };
