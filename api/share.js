// Universal Open Graph sharing for published portal content.
// Public Supabase publishable key only; never use a service-role key here.
const SUPABASE_URL = 'https://eedoifqwlorhjaonqgls.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HCKpHpoI5aq_kO1KCEnG9Q_YUmVHTDT';
const SITE = 'https://berketelsabaa.vercel.app';
const TYPES = {
  business: { table: 'businesses', id: 'id', title: 'name', description: 'description', image: 'cover_image_url', page: 'business.html', filter: 'status=eq.published', fields: 'id,name,description,cover_image_url,address,phone,whatsapp' },
  market: { table: 'market_listings', id: 'id', title: 'title', description: 'description', image: 'image_urls', page: 'market.html', filter: 'status=eq.published', fields: 'id,title,description,image_urls,price,item_condition,address,seller_name,phone,whatsapp' },
  news: { table: 'news', id: 'id', title: 'title', description: 'excerpt', image: 'image_url', page: 'news.html', filter: 'status=eq.published', fields: 'id,title,excerpt,content,image_url' },
  offer: { table: 'offers', id: 'id', title: 'details', description: 'details', image: 'image_url', page: 'offers.html', filter: 'active=eq.true', fields: 'id,details,image_url' },
  charity: { table: 'charity_cases', id: 'id', title: 'title', description: 'details', image: 'image_url', page: 'charity.html', filter: 'status=eq.published', fields: 'id,title,details,image_url' }
};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports = async (req, res) => {
  const type = String(req.query?.type || ''); const id = String(req.query?.id || ''); const cfg = TYPES[type];
  if (!cfg || !/^[0-9a-f-]{8,64}$/i.test(id)) return res.status(400).send('رابط مشاركة غير صالح.');
  try {
    const fields = cfg.fields;
    const url = `${SUPABASE_URL}/rest/v1/${cfg.table}?${cfg.id}=eq.${encodeURIComponent(id)}&${cfg.filter}&select=${encodeURIComponent(fields)}`;
    const r = await fetch(url,{headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`}});
    if(!r.ok) throw new Error(`Supabase ${r.status}`);
    const row=(await r.json())?.[0]; if(!row) return res.status(404).send('المحتوى غير موجود أو غير منشور.');
    const title=esc(String(row[cfg.title]||'بوابة بركة السبع وقراها').replace(/\s+/g,' ').slice(0,90));
    let desc=row[cfg.description]||row.excerpt||row.content||'';
    if(type==='market') desc=`${row.price!=null?`السعر: ${row.price} جنيه. `:''}${row.item_condition==='new'?'جديد. ':'مستعمل. '}${desc}`;
    if(type==='business') desc=`${row.address?row.address+' — ':''}${desc}`;
    const description=esc(String(desc||'تابع التفاصيل عبر بوابة بركة السبع وقراها').replace(/\s+/g,' ').slice(0,240));
    let img=row[cfg.image]; if(Array.isArray(img)) img=img[0]; const image=esc(/^https:\/\//i.test(String(img||''))?img:`${SITE}/assets/lion-logo.jpg`);
    const pageUrl=`${SITE}/${cfg.page}?id=${encodeURIComponent(id)}`;
    const canonical=`${SITE}/api/share?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;
    const html=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | بوابة بركة السبع</title><meta name="description" content="${description}"><link rel="canonical" href="${pageUrl}"><meta property="og:type" content="article"><meta property="og:site_name" content="بوابة بركة السبع وقراها"><meta property="og:locale" content="ar_AR"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${image}"><meta property="og:image:secure_url" content="${image}"><meta property="og:image:alt" content="${title}"><meta property="og:url" content="${canonical}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}"><meta http-equiv="refresh" content="0;url=${pageUrl}"><script>location.replace(${JSON.stringify(pageUrl)})</script></head><body><p>جارٍ فتح المحتوى… <a href="${pageUrl}">اضغط هنا</a></p></body></html>`;
    res.status(200).setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=300');return res.end(html);
  } catch(e) { return res.status(502).send('تعذر تجهيز رابط المشاركة حاليًا.'); }
};
