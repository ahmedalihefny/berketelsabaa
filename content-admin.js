(() => {
  'use strict';
  const db = window.portalDb;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_GALLERY = 20;

  // رسائل ظاهرة: رسالة الخبر داخل نموذج الخبر نفسه (كانت سابقًا أسفل الصفحة فلا يراها المدير)
  const msg = s => { const x = $('content-message'); if (x) x.textContent = s; };
  function newsMsg(text, kind) {
    const x = $('news-message');
    if (!x) return msg(text);
    x.textContent = text;
    x.className = 'form-status' + (kind ? ' ' + kind : '');
    x.hidden = !text;
    if (text && kind !== 'info') x.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ---------- أدوات ----------
  async function currentEditor() {
    const { data: { user } } = await db.auth.getUser();
    if (!user) return null;
    const { data: p } = await db.from('profiles').select('display_name,role').eq('id', user.id).maybeSingle();
    return p && ['admin', 'news_editor'].includes(p.role) ? { user, profile: p } : null;
  }
  async function isAdminOnly() {
    const e = await currentEditor();
    return !!e && e.profile.role === 'admin';
  }
  function checkImage(file, maxMB = 12) {
    if (!file) throw new Error('اختر صورة أولاً.');
    if (!ALLOWED.includes(file.type)) throw new Error('الصورة يجب أن تكون JPG أو PNG أو WEBP.');
    if (file.size > maxMB * 1024 * 1024) throw new Error('حجم الصورة كبير (الحد ' + maxMB + ' ميجابايت): ' + file.name);
  }
  // تحويل الصور إلى JPEG مضغوط: أسرع في الرفع، ويضمن أن فيسبوك يعرض الصورة عند المشاركة.
  async function toJpeg(file, maxSide = 1800, quality = 0.86) {
    try {
      const bmp = await createImageBitmap(file);
      const ratio = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * ratio); c.height = Math.round(bmp.height * ratio);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
      if (blob) return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (e) { console.warn('compress failed, using original', e); }
    return file;
  }
  async function upload(file, folder) {
    checkImage(file);
    const f = await toJpeg(file);
    if (f.size > 5 * 1024 * 1024) throw new Error('تعذر تصغير الصورة إلى أقل من 5 ميجابايت: ' + file.name);
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from('portal-media').upload(path, f, { upsert: false, contentType: f.type });
    if (error) throw new Error('تعذر رفع الصورة (' + file.name + '): ' + error.message);
    return db.storage.from('portal-media').getPublicUrl(path).data.publicUrl;
  }
  const toLocalInput = iso => {
    if (!iso) return '';
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  function preview(inputId, previewId) {
    $(inputId)?.addEventListener('change', () => {
      const f = $(inputId).files[0], p = $(previewId); if (!p) return;
      if (f) { p.src = URL.createObjectURL(f); p.hidden = false; } else if (!p.dataset.current) p.hidden = true;
    });
  }
  preview('news-image-file', 'news-image-preview');
  preview('charity-image-file', 'charity-image-preview');

  // ---------- معرض صور الخبر (الحالة) ----------
  // كل عنصر: { key, existingId?, url?, file?, objectUrl? } والترتيب في المصفوفة = sort_order
  let gallery = [];
  let removedExisting = [];
  const keyOf = () => 'k' + Math.random().toString(36).slice(2);
  function renderGallery() {
    const box = $('news-gallery-preview'); if (!box) return;
    box.innerHTML = gallery.map((g, i) => `<figure class="gal-item" data-key="${g.key}">
      <img src="${esc(g.objectUrl || g.url)}" alt="">
      <figcaption>${i + 1}</figcaption>
      <div class="gal-tools">
        <button type="button" data-gal="left" ${i === 0 ? 'disabled' : ''} aria-label="تقديم">→</button>
        <button type="button" data-gal="right" ${i === gallery.length - 1 ? 'disabled' : ''} aria-label="تأخير">←</button>
        <button type="button" data-gal="del" aria-label="حذف الصورة">✕</button>
      </div></figure>`).join('');
    const c = $('news-gallery-count'); if (c) c.textContent = gallery.length ? `${gallery.length} صورة إضافية` : '';
  }
  $('news-gallery-preview')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-gal]'); if (!btn) return;
    const key = btn.closest('.gal-item')?.dataset.key;
    const i = gallery.findIndex(g => g.key === key); if (i < 0) return;
    const act = btn.dataset.gal;
    if (act === 'del') {
      const [g] = gallery.splice(i, 1);
      if (g.existingId) removedExisting.push(g.existingId);
      if (g.objectUrl) URL.revokeObjectURL(g.objectUrl);
    } else if (act === 'left' && i > 0) [gallery[i - 1], gallery[i]] = [gallery[i], gallery[i - 1]];
    else if (act === 'right' && i < gallery.length - 1) [gallery[i + 1], gallery[i]] = [gallery[i], gallery[i + 1]];
    renderGallery();
  });
  $('news-gallery-files')?.addEventListener('change', () => {
    const input = $('news-gallery-files');
    const files = [...input.files];
    try {
      for (const f of files) {
        if (gallery.length >= MAX_GALLERY) throw new Error('الحد الأقصى ' + MAX_GALLERY + ' صورة إضافية.');
        checkImage(f);
        gallery.push({ key: keyOf(), file: f, objectUrl: URL.createObjectURL(f) });
      }
      newsMsg('', '');
    } catch (err) { newsMsg(err.message, 'error'); }
    input.value = ''; // للسماح باختيار نفس الصورة مرة أخرى بعد حذفها
    renderGallery();
  });
  function resetNewsForm() {
    $('news-form').reset();
    $('news-edit-id').value = '';
    const p = $('news-image-preview'); p.hidden = true; p.dataset.current = ''; p.removeAttribute('src');
    gallery.forEach(g => g.objectUrl && URL.revokeObjectURL(g.objectUrl));
    gallery = []; removedExisting = []; renderGallery();
    $('news-form').querySelector('button[type=submit]').textContent = 'نشر الخبر الآن';
    const cancel = $('news-cancel-edit'); if (cancel) cancel.hidden = true;
  }
  $('news-cancel-edit')?.addEventListener('click', () => { resetNewsForm(); newsMsg('تم إلغاء التعديل.', 'info'); });

  // ---------- الأقسام ----------
  async function loadNewsCategories(force) {
    const cat = $('news-category'); if (!cat) return;
    if (!force && cat.options.length > 1) return;
    const keep = cat.value;
    const { data, error } = await db.from('news_categories').select('id,name').order('name');
    if (error) { cat.innerHTML = '<option value="">تعذر تحميل الأقسام</option>'; console.error('news_categories', error); return; }
    cat.innerHTML = '<option value="">اختر القسم</option>' + (data || []).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    if (keep) cat.value = keep;
  }

  // ---------- نشر / تعديل الخبر ----------
  let publishing = false;
  async function submitNews(e) {
    e.preventDefault();
    if (publishing) return; // منع الضغط المتكرر
    const form = $('news-form'), btn = form.querySelector('button[type=submit]');
    const originalLabel = btn.textContent;
    publishing = true; btn.disabled = true; btn.textContent = 'جارٍ النشر…';
    const step = t => newsMsg(t, 'info');
    try {
      step('جارٍ التحقق من الصلاحيات…');
      const who = await currentEditor();
      if (!who) throw new Error('سجّل الدخول بحساب المدير أو محرر الأخبار أولاً.');

      const title = $('news-title').value.trim(), content = $('news-content').value.trim();
      if (!title) throw new Error('اكتب عنوان الخبر.');
      if (!content) throw new Error('اكتب نص الخبر.');
      await loadNewsCategories(false);
      const categoryId = $('news-category').value;
      if (!categoryId) throw new Error('اختر قسم الخبر.');

      const editId = $('news-edit-id').value;
      let image = $('news-image-preview').dataset.current || '';
      const chosen = $('news-image-file').files[0];
      if (chosen) { step('جارٍ رفع الصورة الرئيسية…'); image = await upload(chosen, 'editorial/news'); }
      if (!image) throw new Error('اختر صورة رئيسية للخبر.');

      // رفع الصور الإضافية الجديدة
      const toUpload = gallery.filter(g => g.file);
      for (let i = 0; i < toUpload.length; i++) {
        step(`جارٍ رفع الصور الإضافية (${i + 1} من ${toUpload.length})…`);
        toUpload[i].url = await upload(toUpload[i].file, 'editorial/news-gallery');
      }

      const now = new Date().toISOString();
      const payload = {
        title, excerpt: $('news-excerpt').value.trim(), content, image_url: image,
        published_at: $('news-date').value ? new Date($('news-date').value).toISOString() : now,
        is_breaking: $('news-breaking').checked, status: 'published', category_id: categoryId,
        byline_type: $('news-byline-type').value, byline_name: $('news-byline-name').value.trim() || null,
        updated_at: $('news-updated-date').value ? new Date($('news-updated-date').value).toISOString() : now
      };

      step('جارٍ حفظ الخبر…');
      let newsId = editId, saved;
      if (editId) {
        saved = await db.from('news').update(payload).eq('id', editId).select('id,title,status').maybeSingle();
        if (!saved.error && !saved.data) throw new Error('لم يتم العثور على الخبر أو لا تملك صلاحية تعديله.');
      } else {
        const slug = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 80) + '-' + Date.now();
        saved = await db.from('news').insert({ ...payload, slug }).select('id,title,status').single();
      }
      if (saved.error) throw new Error('تعذر حفظ الخبر: ' + saved.error.message);
      newsId = saved.data.id;

      // حفظ المعرض
      let galleryWarning = '';
      try {
        step('جارٍ حفظ معرض الصور…');
        if (removedExisting.length) {
          const { error } = await db.from('news_photos').delete().in('id', removedExisting).eq('news_id', newsId);
          if (error) throw error;
        }
        for (let i = 0; i < gallery.length; i++) {
          const g = gallery[i];
          if (g.existingId) {
            if (g.sortChanged || g.originalOrder !== i) {
              const { error } = await db.from('news_photos').update({ sort_order: i }).eq('id', g.existingId);
              if (error) throw error;
            }
          } else {
            const { error } = await db.from('news_photos').insert({ news_id: newsId, photo_url: g.url, sort_order: i });
            if (error) throw error;
          }
        }
      } catch (err) {
        galleryWarning = ' لكن تعذر حفظ بعض الصور الإضافية: ' + (err.message || err) + ' (تأكد من تنفيذ ملف SQL النهائي).';
      }

      resetNewsForm();
      newsMsg((editId ? 'تم تحديث الخبر بنجاح.' : 'تم نشر الخبر بنجاح، وأصبح ظاهرًا في صفحة الأخبار.') + galleryWarning, galleryWarning ? 'error' : 'success');
      loadNews();
    } catch (err) {
      console.error('news publish error', err);
      newsMsg('لم يتم نشر الخبر: ' + (err.message || err), 'error');
      btn.textContent = originalLabel;
    } finally {
      publishing = false; btn.disabled = false;
      if (btn.textContent === 'جارٍ النشر…') btn.textContent = originalLabel;
    }
  }

  if ($('news-form')) {
    if (!db) {
      $('news-form').addEventListener('submit', ev => { ev.preventDefault(); newsMsg('تعذر الاتصال بقاعدة البيانات. تحقق من الإنترنت وأعد تحميل الصفحة.', 'error'); });
    } else {
      $('news-form').addEventListener('submit', submitNews);
    }
  }
  window.addEventListener('unhandledrejection', ev => { if ($('news-form') && publishing) console.error('unhandled', ev.reason); });

  // ---------- الحالات الخيرية (كما هي) ----------
  $('charity-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      if (!await isAdminOnly()) throw new Error('سجّل الدخول بحساب المدير أولاً.');
      const image = await upload($('charity-image-file').files[0], 'editorial/charity');
      const payload = { title: $('charity-title').value.trim(), details: $('charity-details').value.trim(), image_url: image, donation_method: $('charity-method').value.trim(), donation_details: $('charity-donation-details').value.trim(), contact_info: $('charity-contact').value.trim(), status: 'published' };
      const { error } = await db.from('charity_cases').insert(payload);
      if (error) throw error;
      $('charity-form').reset(); $('charity-image-preview').hidden = true;
      msg('تم نشر الحالة الخيرية.'); loadCharity();
    } catch (err) { msg('لم يتم نشر الحالة: ' + err.message); }
  });

  // ---------- القوائم ----------
  async function loadNews() {
    const box = $('admin-news-list'); if (!box) return;
    const { data, error } = await db.from('news').select('id,title,published_at,status').order('published_at', { ascending: false }).limit(40);
    const views = error ? {} : await newsViews((data || []).map(n => n.id));
    box.innerHTML = error ? `تعذر التحميل: ${esc(error.message)}` : (data || []).map(n => `<div class="admin-item"><span><b>${esc(n.title)}</b><br><small>${n.published_at ? new Date(n.published_at).toLocaleString('ar-EG') : ''}</small> <small>· 👁 ${views[n.id] || 0} مشاهدة</small></span><span><button data-edit-news="${esc(n.id)}">تعديل</button> <button data-delete-news="${esc(n.id)}">حذف الخبر</button></span></div>`).join('') || 'لا توجد أخبار.';
    box.querySelectorAll('[data-edit-news]').forEach(b => b.onclick = () => editNews(b.dataset.editNews));
    box.querySelectorAll('[data-delete-news]').forEach(b => b.onclick = async () => {
      if (!confirm('حذف هذا الخبر نهائيًا؟')) return;
      const { error } = await db.from('news').delete().eq('id', b.dataset.deleteNews);
      newsMsg(error ? 'تعذر الحذف: ' + error.message : 'تم حذف الخبر.', error ? 'error' : 'success'); loadNews();
    });
  }
  async function newsViews(ids) {
    if (!ids.length) return {};
    const { data } = await db.from('content_views').select('item_id,views').eq('kind', 'news').in('item_id', ids);
    return Object.fromEntries((data || []).map(v => [v.item_id, v.views]));
  }
  async function editNews(id) {
    const { data: n, error } = await db.from('news').select('*').eq('id', id).single();
    if (error) { newsMsg(error.message, 'error'); return; }
    resetNewsForm();
    $('news-edit-id').value = n.id;
    $('news-title').value = n.title || ''; $('news-excerpt').value = n.excerpt || ''; $('news-content').value = n.content || '';
    await loadNewsCategories(false);
    $('news-category').value = n.category_id || '';
    $('news-date').value = toLocalInput(n.published_at); $('news-updated-date').value = toLocalInput(n.updated_at);
    $('news-byline-type').value = n.byline_type || 'editor'; $('news-byline-name').value = n.byline_name || '';
    $('news-breaking').checked = !!n.is_breaking;
    const p = $('news-image-preview'); p.dataset.current = n.image_url || ''; p.src = n.image_url || ''; p.hidden = !n.image_url;
    const { data: photos, error: pe } = await db.from('news_photos').select('id,photo_url,sort_order').eq('news_id', n.id).order('sort_order', { ascending: true });
    if (pe) newsMsg('تعذر تحميل صور المعرض: ' + pe.message, 'error');
    gallery = (photos || []).map((ph, i) => ({ key: keyOf(), existingId: ph.id, url: ph.photo_url, originalOrder: ph.sort_order, sortChanged: ph.sort_order !== i }));
    renderGallery();
    $('news-form').querySelector('button[type=submit]').textContent = 'حفظ تعديل الخبر';
    const cancel = $('news-cancel-edit'); if (cancel) cancel.hidden = false;
    newsMsg('أنت تعدّل خبرًا منشورًا. غيّر ما تريد ثم اضغط «حفظ تعديل الخبر».', 'info');
    $('news-form').scrollIntoView({ behavior: 'smooth' });
  }
  async function loadCharity() {
    const box = $('admin-charity-list'); if (!box) return;
    const { data, error } = await db.from('charity_cases').select('id,title,created_at,status').order('created_at', { ascending: false }).limit(40);
    box.innerHTML = error ? `تعذر التحميل: ${esc(error.message)}` : (data || []).map(c => `<div class="admin-item"><span><b>${esc(c.title)}</b><br><small>${c.created_at ? new Date(c.created_at).toLocaleString('ar-EG') : ''}</small></span><button data-delete-charity="${esc(c.id)}">حذف الحالة</button></div>`).join('') || 'لا توجد حالات منشورة.';
    box.querySelectorAll('[data-delete-charity]').forEach(b => b.onclick = async () => {
      if (!confirm('حذف هذه الحالة؟')) return;
      const { error } = await db.from('charity_cases').delete().eq('id', b.dataset.deleteCharity);
      msg(error ? error.message : 'تم حذف الحالة.'); loadCharity();
    });
  }

  // ---------- التشغيل: عند التحميل وعند تسجيل الدخول لاحقًا (بدون إعادة تحميل الصفحة) ----------
  let booted = false;
  async function boot() {
    await loadNewsCategories(true);
    const a = await currentEditor();
    if (a) {
      const n = $('admin-user-badge'); if (n) n.textContent = 'مرحبًا، ' + (a.profile.display_name || a.user.email);
      loadNews(); loadCharity();
    }
  }
  if (db) {
    document.addEventListener('DOMContentLoaded', () => { booted = true; boot(); });
    db.auth.onAuthStateChange((event) => { if (booted && ['SIGNED_IN', 'TOKEN_REFRESHED'].includes(event)) setTimeout(boot, 0); });
    if (document.readyState !== 'loading' && !booted) { booted = true; boot(); }
  }
})();
