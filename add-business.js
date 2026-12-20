(() => {
const db = window.portalDb;
const form = document.getElementById('business-form');
const msg = document.getElementById('business-form-message');
const $ = id => document.getElementById(id);
const BUCKET = 'portal-media';

function say(text, isError = false) {
  msg.textContent = text;
  msg.style.color = isError ? '#b42318' : '';
}
function fileOk(file) {
  return file && ['image/jpeg','image/png','image/webp'].includes(file.type) && file.size <= 12 * 1024 * 1024;
}
// ضغط الصور في المتصفح قبل الرفع: أسرع على الإنترنت الضعيف وأوفر في مساحة التخزين.
async function compress(file, maxSide = 1600, quality = 0.82) {
  try {
    const bmp = await createImageBitmap(file);
    const ratio = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * ratio), h = Math.round(bmp.height * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file.size <= 5 * 1024 * 1024 ? file : (blob || file);
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}
const COOLDOWN_KEY = 'bs_last_submit';
function inCooldown() {
  try { return Date.now() - Number(localStorage.getItem(COOLDOWN_KEY) || 0) < 60 * 1000; } catch { return false; }
}
function validPhone(p) { return /^\+20(1[0125]\d{8}|[2-9]\d{7,9})$/.test(p); }
function egyptPhone(value) {
  let n = String(value || '').replace(/[\s()\-]/g, '');
  if (n.startsWith('+20')) return n;
  if (n.startsWith('0020')) return '+' + n.slice(2);
  if (n.startsWith('20') && n.length >= 12) return '+' + n;
  if (n.startsWith('0')) return '+20' + n.slice(1);
  if (/^1[0125]\d{8}$/.test(n)) return '+20' + n;
  return n;
}

async function fillBusinessCategories() {
  const select = $('business-category');
  select.disabled = true;
  select.innerHTML = '<option value="">جارٍ تحميل الأقسام…</option>';
  if (!db) {
    select.innerHTML = '<option value="">تعذر الاتصال بقاعدة البيانات</option>';
    say('لم يتم تهيئة اتصال Supabase. راجع supabase-config.js ثم أعد النشر.', true);
    return;
  }
  // نطلب العمودين الأساسيين فقط؛ لا نعتمد على is_active أو sort_order حتى لا تختفي الأقسام بسبب قيمة أو عمود إضافي.
  let { data, error } = await db.from('business_categories').select('id,name,is_active,sort_order');
  if (error) ({ data, error } = await db.from('business_categories').select('id,name').order('name', { ascending: true }));
  // Retry without ordering: some PostgREST schemas may reject ordering metadata while SELECT itself is allowed.
  if (error) ({ data, error } = await db.from('business_categories').select('id,name'));

  if (error) {
    console.error('business_categories load error:', error);
    select.innerHTML = '<option value="">تعذر تحميل الأقسام</option>';
    say('فشل تحميل الأقسام من Supabase: ' + (error.message || 'خطأ غير معروف') + ' (رمز: ' + (error.code || 'غير متاح') + '). تحقق من صلاحية SELECT وسياسة القراءة العامة لجدول business_categories.', true);
    return;
  }
  const categories = (data || []).filter(row => row && row.id && row.name && row.is_active !== false)
    .sort((x, y) => (x.sort_order ?? 100) - (y.sort_order ?? 100) || String(x.name).localeCompare(String(y.name), 'ar'));
  select.innerHTML = '<option value="">اختر القسم المناسب لنشاطك</option>';
  categories.forEach(category => {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    select.appendChild(option);
  });
  select.disabled = categories.length === 0;
  if (!categories.length) {
    select.innerHTML = '<option value="">لا توجد أقسام في جدول business_categories</option>';
    say('اتصل الموقع بقاعدة البيانات بنجاح، لكن جدول business_categories لم يُرجع أي أقسام. تأكد من وجود البيانات وسياسة القراءة.', true);
  } else {
    say('تم تحميل ' + categories.length + ' قسمًا بنجاح. اختر القسم لإكمال إضافة نشاطك.');
  }
}

async function upload(original, folder) {
  if (!fileOk(original)) throw new Error('تأكد أن الصور JPG أو PNG أو WEBP وألا يتجاوز حجم الصورة 12 ميجابايت.');
  const file = await compress(original);
  if (file.size > 5 * 1024 * 1024) throw new Error('تعذر تصغير الصورة إلى أقل من 5 ميجابايت. جرّب صورة أخرى.');
  const ext = (file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg');
  const path = `submissions/${crypto.randomUUID()}/${folder}-${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from(BUCKET).upload(path, file, { cacheControl:'3600', upsert:false, contentType:file.type });
  if (error) throw error;
  return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if ($('hp-field') && $('hp-field').value) return; // فخ للروبوتات
  if (inCooldown()) return say('تم إرسال طلب منذ لحظات. انتظر دقيقة ثم حاول مرة أخرى.', true);
  const cover = $('cover-file').files[0];
  const gallery = [...$('gallery-files').files];
  const menus = [...$('menu-files').files];
  if (!fileOk(cover)) return say('اختر صورة رئيسية صالحة بحد أقصى 5 ميجابايت.', true);
  if (gallery.length > 8 || menus.length > 8) return say('الحد الأقصى 8 صور إضافية و8 صور للمنيو.', true);
  if ([...gallery, ...menus].some(file => !fileOk(file))) return say('يوجد ملف غير صالح. استخدم JPG أو PNG أو WEBP بحجم لا يتجاوز 5 ميجابايت.', true);
  const categoryId = $('business-category').value;
  if (!categoryId) return say('يجب اختيار القسم. إذا كانت القائمة فارغة، اقرأ رسالة حالة تحميل الأقسام الظاهرة أعلى الزر.', true);

  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  button.textContent = 'جارٍ إرسال الطلب…';
  try {
    const coverUrl = await upload(cover, 'cover');
    const fd = new FormData(form);
    const phone = egyptPhone(fd.get('phone'));
    if (!validPhone(phone)) throw new Error('رقم الهاتف غير صحيح. مثال: 01012345678');
    const whatsapp = fd.get('whatsapp') ? egyptPhone(fd.get('whatsapp')) : null;
    if (whatsapp && !validPhone(whatsapp)) throw new Error('رقم الواتساب غير صحيح. مثال: 01012345678');
    const locationUrl = String(fd.get('location_url') || '').trim() || null;
    if (locationUrl && !/^https:\/\//i.test(locationUrl)) throw new Error('رابط الموقع يجب أن يبدأ بـ https://');
    const facebookUrl = String(fd.get('facebook_url') || '').trim() || null;
    if (facebookUrl && !/^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)(\/|$)/i.test(facebookUrl)) throw new Error('رابط صفحة فيسبوك يجب أن يبدأ بـ https://facebook.com/ أو https://www.facebook.com/');
    const galleryUrls = [];
    for (const file of gallery) galleryUrls.push(await upload(file, 'gallery'));
    const menuUrls = [];
    for (const file of menus) menuUrls.push(await upload(file, 'menu'));
    // النشر عبر دالة آمنة في قاعدة البيانات (SECURITY DEFINER) تتحقق من البيانات وتطبق الحد اليومي.
    const { data, error } = await db.rpc('publish_business_from_visitor', {
      p_business: {
        name: String(fd.get('business_name') || '').trim(),
        owner_name: String(fd.get('owner_name') || '').trim(),
        phone, whatsapp,
        description: String(fd.get('description') || '').trim() || null,
        category_id: categoryId,
        address: String(fd.get('address') || '').trim(),
        cover_image_url: coverUrl,
        location_url: locationUrl,
        facebook_url: facebookUrl
      },
      p_gallery_urls: galleryUrls,
      p_menu_urls: menuUrls
    });
    if (error) throw error;
    if (!data) throw new Error('لم يؤكد الخادم حفظ النشاط.');
    try { localStorage.setItem(COOLDOWN_KEY, String(Date.now())); } catch {}
    form.reset();
    await fillBusinessCategories();
    say('تم استلام نشاطك بنجاح ✅ سيظهر في الدليل بعد مراجعة الإدارة (أو فورًا إن كان النشر التلقائي مفعّلًا).');
  } catch (error) {
    console.error('business submission error:', error);
    const m = String(error.message || '');
    const friendly = /could not find the function|PGRST202/i.test(m) ? 'لم يتم تحديث قاعدة البيانات بعد. شغّل ملف supabase-migration-v3.sql.'
      : /row-level security/i.test(m) ? 'الإرسال غير مسموح حاليًا. تواصل مع الإدارة.'
      : /too many|rate/i.test(m) ? 'تم تجاوز عدد المحاولات المسموح. حاول لاحقًا.'
      : m || 'حدث خطأ غير معروف';
    say('تعذر إرسال النشاط: ' + friendly, true);
  } finally {
    button.disabled = false;
    button.textContent = 'إضافة النشاط إلى الدليل';
  }
});

fillBusinessCategories();
})();
