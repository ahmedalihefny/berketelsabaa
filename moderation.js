// لوحة اعتماد الأنشطة الجديدة + مفتاح النشر التلقائي (تظهر للمدير فقط داخل admin.html)
(function(){
  const db=window.portalDb; if(!db) return;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safe=v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}};
  let box;
  function mount(){
    const panel=document.getElementById('ads-panel'); if(!panel||panel.hidden||box) return;
    box=document.createElement('section'); box.className='admin-box';
    box.innerHTML='<h2>مراجعة الأنشطة الجديدة</h2><label class="check-row"><input type="checkbox" id="auto-publish-toggle"> النشر التلقائي للأنشطة الجديدة (بدون مراجعة)</label><label class="check-row"><input type="checkbox" id="ad-placeholder-toggle"> إظهار مربع «أعلن هنا» في الصفحات عند عدم وجود إعلان</label><p id="mod-msg" class="detail-meta"></p><div id="pending-list" class="admin-list">جارٍ التحميل…</div>';
    panel.prepend(box);
    document.getElementById('auto-publish-toggle').addEventListener('change',async e=>{
      const {error}=await db.from('site_settings').update({auto_publish:e.target.checked}).eq('id',true);
      say(error?('تعذر الحفظ: '+error.message):(e.target.checked?'تم تفعيل النشر التلقائي.':'تم إيقاف النشر التلقائي: الأنشطة الجديدة تنتظر اعتمادك.'));
    });
    document.getElementById('ad-placeholder-toggle').addEventListener('change',async e=>{
      const {error}=await db.from('site_settings').update({show_ad_placeholder:e.target.checked}).eq('id',true);
      say(error?('تعذر الحفظ: '+error.message+' (شغّل ملف SQL النهائي)'):(e.target.checked?'سيظهر مربع «أعلن هنا» عند غياب الإعلان.':'لن يظهر أي مربع عند غياب الإعلان.'));
    });
    load();
  }
  function say(t){const m=document.getElementById('mod-msg'); if(m) m.textContent=t;}
  async function load(){
    const {data:st}=await db.from('site_settings').select('*').eq('id',true).maybeSingle();
    document.getElementById('auto-publish-toggle').checked=st?.auto_publish!==false;
    document.getElementById('ad-placeholder-toggle').checked=st?.show_ad_placeholder!==false;
    const {data,error}=await db.from('businesses').select('id,name,phone,address,description,cover_image_url,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(50);
    const list=document.getElementById('pending-list');
    if(error){list.textContent='تعذر تحميل الطلبات: '+error.message;return;}
    list.innerHTML=(data||[]).map(b=>`<div class="admin-item"><span>${safe(b.cover_image_url)?`<img src="${esc(safe(b.cover_image_url))}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:8px;vertical-align:middle;margin-inline-end:8px">`:''}<b>${esc(b.name)}</b> — ${esc(b.phone)} — ${esc(b.address||'')}</span><span><button data-act="approve" data-id="${esc(b.id)}">اعتماد</button> <button data-act="reject" data-id="${esc(b.id)}">رفض</button></span></div>`).join('')||'لا توجد أنشطة بانتظار المراجعة.';
  }
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('#pending-list button[data-act]'); if(!btn) return;
    const id=btn.dataset.id, act=btn.dataset.act;
    if(act==='reject'&&!confirm('رفض هذا النشاط وإخفاؤه؟')) return;
    const {error}=await db.from('businesses').update(act==='approve'?{status:'published',published_at:new Date().toISOString()}:{status:'rejected'}).eq('id',id);
    say(error?('تعذر التنفيذ: '+error.message):(act==='approve'?'تم اعتماد النشاط ونشره.':'تم رفض النشاط.'));
    load();
  });
  setInterval(mount,800);
})();
