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
    ['image/jpeg','image/png','image/webp'].includes(file.type) &&
    file.size <= 5 * 1024 * 1024;
}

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
  if (!select) return;

  select.disabled = true;
  select.innerHTML = '<option value="">جارٍ تحميل الأقسام…</option>';

  if (!db) {
    select.innerHTML = '<option value="">تعذر الاتصال بقاعدة البيانات</option>';
    say('لم يتم تهيئة اتصال Supabase. راجع supabase-config.js.', true);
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
    console.error('Category loading error:', error);
    select.innerHTML = '<option value="">تعذر تحميل الأقسام</option>';
    say('خطأ تحميل الأقسام: ' + error.message, true);
    return;
  }

  const categories = (data || []).filter(
    item => item && item.id && item.name
  );

  select.innerHTML = '<option value="">اختر القسم المناسب لنشاطك</option>';

  categories.forEach(category => {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    select.appendChild(option);
  });

  select.disabled = categories.length === 0;

  if (!categories.length) {
    select.innerHTML = '<option value="">لا توجد أقسام متاحة</option>';
    say('لم يتم العثور على أقسام. راجع صلاحية القراءة العامة لجدول business_categories.', true);
  } else {
    say('تم تحميل ' + categories.length + ' قسمًا بنجاح.');
  }
}

async function upload(file, folder) {
  if (!fileOk(file)) {
    throw new Error('تأكد أن الصور JPG أو PNG أو WEBP وألا يتجاوز حجم الصورة 5 ميجابايت.');
  }

  const ext = file.name.split('.').pop().toLowerCase();
  const path = `submissions/${crypto.randomUUID()}/${folder}-${crypto.randomUUID()}.${ext}`;

  const { error } = await db.storage
    .from(BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type
    });

  if (error) throw error;

  return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

if (form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();

    const cover = $('cover-file').files[0];
    const gallery = [...$('gallery-files').files];
    const menus = [...$('menu-files').files];

    if (!fileOk(cover)) {
      return say('اختر صورة رئيسية صالحة بحد أقصى 5 ميجابايت.', true);
    }

    if (gallery.length > 8 || menus.length > 8) {
      return say('الحد الأقصى 8 صور إضافية و8 صور للمنيو.', true);
    }

    if ([...gallery, ...menus].some(file => !fileOk(file))) {
      return say('يوجد ملف غير صالح. استخدم JPG أو PNG أو WEBP بحجم لا يتجاوز 5 ميجابايت.', true);
    }

    const categoryId = $('business-category').value;

    if (!categoryId) {
      return say('يجب اختيار القسم المناسب.', true);
    }

    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    button.textContent = 'جارٍ إرسال الطلب…';

    try {
      const coverUrl = await upload(cover, 'cover');
      const fd = new FormData(form);

      const phone = egyptPhone(fd.get('phone'));
      const whatsapp = fd.get('whatsapp')
        ? egyptPhone(fd.get('whatsapp'))
        : null;

      const locationUrl =
        String(fd.get('location_url') || '').trim() || null;

      if (locationUrl && !/^https:\/\//i.test(locationUrl)) {
        throw new Error('رابط الموقع يجب أن يبدأ بـ https://');
      }

      const submissionId = crypto.randomUUID();

      const payload = {
        id: submissionId,
        business_name: String(fd.get('business_name') || '').trim(),
        owner_name: String(fd.get('owner_name') || '').trim(),
        phone,
        whatsapp,
        description: String(fd.get('description') || '').trim() || null,
        category_id: categoryId,
        address: String(fd.get('address') || '').trim(),
        cover_image_url: coverUrl,
        location_url: locationUrl
      };

      // إدخال الطلب دون طلب SELECT
      const { error } = await db
        .from('business_submissions')
        .insert(payload);

      if (error) throw error;

      const media = [];

      for (const file of gallery) {
        media.push({
          submission_id: submissionId,
          media_url: await upload(file, 'gallery'),
          media_type: 'gallery'
        });
      }

      for (const file of menus) {
        media.push({
          submission_id: submissionId,
          media_url: await upload(file, 'menu'),
          media_type: 'menu'
        });
      }

      if (media.length) {
        const { error: mediaError } = await db
          .from('business_submission_media')
          .insert(media);

        if (mediaError) throw mediaError;
      }

      form.reset();
      await fillBusinessCategories();

      say('تم إرسال نشاطك بنجاح. شكرًا لمساهمتك في دليل بوابة بركة السبع.');

    } catch (error) {
      console.error('Business submission error:', error);
      say('تعذر إرسال النشاط: ' + (error.message || 'حدث خطأ غير معروف'), true);

    } finally {
      button.disabled = false;
      button.textContent = 'إضافة النشاط إلى الدليل';
    }
  });
}

fillBusinessCategories();

})();