(() => {
'use strict';

const db = window.portalDb;
const form = document.getElementById('business-form');
const msg = document.getElementById('business-form-message');
const $ = id => document.getElementById(id);
const BUCKET = 'portal-media';

function say(text, isError = false) {
if (!msg) return;
msg.textContent = text;
msg.style.color = isError ? '#b42318' : '';
}

function fileOk(file) {
return file &&
['image/jpeg', 'image/png', 'image/webp'].includes(file.type) &&
file.size <= 5 * 1024 * 1024;
}

function egyptPhone(value) {
let n = String(value || '').replace(/[\s()-]/g, '');

if (n.startsWith('+20')) return n;
if (n.startsWith('0020')) return '+' + n.slice(2);
if (n.startsWith('20') && n.length >= 12) return '+' + n;
if (n.startsWith('0')) return '+20' + n.slice(1);
if (/^1[0125]\d{8}$/.test(n)) return '+20' + n;

return n;
}

// تحميل أقسام الأنشطة
async function fillBusinessCategories() {
const select = $('business-category');
if (!select) return;

select.disabled = true;
select.innerHTML = '<option value="">جارٍ تحميل الأقسام…</option>';

if (!db) {
select.innerHTML = '<option value="">تعذر الاتصال بقاعدة البيانات</option>';
say('تعذر الاتصال بقاعدة البيانات.', true);
return;
}

let { data, error } = await db
.from('business_categories')
.select('id,name')
.order('name', { ascending: true });

if (error) {
({ data, error } = await db
.from('business_categories')
.select('id,name'));
}

if (error) {
select.innerHTML = '<option value="">تعذر تحميل الأقسام</option>';
say('خطأ تحميل الأقسام: ' + error.message, true);
return;
}

const categories = (data || []).filter(
item => item && item.id && item.name
);

select.innerHTML =
'<option value="">اختر القسم المناسب لنشاطك</option>';

categories.forEach(category => {
const option = document.createElement('option');
option.value = category.id;
option.textContent = category.name;
select.appendChild(option);
});

select.disabled = categories.length === 0;

if (!categories.length) {
select.innerHTML =
'<option value="">لا توجد أقسام متاحة</option>';

say('لا توجد أقسام متاحة حاليًا.', true);

}
}

// رفع الصور إلى Supabase Storage
async function upload(file, folder) {
if (!fileOk(file)) {
throw new Error(
'تأكد أن الصور JPG أو PNG أو WEBP وألا يتجاوز حجم الصورة 5 ميجابايت.'
);
}

const ext = file.name.split('.').pop().toLowerCase();

// إنشاء مسار فريد دون استخدام القوالب النصية
const uniqueId = crypto.randomUUID();
const fileId = crypto.randomUUID();

const path =
'submissions/' +
uniqueId +
'/' +
folder +
'-' +
fileId +
'.' +
ext;

const { error } = await db.storage
.from(BUCKET)
.upload(path, file, {
cacheControl: '3600',
upsert: false,
contentType: file.type
});

if (error) {
throw new Error('تعذر رفع الصورة: ' + error.message);
}

const result = db.storage
.from(BUCKET)
.getPublicUrl(path);

return result.data.publicUrl;
}

// إرسال النشاط ونشره مباشرة
if (form) {

form.addEventListener('submit', async event => {
event.preventDefault();

if (!db) {
  return say('تعذر الاتصال بقاعدة البيانات.', true);
}

const cover = $('cover-file')?.files[0];

const gallery = [
  ...($('gallery-files')?.files || [])
];

const menus = [
  ...($('menu-files')?.files || [])
];

if (!fileOk(cover)) {
  return say(
    'اختر صورة رئيسية صالحة بحد أقصى 5 ميجابايت.',
    true
  );
}

if (gallery.length > 8 || menus.length > 8) {
  return say(
    'الحد الأقصى 8 صور إضافية و8 صور للمنيو.',
    true
  );
}

if ([...gallery, ...menus].some(file => !fileOk(file))) {
  return say(
    'يوجد ملف غير صالح. استخدم JPG أو PNG أو WEBP بحجم لا يتجاوز 5 ميجابايت.',
    true
  );
}

const categoryId = $('business-category')?.value;

if (!categoryId) {
  return say('يجب اختيار القسم المناسب.', true);
}

const button = form.querySelector('[type="submit"]');

button.disabled = true;
button.textContent = 'جارٍ نشر النشاط...';

try {

  const fd = new FormData(form);

  const name = String(
    fd.get('business_name') || ''
  ).trim();

  const phone = egyptPhone(fd.get('phone'));

  const whatsapp = fd.get('whatsapp')
    ? egyptPhone(fd.get('whatsapp'))
    : null;

  const locationUrl =
    String(fd.get('location_url') || '').trim() || null;

  if (!name || !phone) {
    throw new Error(
      'يرجى إدخال اسم النشاط ورقم الهاتف.'
    );
  }

  if (
    locationUrl &&
    !/^https:\/\//i.test(locationUrl)
  ) {
    throw new Error(
      'رابط الموقع يجب أن يبدأ بـ https://'
    );
  }

  // رفع الصورة الرئيسية
  const coverUrl = await upload(cover, 'cover');

  // رفع صور المعرض
  const galleryUrls = [];

  for (const file of gallery) {
    const url = await upload(file, 'gallery');
    galleryUrls.push(url);
  }

  // رفع صور المنيو
  const menuUrls = [];

  for (const file of menus) {
    const url = await upload(file, 'menu');
    menuUrls.push(url);
  }

  // تجهيز بيانات النشاط
  const businessPayload = {
    name: name,

    owner_name: String(
      fd.get('owner_name') || ''
    ).trim(),

    phone: phone,

    whatsapp: whatsapp,

    description: String(
      fd.get('description') || ''
    ).trim() || null,

    category_id: categoryId,

    address: String(
      fd.get('address') || ''
    ).trim(),

    cover_image_url: coverUrl,

    location_url: locationUrl
  };

  // استدعاء وظيفة النشر المباشر في Supabase
  const { data, error } = await db.rpc(
    'publish_business_from_visitor',
    {
      p_business: businessPayload,
      p_gallery_urls: galleryUrls,
      p_menu_urls: menuUrls
    }
  );

  if (error) {
    throw error;
  }

  if (!data) {
    throw new Error(
      'لم يتم تأكيد نشر النشاط من قاعدة البيانات.'
    );
  }

  // نجاح النشر
  form.reset();

  await fillBusinessCategories();

  say(
    'تم نشر نشاطك بنجاح! أصبح الآن متاحًا في دليل بوابة بركة السبع وقراها.'
  );

} catch (error) {

  console.error(
    'Direct business publishing error:',
    error
  );

  say(
    'تعذر نشر النشاط: ' +
    (error.message || 'حدث خطأ غير معروف'),
    true
  );

} finally {

  button.disabled = false;
  button.textContent = 'إضافة النشاط إلى الدليل';

}

});
}

fillBusinessCategories();

})();