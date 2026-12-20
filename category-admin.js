// إدارة أقسام الدليل: إضافة، تعديل الاسم/الأيقونة/الترتيب، إخفاء، نقل المحلات لقسم آخر، حذف.
// تعديل اسم القسم ينعكس تلقائيًا على كل محلاته لأن المحل مرتبط بالقسم بمعرّفه (category_id) وليس باسمه.
(() => {
  'use strict';
  const db = window.portalDb;
  if (!db) return;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  let cats = [], counts = {}, editingId = null, busy = false;

  function msg(text, kind) { const m = $('cat-msg'); if (!m) return; m.textContent = text; m.className = 'form-status' + (kind ? ' ' + kind : ''); m.hidden = !text; if (text && kind) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  const friendly = e => { const m = String(e?.message || e || ''); return /row-level security|permission denied/i.test(m) ? 'لا توجد صلاحية للتعديل على الأقسام. شغّل ملف supabase-final-update.sql (القسم 12) ثم أعد المحاولة.' : /duplicate key|unique/i.test(m) ? 'يوجد قسم بنفس الاسم.' : m; };
  async function isAdmin() {
    const { data: { user } } = await db.auth.getUser(); if (!user) return false;
    const { data } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
    return data?.role === 'admin';
  }

  async function load() {
    const box = $('category-admin-list'); if (!box) return;
    const [c, b] = await Promise.all([
      db.from('business_categories').select('*').order('sort_order', { ascending: true }),
      db.from('businesses').select('category_id').limit(5000)
    ]);
    if (c.error) { box.textContent = 'تعذر تحميل الأقسام: ' + c.error.message; return; }
    cats = (c.data || []).sort((x, y) => (x.sort_order ?? 100) - (y.sort_order ?? 100) || String(x.name).localeCompare(String(y.name), 'ar'));
    counts = {}; (b.data || []).forEach(r => { counts[r.category_id] = (counts[r.category_id] || 0) + 1; });
    draw();
  }
  function draw() {
    const box = $('category-admin-list');
    box.innerHTML = cats.map(c => {
      const n = counts[c.id] || 0, active = c.is_active !== false;
      if (editingId === String(c.id)) {
        const others = cats.filter(x => x.id !== c.id);
        return `<div class="admin-item cat-edit" data-id="${esc(c.id)}"><span style="flex:1;min-width:240px">
          <div class="admin-row"><div><label>الاسم</label><input data-f="name" value="${esc(c.name)}" maxlength="90"></div><div><label>الأيقونة</label><input data-f="icon" value="${esc(c.icon || '')}" maxlength="8"></div><div><label>الترتيب</label><input data-f="sort" type="number" min="0" max="9999" value="${esc(c.sort_order ?? 100)}"></div></div>
          ${n ? `<p class="detail-meta">يوجد ${n} نشاط في هذا القسم. يمكنك نقلهم إلى قسم آخر:</p><select data-f="moveTo"><option value="">— اختر القسم —</option>${others.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select> <button type="button" data-act="move">نقل المحلات</button>` : ''}
          </span><span class="admin-actions"><button type="button" data-act="save">حفظ</button><button type="button" data-act="cancel">إلغاء</button></span></div>`;
      }
      return `<div class="admin-item" data-id="${esc(c.id)}"><span>${esc(c.icon || '✦')} <b>${esc(c.name)}</b> <span class="mini-tag ${active ? 'st-published' : 'st-hidden'}">${active ? 'ظاهر' : 'مخفي'}</span><br><small>${n} نشاط · الترتيب ${esc(c.sort_order ?? 100)}</small></span>
        <span class="admin-actions"><button type="button" data-act="edit">تعديل الاسم</button><button type="button" data-act="toggle">${active ? 'إخفاء' : 'إظهار'}</button><button type="button" data-act="del">حذف</button></span></div>`;
    }).join('') || 'لا توجد أقسام بعد.';
  }

  async function add(e) {
    e.preventDefault(); if (busy) return;
    const name = $('category-name').value.trim().replace(/\s+/g, ' '), icon = $('category-icon').value.trim() || '✦';
    if (name.length < 2) return msg('اكتب اسم القسم (حرفان على الأقل).', 'error');
    if (cats.some(c => norm(c.name) === norm(name))) return msg('يوجد قسم بهذا الاسم بالفعل.', 'error');
    busy = true;
    try {
      const sort = Math.max(0, ...cats.map(c => Number(c.sort_order) || 0)) + 1;
      const row = { name, icon, is_active: true, sort_order: sort };
      let { error } = await db.from('business_categories').insert(row);
      if (error && /slug/i.test(error.message)) ({ error } = await db.from('business_categories').insert({ ...row, slug: 'c-' + Date.now().toString(36) }));
      if (error) throw error;
      $('category-form').reset(); msg('تمت إضافة القسم «' + name + '» وهو متاح الآن في الموقع ونموذج إضافة النشاط.', 'success'); await load();
    } catch (err) { msg('تعذر إضافة القسم: ' + friendly(err), 'error'); } finally { busy = false; }
  }

  async function onClick(e) {
    const btn = e.target.closest('button[data-act]'); if (!btn || busy) return;
    const row = btn.closest('.admin-item'), id = row.dataset.id, c = cats.find(x => String(x.id) === id), act = btn.dataset.act;
    try {
      if (act === 'edit') { editingId = id; return draw(); }
      if (act === 'cancel') { editingId = null; return draw(); }
      if (act === 'toggle') {
        const { error } = await db.from('business_categories').update({ is_active: c.is_active === false }).eq('id', id);
        if (error) throw error; msg(c.is_active === false ? 'تم إظهار القسم.' : 'تم إخفاء القسم من الموقع (محلاته تبقى كما هي).', 'success'); return load();
      }
      if (act === 'save') {
        const name = row.querySelector('[data-f=name]').value.trim().replace(/\s+/g, ' '), icon = row.querySelector('[data-f=icon]').value.trim() || '✦', sort = Number(row.querySelector('[data-f=sort]').value);
        if (name.length < 2) return msg('اسم القسم مطلوب.', 'error');
        if (cats.some(x => x.id !== c.id && norm(x.name) === norm(name))) return msg('يوجد قسم آخر بنفس الاسم.', 'error');
        busy = true;
        const { error } = await db.from('business_categories').update({ name, icon, sort_order: Number.isFinite(sort) ? sort : 100 }).eq('id', id);
        busy = false; if (error) throw error;
        editingId = null; const n = counts[c.id] || 0;
        msg('تم الحفظ' + (n ? ` وتحدّث اسم القسم تلقائيًا في ${n} نشاط.` : '.'), 'success'); return load();
      }
      if (act === 'move') {
        const to = row.querySelector('[data-f=moveTo]').value; if (!to) return msg('اختر القسم الذي ستُنقل إليه المحلات.', 'error');
        const target = cats.find(x => String(x.id) === to), n = counts[c.id] || 0;
        if (!confirm(`نقل ${n} نشاط من «${c.name}» إلى «${target.name}»؟`)) return;
        busy = true; const { error } = await db.from('businesses').update({ category_id: to }).eq('category_id', id); busy = false;
        if (error) throw error; msg(`تم نقل ${n} نشاط إلى «${target.name}».`, 'success'); return load();
      }
      if (act === 'del') {
        const n = counts[c.id] || 0;
        if (n) return msg(`لا يمكن حذف «${c.name}» لأن فيه ${n} نشاط. انقلهم إلى قسم آخر من «تعديل الاسم» أو اكتفِ بالإخفاء.`, 'error');
        if (!confirm('حذف القسم «' + c.name + '» نهائيًا؟')) return;
        const { error } = await db.from('business_categories').delete().eq('id', id);
        if (error) throw error; msg('تم حذف القسم.', 'success'); return load();
      }
    } catch (err) { busy = false; msg('تعذر التنفيذ: ' + friendly(err), 'error'); }
  }

  function mount() {
    const form = $('category-form'); if (!form || form.dataset.ready) return;
    form.dataset.ready = '1';
    form.addEventListener('submit', add);
    form.insertAdjacentHTML('beforebegin', '<div id="cat-msg" class="form-status" role="status" hidden></div>');
    $('category-admin-list').addEventListener('click', onClick);
  }
  async function boot() { if (!await isAdmin()) return; mount(); load(); }
  document.addEventListener('DOMContentLoaded', boot);
  db.auth.onAuthStateChange(ev => { if (['SIGNED_IN', 'TOKEN_REFRESHED'].includes(ev)) setTimeout(boot, 0); });
  if (document.readyState !== 'loading') boot();
})();
