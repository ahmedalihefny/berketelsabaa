// إدارة الأنشطة والمشاريع للمدير: بحث، تعديل أي خطأ، إخفاء/اعتماد، تثبيت، حذف، إدارة الصور، وعرض المشاهدات.
(() => {
  'use strict';
  const db = window.portalDb;
  if (!db) return;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const STATUS = { published: 'منشور', pending: 'بانتظار المراجعة', hidden: 'مخفي', rejected: 'مرفوض', draft: 'مسودة' };
  const FB_RE = /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)(\/|$)/i;
  let cats = [], rows = [], editing = null, galleryItems = [], busy = false;

  const say = (t, kind) => { const m = $('biz-msg'); if (!m) return; m.textContent = t; m.className = 'form-status' + (kind ? ' ' + kind : ''); m.hidden = !t; if (t && kind) m.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  async function isAdmin() {
    const { data: { user } } = await db.auth.getUser(); if (!user) return false;
    const { data } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
    return data?.role === 'admin';
  }
  async function toJpeg(file, maxSide = 1600) {
    try {
      const bmp = await createImageBitmap(file), r = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
      if (blob) return new File([blob], 'img.jpg', { type: 'image/jpeg' });
    } catch {}
    return file;
  }
  async function upload(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('الصورة يجب أن تكون JPG أو PNG أو WEBP.');
    const f = await toJpeg(file);
    if (f.size > 5 * 1024 * 1024) throw new Error('حجم الصورة أكبر من 5 ميجابايت.');
    const path = `editorial/business/${crypto.randomUUID()}.${f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'}`;
    const { error } = await db.storage.from('portal-media').upload(path, f, { contentType: f.type, upsert: false });
    if (error) throw new Error('تعذر رفع الصورة: ' + error.message);
    return db.storage.from('portal-media').getPublicUrl(path).data.publicUrl;
  }

  function mount() {
    const host = $('business-admin-v2'); if (!host || host.dataset.ready) return;
    host.dataset.ready = '1';
    host.innerHTML = `
      <div id="biz-msg" class="form-status" role="status" hidden></div>
      <div class="admin-row"><div><input id="biz-search" type="search" placeholder="ابحث باسم النشاط أو الهاتف…"></div>
        <div><select id="biz-status"><option value="">كل الحالات</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
      <div id="biz-list" class="admin-list">جارٍ التحميل…</div>
      <form id="biz-form" class="portal-form" hidden novalidate>
        <h3 id="biz-form-title">تعديل النشاط</h3>
        <label>اسم النشاط *</label><input id="bf-name" maxlength="150">
        <label>اسم صاحب النشاط</label><input id="bf-owner" maxlength="120">
        <div class="admin-row"><div><label>رقم الهاتف *</label><input id="bf-phone" type="tel" placeholder="+201012345678"></div><div><label>واتساب</label><input id="bf-wa" type="tel" placeholder="+201012345678"></div></div>
        <label>القسم</label><select id="bf-cat"></select>
        <label>العنوان</label><input id="bf-address" maxlength="250">
        <label>الوصف</label><textarea id="bf-desc" rows="4" maxlength="1500"></textarea>
        <label>رابط الموقع على الخريطة</label><input id="bf-loc" type="url" placeholder="https://maps.app.goo.gl/…">
        <label>رابط صفحة فيسبوك للنشاط</label><input id="bf-fb" type="url" placeholder="https://www.facebook.com/…">
        <label>الحالة</label><select id="bf-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label>الصورة الرئيسية (اختر صورة لاستبدالها)</label><input id="bf-cover" type="file" accept="image/jpeg,image/png,image/webp"><img id="bf-cover-prev" class="upload-preview" alt="" hidden>
        <label>صور المعرض والمنيو</label><div id="bf-gallery" class="gal-admin-grid"></div>
        <label>إضافة صور للمعرض</label><input id="bf-gallery-files" type="file" accept="image/jpeg,image/png,image/webp" multiple>
        <p><button type="submit" id="bf-save">حفظ التعديلات</button> <button type="button" id="bf-cancel" class="btn outline-dark">إلغاء</button></p>
      </form>`;
    $('biz-search').addEventListener('input', debounce(load));
    $('biz-status').addEventListener('change', load);
    $('biz-form').addEventListener('submit', save);
    $('bf-cancel').addEventListener('click', closeForm);
    $('bf-cover').addEventListener('change', () => { const f = $('bf-cover').files[0], p = $('bf-cover-prev'); if (f) { p.src = URL.createObjectURL(f); p.hidden = false; } });
    $('bf-gallery').addEventListener('click', e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      const it = galleryItems.find(x => x.key === b.dataset.del); if (!it) return;
      if (it.id) it.removed = true; else galleryItems = galleryItems.filter(x => x !== it);
      drawGallery();
    });
    $('bf-gallery-files').addEventListener('change', () => {
      for (const f of $('bf-gallery-files').files) galleryItems.push({ key: 'n' + Math.random().toString(36).slice(2), file: f, url: URL.createObjectURL(f), type: 'gallery' });
      $('bf-gallery-files').value = ''; drawGallery();
    });
    $('biz-list').addEventListener('click', onListClick);
  }
  const debounce = (fn, ms = 300) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };

  async function load() {
    const box = $('biz-list'); if (!box) return;
    let q = db.from('businesses').select('id,name,address,phone,status,is_pinned,created_at,published_at').order('created_at', { ascending: false }).limit(80);
    const st = $('biz-status').value; if (st) q = q.eq('status', st);
    const term = $('biz-search').value.trim().replace(/[%,()*\\]/g, ' ');
    if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%`);
    const { data, error } = await q;
    if (error) { box.textContent = 'تعذر تحميل الأنشطة: ' + error.message; return; }
    rows = data || [];
    const views = await loadViews(rows.map(r => r.id));
    box.innerHTML = rows.map(b => `<div class="admin-item" data-id="${esc(b.id)}"><span><b>${esc(b.name)}</b> <span class="mini-tag st-${esc(b.status)}">${esc(STATUS[b.status] || b.status)}</span><br><small>${esc(b.address || 'بدون عنوان')} · ${esc(b.phone || '')} · 👁 ${views[b.id] || 0} مشاهدة</small></span>
      <span class="admin-actions"><button type="button" data-act="edit">تعديل</button>${b.status === 'pending' ? '<button type="button" data-act="approve">اعتماد</button>' : ''}<button type="button" data-act="toggle">${b.status === 'published' ? 'إخفاء' : 'نشر'}</button><button type="button" data-act="pin">${b.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}</button><button type="button" data-act="del">حذف</button></span></div>`).join('') || 'لا توجد أنشطة مطابقة.';
  }
  async function loadViews(ids) {
    if (!ids.length) return {};
    const { data } = await db.from('content_views').select('item_id,views').eq('kind', 'business').in('item_id', ids);
    return Object.fromEntries((data || []).map(v => [v.item_id, v.views]));
  }
  async function onListClick(e) {
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    const id = btn.closest('.admin-item').dataset.id, row = rows.find(r => String(r.id) === id), act = btn.dataset.act;
    if (act === 'edit') return openForm(id);
    let res;
    if (act === 'approve') res = await db.from('businesses').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', id);
    else if (act === 'toggle') res = await db.from('businesses').update(row.status === 'published' ? { status: 'hidden' } : { status: 'published', published_at: row.published_at || new Date().toISOString() }).eq('id', id);
    else if (act === 'pin') res = await db.from('businesses').update({ is_pinned: !row.is_pinned }).eq('id', id);
    else if (act === 'del') {
      if (!confirm('حذف «' + row.name + '» نهائيًا مع صوره؟ (يمكنك الاكتفاء بإخفائه)')) return;
      res = await db.from('businesses').delete().eq('id', id);
      if (res.error) { say('تعذر الحذف: ' + res.error.message + ' — جرّب «إخفاء» بدل الحذف.', 'error'); return; }
    }
    if (res?.error) return say('تعذر التنفيذ: ' + res.error.message, 'error');
    say('تم التنفيذ.', 'success'); load();
  }

  async function openForm(id) {
    const [{ data: b, error }, { data: media }] = await Promise.all([
      db.from('businesses').select('*').eq('id', id).maybeSingle(),
      db.from('business_media').select('id,media_url,media_type').eq('business_id', id)
    ]);
    if (error || !b) return say('تعذر تحميل بيانات النشاط.', 'error');
    if (!cats.length) { const r = await db.from('business_categories').select('id,name').order('name'); cats = r.data || []; }
    editing = b;
    $('bf-cat').innerHTML = cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    $('bf-name').value = b.name || ''; $('bf-owner').value = b.owner_name || ''; $('bf-phone').value = b.phone || ''; $('bf-wa').value = b.whatsapp || '';
    $('bf-cat').value = b.category_id || ''; $('bf-address').value = b.address || ''; $('bf-desc').value = b.description || '';
    $('bf-loc').value = b.location_url || ''; $('bf-fb').value = b.facebook_url || ''; $('bf-status').value = b.status || 'published';
    $('bf-cover').value = ''; const p = $('bf-cover-prev'); p.src = b.cover_image_url || ''; p.hidden = !b.cover_image_url;
    galleryItems = (media || []).map(m => ({ key: String(m.id), id: m.id, url: m.media_url, type: m.media_type }));
    drawGallery();
    $('biz-form-title').textContent = 'تعديل: ' + (b.name || '');
    $('biz-form').hidden = false; $('biz-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function closeForm() { $('biz-form').hidden = true; editing = null; galleryItems = []; }
  function drawGallery() {
    $('bf-gallery').innerHTML = galleryItems.filter(x => !x.removed).map(x => `<figure class="gal-item"><img src="${esc(x.url)}" alt=""><figcaption>${x.type === 'menu' ? 'منيو' : 'معرض'}</figcaption><div class="gal-tools"><button type="button" data-del="${esc(x.key)}" aria-label="حذف">✕</button></div></figure>`).join('') || '<small>لا توجد صور إضافية.</small>';
  }

  async function save(e) {
    e.preventDefault(); if (busy || !editing) return;
    const btn = $('bf-save'); busy = true; btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
    try {
      const name = $('bf-name').value.trim(), phone = $('bf-phone').value.trim(), wa = $('bf-wa').value.trim();
      const loc = $('bf-loc').value.trim(), fb = $('bf-fb').value.trim();
      if (name.length < 2) throw new Error('اسم النشاط مطلوب.');
      if (!/^\+?[0-9]{8,15}$/.test(phone.replace(/\s/g, ''))) throw new Error('رقم الهاتف غير صحيح.');
      if (wa && !/^\+?[0-9]{8,15}$/.test(wa.replace(/\s/g, ''))) throw new Error('رقم الواتساب غير صحيح.');
      if (loc && !/^https:\/\//i.test(loc)) throw new Error('رابط الموقع يجب أن يبدأ بـ https://');
      if (fb && !FB_RE.test(fb)) throw new Error('رابط فيسبوك يجب أن يكون من facebook.com');
      const payload = { name, owner_name: $('bf-owner').value.trim() || null, phone: phone.replace(/\s/g, ''), whatsapp: wa ? wa.replace(/\s/g, '') : null, category_id: $('bf-cat').value || editing.category_id, address: $('bf-address').value.trim(), description: $('bf-desc').value.trim() || null, location_url: loc || null, facebook_url: fb || null, status: $('bf-status').value };
      if (payload.status === 'published' && !editing.published_at) payload.published_at = new Date().toISOString();
      const cover = $('bf-cover').files[0];
      if (cover) payload.cover_image_url = await upload(cover);
      const { error } = await db.from('businesses').update(payload).eq('id', editing.id);
      if (error) throw new Error('تعذر حفظ التعديلات: ' + error.message);
      const removed = galleryItems.filter(x => x.removed && x.id).map(x => x.id);
      if (removed.length) { const r = await db.from('business_media').delete().in('id', removed); if (r.error) throw new Error('تعذر حذف بعض الصور: ' + r.error.message); }
      for (const it of galleryItems.filter(x => x.file)) {
        const url = await upload(it.file);
        const r = await db.from('business_media').insert({ business_id: editing.id, media_url: url, media_type: 'gallery' });
        if (r.error) throw new Error('تعذر حفظ صورة المعرض: ' + r.error.message);
      }
      closeForm(); say('تم حفظ تعديلات النشاط بنجاح ✅', 'success'); load();
    } catch (err) { say(err.message || String(err), 'error'); }
    finally { busy = false; btn.disabled = false; btn.textContent = 'حفظ التعديلات'; }
  }

  async function boot() { if (!await isAdmin()) return; mount(); load(); }
  document.addEventListener('DOMContentLoaded', boot);
  db.auth.onAuthStateChange(ev => { if (['SIGNED_IN', 'TOKEN_REFRESHED'].includes(ev)) setTimeout(boot, 0); });
  if (document.readyState !== 'loading') boot();
})();
