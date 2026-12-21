(() => {
  'use strict';
  const db = window.portalDb;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl = v => { try { const u = new URL(v, location.href); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const dateFmt = d => d ? new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const digits = v => String(v || '').replace(/\D/g, '');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  const PAGE = 12, WA = '201092094265';
  const icon = (id, cls = 'ni') => `<svg class="${cls}"><use href="#${id}"/></svg>`;
  const pic = (url, alt = '') => { const u = url ? safeUrl(url) : ''; return u ? `<img class="pic" src="${esc(u)}" alt="${esc(alt)}" loading="lazy" decoding="async">` : '<div class="pic"></div>'; };
  const skeleton = n => Array.from({ length: n }, () => '<div class="skeleton"></div>').join('');
  const debounce = (fn, ms = 350) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const clean = s => String(s || '').trim().replace(/[%,()*\\]/g, ' ').slice(0, 60);
  const failBox = (el, retry) => { el.innerHTML = '<div class="error">تعذر تحميل البيانات. تأكد من الاتصال بالإنترنت.<br><button type="button">إعادة المحاولة</button></div>'; el.querySelector('button').onclick = retry; };
  function toast(t) { const x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { x.hidden = true; }, 2400); }
  const timeAgo = ms => { const s = Math.max(1, Math.round((Date.now() - ms) / 1000)); if (s < 60) return 'الآن'; const m = Math.round(s / 60); if (m < 60) return `منذ ${m} دقيقة`; const h = Math.round(m / 60); if (h < 24) return `منذ ${h} ساعة`; const d = Math.round(h / 24); return d < 30 ? `منذ ${d} يوم` : dateFmt(ms); };

  const LOGO = '<span class="lion"><img src="assets/lion-logo.jpg" alt="شعار بوابة بركة السبع"></span>';

  // ---------- المفضلة (محلية على الجهاز) ----------
  let fav = {}; try { fav = JSON.parse(store.get('bs_fav') || '{}') || {}; } catch { fav = {}; }
  ['shop', 'news', 'market'].forEach(k => { fav[k] = Array.isArray(fav[k]) ? fav[k].map(String) : []; });
  const isFav = (t, id) => fav[t].includes(String(id));
  const favCount = () => fav.shop.length + fav.news.length + fav.market.length;
  const favBtn = (t, id) => `<button type="button" class="fav${isFav(t, id) ? ' on' : ''}" data-fav="${t}:${esc(id)}" aria-pressed="${isFav(t, id)}" aria-label="إضافة إلى المفضلة">${icon('i-heart')}</button>`;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fav]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const [t, id] = b.dataset.fav.split(':');
    const on = !isFav(t, id);
    fav[t] = on ? [...fav[t], id] : fav[t].filter(x => x !== id);
    store.set('bs_fav', JSON.stringify(fav));
    document.querySelectorAll(`[data-fav="${t}:${id}"]`).forEach(x => { x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    toast(on ? 'تمت الإضافة إلى المفضلة ⭐' : 'تمت الإزالة من المفضلة');
    if (currentName === 'favorites' && !on) { const c = b.closest('.card,.mini'); c && c.remove(); }
  }, true);

  // ---------- التوجيه ----------
  const view = $('view'), top = $('topbar');
  let currentName = 'home', timers = [];
  const clearTimers = () => { timers.forEach(clearInterval); timers = []; };
  const NAV_OF = { home: 'home', categories: 'categories', news: 'categories', shops: 'categories', market: 'categories', charity: 'categories', notifications: 'notifications', favorites: 'favorites', account: 'account' };
  const TITLES = { categories: 'الأقسام', news: 'الأخبار والأحداث', shops: 'المحلات والخدمات', market: 'سوق البركة', charity: 'الحالات الخيرية', notifications: 'الإشعارات', favorites: 'المفضلة', account: 'حسابي' };
  const routes = {};
  function setTop(name, title) {
    const search = `<button type="button" class="icon-btn" data-open="search" aria-label="بحث">${icon('i-search')}</button>`;
    if (name === 'home') {
      top.className = 'topbar';
      top.innerHTML = `<button type="button" class="icon-btn" data-open="drawer" aria-label="القائمة">${icon('i-menu')}</button><div class="logo-wrap">${LOGO}<div class="logo-text"><span class="l1">بوابة</span><span class="l2">بركة السبع وقراها</span></div></div>${search}`;
    } else {
      top.className = 'topbar sub';
      top.innerHTML = `<button type="button" class="icon-btn" data-back aria-label="رجوع">${icon('i-back')}</button><div class="top-title">${esc(title)}</div>${search}`;
    }
  }
  function mount(html) { const s = document.createElement('section'); s.className = 'view'; s.innerHTML = html; view.replaceChildren(s); const p = AD_PAGE[currentName]; if (p && s.querySelector('.sec-ad')) sectionAd(s, p); return s; }
  function parseHash() { const [n, qs] = location.hash.slice(1).split('?'); return { name: routes[n] ? n : 'home', params: new URLSearchParams(qs || '') }; }
  async function route() {
    const { name, params } = parseHash();
    currentName = name; clearTimers();
    setTop(name, TITLES[name] || params.get('title') || '');
    document.querySelectorAll('.bottom-nav a').forEach(a => { const on = a.dataset.nav === NAV_OF[name]; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    window.scrollTo({ top: 0 });
    store.set('bs_last', location.hash);
    try { await routes[name](params); } catch (err) { console.error('route error', err); mount('<div class="error">حدث خطأ غير متوقع.<br><button type="button" onclick="location.reload()">إعادة التحميل</button></div>'); }
  }
  window.addEventListener('hashchange', route);
  document.addEventListener('click', e => {
    if (e.target.closest('[data-back]')) { history.length > 1 ? history.back() : (location.hash = '#home'); return; }
    const o = e.target.closest('[data-open]'); if (o) { openOverlay(o.dataset.open); return; }
    if (e.target.closest('[data-close]') || e.target.classList.contains('overlay')) closeOverlays();
    if (e.target.closest('.drawer-links a')) closeOverlays();
  });
  function openOverlay(w) { if (w === 'drawer') $('drawer').hidden = false; else { $('search-box').hidden = false; setTimeout(() => $('gsearch').focus(), 60); } }
  function closeOverlays() { $('drawer').hidden = true; $('search-box').hidden = true; }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeOverlays(); });

  // ---------- بطاقات مشتركة ----------
  const newsCard = n => `<article class="card"><a href="news.html?id=${encodeURIComponent(n.id)}">${pic(n.image_url, n.title)}<div class="body"><div class="meta">${n.is_breaking ? '<span class="tag">عاجل</span>' : ''}<span>${dateFmt(n.published_at)}</span></div><h3>${esc(n.title)}</h3><p>${esc((n.excerpt || '').slice(0, 130))}</p></div></a>${favBtn('news', n.id)}</article>`;
  const miniNews = n => `<article class="mini"><a class="txt" href="news.html?id=${encodeURIComponent(n.id)}"><h4>${esc(n.title)}</h4><small>${icon('i-bell').replace('class="ni"', 'class="ni" style="width:14px;height:14px"')}${dateFmt(n.published_at)}</small></a>${favBtn('news', n.id)}${safeUrl(n.image_url) ? `<a href="news.html?id=${encodeURIComponent(n.id)}" tabindex="-1"><img src="${esc(safeUrl(n.image_url))}" alt="" loading="lazy"></a>` : ''}</article>`;
  const shopCard = b => {
    const tel = digits(b.phone), wa = digits(b.whatsapp);
    return `<article class="card"><a href="business.html?id=${encodeURIComponent(b.id)}">${pic(b.cover_image_url, b.name)}<div class="body"><h3>${esc(b.name)}</h3><p>${esc(b.address || '')}</p></div></a>${favBtn('shop', b.id)}<div class="actions" style="padding:0 12px 12px">${tel ? `<a class="btn call" href="tel:+${esc(tel)}">${icon('i-phone')}اتصال</a>` : ''}${wa ? `<a class="btn wa" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">واتساب</a>` : ''}</div></article>`;
  };
  const marketCard = m => `<article class="card"><a href="market.html?id=${encodeURIComponent(m.id)}">${pic((m.image_urls || [])[0], m.title)}<div class="body"><div class="meta"><span>${m.item_condition === 'new' ? 'جديد' : 'مستعمل'}</span></div><h3>${esc(m.title)}</h3>${m.price != null ? `<div class="price">${Number(m.price).toLocaleString('ar-EG')} ج.م</div>` : ''}</div></a>${favBtn('market', m.id)}</article>`;
  const charityCard = c => {
    const contact = digits(c.contact_info);
    return `<article class="card charity-card">${pic(c.image_url, c.title)}<div class="body"><div class="meta"><span>${dateFmt(c.created_at)}</span></div><h3>${esc(c.title)}</h3><div class="charity-details">${esc(c.details)}</div><div class="charity-extra"><b>طريقة التبرع:</b> ${esc(c.donation_method)}${c.donation_details ? `<br>${esc(c.donation_details)}` : ''}${c.contact_info ? `<br><b>للتواصل:</b> ${esc(c.contact_info)}` : ''}</div><button type="button" class="toggle">عرض التفاصيل وطريقة التبرع</button>${contact.length >= 8 ? `<div class="actions"><a class="btn call" href="tel:+${esc(contact.replace(/^0/, '20'))}">${icon('i-phone')}اتصال</a></div>` : ''}</div></article>`;
  };
  async function paged(listEl, moreBtn, fetchPage, renderItem, emptyMsg) {
    let page = 0;
    async function load(more) {
      if (!more) { page = 0; listEl.innerHTML = skeleton(listEl.classList.contains('grid') ? 4 : 3); }
      const { data, error } = await fetchPage(page * PAGE, page * PAGE + PAGE - 1);
      if (error) return failBox(listEl, () => load(false));
      if (!more) listEl.innerHTML = '';
      if (!more && !data.length) listEl.innerHTML = `<div class="empty">${emptyMsg}</div>`;
      listEl.insertAdjacentHTML('beforeend', data.map(renderItem).join(''));
      moreBtn.hidden = data.length < PAGE; page++;
    }
    moreBtn.onclick = () => load(true);
    await load(false);
    return () => load(false);
  }

  // ---------- الرئيسية ----------
  const TILES = [
    ['#shops?kind=clinics', 't-blue', 't-steth', 'العيادات<br>والمراكز الطبية'],
    ['#market', 't-green', 't-cart', 'المتجر<br>وسوق البركة'],
    ['#charity', 't-pink', 't-charity', 'الحالات<br>الخيرية'],
    ['#shops?kind=restaurants', 't-lime', 't-food', 'المطاعم<br>والكافيهات'],
    ['#news', 't-purple', 't-news', 'الأخبار<br>والأحداث'],
    ['#shops', 't-orange', 't-store', 'المحلات<br>والخدمات']
  ];
  routes.home = async () => {
    const root = mount(`<p class="tagline">دليلك لمعرفة كل جديد .. والوصول لكل الخدمات</p>
      <div class="slider"><div class="slides" id="slides"><div class="slide"><img src="assets/header-banner.jpg" alt="بوابة بركة السبع وقراها"></div></div><div class="dots" id="dots"></div></div>
      <div class="cta-wrap"><a class="cta" href="add-business.html">${icon('i-mega')}أضف مشروعك أو محلك مجاناً</a></div>
      <div class="tiles">${TILES.map(t => `<a class="tile ${t[1]}" href="${t[0]}"><span class="ico"><svg class="ti"><use href="#${t[2]}"/></svg></span><span>${t[3]}</span></a>`).join('')}</div>
      <div class="sec-head"><span class="pill">${icon('i-mega')}أحدث الأخبار</span><a class="link" href="#news">عرض الكل ${icon('i-chev')}</a></div>
      <div id="home-news">${skeleton(2)}</div>`);
    setupSlider(root);
    if (!db) return failBox($('home-news'), () => route());
    const adsP = loadAppAds();
    const { data, error } = await db.from('news').select('id,title,image_url,published_at,is_breaking').eq('status', 'published').order('published_at', { ascending: false }).limit(3);
    if (currentName !== 'home') return;
    if (error) failBox($('home-news'), () => route());
    else $('home-news').innerHTML = data.length ? data.map(miniNews).join('') : '<div class="empty">لا توجد أخبار منشورة حاليًا.</div>';
    const list = await adsP; if (currentName !== 'home') return;
    if (list.length) {
      $('slides').innerHTML = list.map(slideOf).join('');
      setupSlider(root);
    }
  };
  // شرائح الواجهة = إعلانات المدير (مكان «واجهة التطبيق»)، وإن لم توجد فالصورة الافتراضية للموقع
  async function loadAppAds() {
    try {
      const { data, error } = await db.from('advertisements').select('*').eq('placement', 'app_slider').eq('active', true);
      if (error) return [];
      const now = new Date();
      return (data || []).filter(a => safeUrl(a.image_url) && (!a.start_date || new Date(a.start_date) <= now) && (!a.end_date || new Date(a.end_date + 'T23:59:59') >= now))
        .sort((x, y) => (x.sort_order || 0) - (y.sort_order || 0) || String(x.id).localeCompare(String(y.id)));
    } catch { return []; }
  }
  function slideOf(a) {
    const img = `<img src="${esc(safeUrl(a.image_url))}" alt="${esc(a.title || 'إعلان')}" loading="lazy"><span class="ad-chip">إعلان</span>${a.title ? `<div class="cap">${esc(a.title)}</div>` : ''}`;
    let href = a.target_url ? safeUrl(a.target_url) : '';
    if (!href) return `<div class="slide">${img}</div>`;
    const same = new URL(href).origin === location.origin;
    if (same) { const u = new URL(href); href = u.pathname.replace(/^\//, '') + u.search + u.hash; }
    return `<a class="slide" href="${esc(href)}"${same ? '' : ' target="_blank" rel="noopener sponsored"'}>${img}</a>`;
  }
  function setupSlider(root) {
    const slides = root.querySelector('#slides'), dots = root.querySelector('#dots'); if (!slides) return;
    const n = slides.children.length, dir = getComputedStyle(slides).direction === 'rtl' ? -1 : 1;
    dots.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('');
    const idx = () => Math.round(Math.abs(slides.scrollLeft) / (slides.clientWidth || 1));
    slides.onscroll = () => { const k = idx(); [...dots.children].forEach((d, i) => d.classList.toggle('on', i === k)); };
    let paused = false; slides.ontouchstart = () => { paused = true; }; slides.ontouchend = () => setTimeout(() => { paused = false; }, 4000);
    clearTimers();
    if (n > 1) timers.push(setInterval(() => { if (paused || document.hidden) return; slides.scrollTo({ left: dir * ((idx() + 1) % n) * slides.clientWidth, behavior: 'smooth' }); }, 4500));
  }

  // ---------- الأقسام ----------

  // ---------- مربع الإعلان أعلى كل قسم (تتحكم به الإدارة) ----------
  const AD_BOX = '<div class="sec-ad"></div>';
  const AD_PAGE = { news: 'news', shops: 'shops', categories: 'shops', market: 'market', charity: 'charity' };
  let adCache = null;
  async function getAdData() {
    if (adCache && Date.now() - adCache.at < 60000) return adCache;
    let list = [], settings = null;
    try {
      const [x, y] = await Promise.all([db.from('advertisements').select('*').eq('active', true), db.from('site_settings').select('*').eq('id', true).maybeSingle()]);
      list = x.data || []; settings = y.data;
    } catch {}
    adCache = { at: Date.now(), list, settings }; return adCache;
  }
  function slideForSection(a) {
    const img = `<img src="${esc(safeUrl(a.image_url))}" alt="${esc(a.title || 'إعلان')}" loading="lazy">`;
    let href = a.target_url ? safeUrl(a.target_url) : '';
    if (!href) return `<div class="sa-slide">${img}</div>`;
    const same = new URL(href).origin === location.origin;
    if (same) { const u = new URL(href); href = u.pathname.replace(/^\//, '') + u.search + u.hash; }
    return `<a class="sa-slide" href="${esc(href)}"${same ? '' : ' target="_blank" rel="noopener sponsored"'}>${img}</a>`;
  }
  async function sectionAd(root, page) {
    const host = root.querySelector('.sec-ad'); if (!host) return;
    const { list, settings } = await getAdData(); if (!host.isConnected) return;
    const now = new Date();
    const live = list.filter(a => (a.placement === 'section_' + page || a.placement === 'section_all') && safeUrl(a.image_url) && (!a.start_date || new Date(a.start_date) <= now) && (!a.end_date || new Date(a.end_date + 'T23:59:59') >= now))
      .sort((x, y) => (x.sort_order || 0) - (y.sort_order || 0) || String(x.id).localeCompare(String(y.id)));
    if (!live.length) {
      if (settings && settings.show_ad_placeholder === false) { host.remove(); return; }
      host.innerHTML = `<a class="sec-ad-ph" href="https://wa.me/${WA}?text=${encodeURIComponent('أرغب في الإعلان في تطبيق بوابة بركة السبع وقراها')}" target="_blank" rel="noopener">📢 أعلن هنا — احجز مساحتك الإعلانية</a>`; return;
    }
    host.innerHTML = `<div class="sa-track">${live.map(slideForSection).join('')}</div><span class="ad-chip">إعلان</span>${live.length > 1 ? `<div class="dots">${live.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}`;
    if (live.length < 2) return;
    const track = host.querySelector('.sa-track'), dots = [...host.querySelectorAll('.dots i')], dir = getComputedStyle(track).direction === 'rtl' ? -1 : 1;
    const idx = () => Math.round(Math.abs(track.scrollLeft) / (track.clientWidth || 1));
    track.onscroll = () => { const k = idx(); dots.forEach((d, i) => d.classList.toggle('on', i === k)); };
    timers.push(setInterval(() => { if (document.hidden) return; track.scrollTo({ left: dir * ((idx() + 1) % live.length) * track.clientWidth, behavior: 'smooth' }); }, 5000));
  }

  const EMOJI = [[/مطعم|كافي|حلويات|مأكولات/, '🍽️'], [/عياد|طب|صيدل|مستشف|معمل/, '🩺'], [/ملاب|أزياء|ازياء|ملبس/, '👗'], [/سوبر|بقال|خضار|فاكه|لحوم/, '🛒'], [/كهرب|سباك|صيانة|ورش|نجار|حداد/, '🔧'], [/تعليم|مدرس|حضان|دروس|كتب/, '🎓'], [/سيارات|ميكانيك|قطع غيار|موتوسيكل/, '🚗'], [/مواد بناء|عقار|مقاول/, '🏗️'], [/تجميل|حلاق|كوافير/, '💈'], [/هواتف|موبايل|كمبيوتر|إلكترون|الكترون/, '📱']];
  const emojiOf = n => (EMOJI.find(([re]) => re.test(n)) || [0, '🏪'])[1];
  routes.categories = async () => {
    const root = mount(`${AD_BOX}<div class="cat-grid"><a class="cat" href="#news"><span class="e">📰</span>الأخبار والأحداث</a><a class="cat" href="#market"><span class="e">🛒</span>سوق البركة</a><a class="cat" href="#charity"><span class="e">🤝</span>الحالات الخيرية</a><a class="cat" href="offers.html"><span class="e">🏷️</span>العروض</a></div><h2 style="color:var(--navy);margin:20px 0 0;font-size:1.1rem">أقسام المحلات والخدمات</h2><div class="cat-grid" id="cats">${skeleton(2)}</div>`);
    const { data: all, error } = await db.from('business_categories').select('id,name,is_active,sort_order').order('sort_order');
    const data = (all || []).filter(c => c.is_active !== false);
    const box = root.querySelector('#cats'); if (error) return failBox(box, () => route());
    box.innerHTML = (data || []).map(c => `<a class="cat" href="#shops?cat=${encodeURIComponent(c.id)}"><span class="e">${emojiOf(c.name)}</span>${esc(c.name)}</a>`).join('') || '<div class="empty">لا توجد أقسام بعد.</div>';
  };

  // ---------- الأخبار ----------
  routes.news = async () => {
    const root = mount(AD_BOX + '<div id="breaking"></div><div class="list" id="list"></div><button type="button" class="more-btn" id="more" hidden>عرض المزيد من الأخبار</button>');
    await paged(root.querySelector('#list'), root.querySelector('#more'), (a, b) => db.from('news').select('id,title,excerpt,image_url,published_at,is_breaking').eq('status', 'published').order('published_at', { ascending: false }).range(a, b), newsCard, 'لا توجد أخبار منشورة حاليًا.');
  };

  // ---------- المحلات / العيادات / المطاعم ----------
  const KINDS = {
    clinics: { title: 'العيادات والمراكز الطبية', re: /عياد|طب|صيدل|مستشف|أسنان|اسنان|معمل|تحاليل|مركز/, words: ['عياد', 'طب', 'صيدل', 'مستشف', 'أسنان'] },
    restaurants: { title: 'المطاعم والكافيهات', re: /مطعم|مطاعم|كافي|كافيه|كافيهات|مأكولات|حلويات|وجبات|بيتزا/, words: ['مطعم', 'كافي', 'حلويات', 'وجبات'] }
  };
  routes.shops = async params => {
    const kind = KINDS[params.get('kind')];
    if (kind) { top.querySelector('.top-title').textContent = kind.title; }
    const root = mount(`${AD_BOX}<input id="q" class="search" type="search" placeholder="ابحث عن محل أو خدمة…" enterkeyhint="search"><div class="chips" id="chips"></div><div class="grid" id="list"></div><button type="button" class="more-btn" id="more" hidden>عرض المزيد من المحلات</button>`);
    const { data: allCats } = await db.from('business_categories').select('id,name,is_active,sort_order').order('sort_order');
    const cats = (allCats || []).filter(c => c.is_active !== false);
    if (currentName !== 'shops') return;
    let scope = cats || [], kindIds = null;
    if (kind) { kindIds = scope.filter(c => kind.re.test(c.name)).map(c => c.id); scope = scope.filter(c => kindIds.includes(c.id)); }
    let cat = params.get('cat') || '';
    const chips = root.querySelector('#chips');
    const drawChips = () => { chips.innerHTML = scope.length > 1 || (!kind && scope.length) ? `<button type="button" class="chip${cat ? '' : ' on'}" data-cat="">الكل</button>` + scope.map(c => `<button type="button" class="chip${String(c.id) === cat ? ' on' : ''}" data-cat="${esc(c.id)}">${esc(c.name)}</button>`).join('') : ''; };
    drawChips();
    const q = root.querySelector('#q');
    const fetchPage = (a, b) => {
      let s = db.from('businesses').select('id,name,cover_image_url,address,phone,whatsapp').eq('status', 'published');
      if (cat) s = s.eq('category_id', cat);
      else if (kind && kindIds.length) s = s.in('category_id', kindIds);
      else if (kind) s = s.or(kind.words.map(w => `name.ilike.%${w}%`).join(','));
      const term = clean(q.value);
      if (term) s = s.ilike('name', `%${term}%`);
      return s.order('published_at', { ascending: false }).range(a, b);
    };
    const reload = await paged(root.querySelector('#list'), root.querySelector('#more'), fetchPage, shopCard, kind ? 'لا توجد أنشطة في هذا القسم بعد. كن أول من يضيف نشاطه!' : 'لا توجد محلات مطابقة.');
    // paged يعيد دالة إعادة التحميل؛ نعيد ربطها بعد كل تغيير في البحث أو القسم
    chips.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; cat = b.dataset.cat; drawChips(); reload(); });
    q.addEventListener('input', debounce(() => reload()));
  };

  // ---------- سوق البركة ----------
  routes.market = async () => {
    const root = mount(`${AD_BOX}<div class="cta-wrap"><a class="cta green" id="add-product" href="market.html#add-listing">${icon('i-mega')}أضف منتجك في سوق البركة</a></div><input id="q" class="search" type="search" placeholder="ابحث في سوق البركة…" enterkeyhint="search"><div class="chips" id="chips"><button type="button" class="chip on" data-cond="">الكل</button><button type="button" class="chip" data-cond="new">جديد</button><button type="button" class="chip" data-cond="used">مستعمل</button></div><div class="grid" id="list"></div><button type="button" class="more-btn" id="more" hidden>عرض المزيد</button>`);
    let cond = ''; const q = root.querySelector('#q');
    const reload = await paged(root.querySelector('#list'), root.querySelector('#more'), (a, b) => {
      let s = db.from('market_listings').select('id,title,price,image_urls,item_condition').eq('status', 'published');
      if (cond) s = s.eq('item_condition', cond);
      const term = clean(q.value); if (term) s = s.ilike('title', `%${term}%`);
      return s.order('created_at', { ascending: false }).range(a, b);
    }, marketCard, 'لا توجد إعلانات مطابقة.');
    root.querySelector('#chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; cond = b.dataset.cond; root.querySelectorAll('#chips .chip').forEach(x => x.classList.toggle('on', x === b)); reload(); });
    q.addEventListener('input', debounce(() => reload()));
  };

  // ---------- الحالات الخيرية ----------
  routes.charity = async () => {
    const root = mount(AD_BOX + '<p class="note">حالات إنسانية موثّقة من أهل البلد. تواصل مباشرة مع الجهة المسؤولة عن كل حالة.</p><div class="list" id="list">' + skeleton(2) + '</div>');
    const list = root.querySelector('#list');
    const { data, error } = await db.from('charity_cases').select('id,title,details,image_url,donation_method,donation_details,contact_info,created_at').eq('status', 'published').order('created_at', { ascending: false }).limit(60);
    if (error) return failBox(list, () => route());
    list.innerHTML = data.length ? data.map(charityCard).join('') : '<div class="empty">لا توجد حالات خيرية منشورة حاليًا.</div>';
    list.addEventListener('click', e => { const b = e.target.closest('.toggle'); if (!b) return; const open = b.closest('.charity-card').classList.toggle('open'); b.textContent = open ? 'إخفاء التفاصيل' : 'عرض التفاصيل وطريقة التبرع'; });
  };

  // ---------- الإشعارات (أحدث ما نُشر منذ آخر زيارة) ----------
  let notifCache = null;
  async function fetchNotifs() {
    if (notifCache && Date.now() - notifCache.at < 60000) return notifCache.items;
    const get = (t, sel, tf, f) => { let s = db.from(t).select(sel); s = f(s); return s.order(tf, { ascending: false }).limit(5).then(r => r.data || [], () => []); };
    const [news, shops, market, charity, offers] = await Promise.all([
      get('news', 'id,title,published_at', 'published_at', s => s.eq('status', 'published')),
      get('businesses', 'id,name,published_at', 'published_at', s => s.eq('status', 'published')),
      get('market_listings', 'id,title,created_at', 'created_at', s => s.eq('status', 'published')),
      get('charity_cases', 'id,title,created_at', 'created_at', s => s.eq('status', 'published')),
      get('offers', 'id,details,created_at', 'created_at', s => s.eq('active', true))
    ]);
    const items = [
      ...news.map(x => ({ e: '📰', label: 'خبر جديد', title: x.title, t: x.published_at, href: 'news.html?id=' + encodeURIComponent(x.id) })),
      ...shops.map(x => ({ e: '🏪', label: 'نشاط جديد في الدليل', title: x.name, t: x.published_at, href: 'business.html?id=' + encodeURIComponent(x.id) })),
      ...market.map(x => ({ e: '🛒', label: 'إعلان جديد في السوق', title: x.title, t: x.created_at, href: 'market.html?id=' + encodeURIComponent(x.id) })),
      ...charity.map(x => ({ e: '🤝', label: 'حالة خيرية جديدة', title: x.title, t: x.created_at, href: '#charity' })),
      ...offers.map(x => ({ e: '🏷️', label: 'عرض جديد', title: String(x.details || '').slice(0, 80), t: x.created_at, href: 'offers.html' }))
    ].filter(i => i.t).map(i => ({ ...i, ms: new Date(i.t).getTime() })).sort((a, b) => b.ms - a.ms).slice(0, 20);
    notifCache = { at: Date.now(), items }; return items;
  }
  const seenAt = () => { const v = Number(store.get('bs_seen')); return v || Date.now() - 3 * 86400000; };
  function setBadge(n) { const b = $('notif-badge'); b.hidden = !n; b.textContent = n > 9 ? '9+' : n; }
  async function refreshBadge() { if (!db) return; try { const s = seenAt(); setBadge((await fetchNotifs()).filter(i => i.ms > s).length); } catch {} }
  routes.notifications = async () => {
    const root = mount('<div id="list">' + skeleton(3) + '</div>');
    const items = await fetchNotifs(); if (currentName !== 'notifications') return;
    const s = seenAt();
    root.querySelector('#list').innerHTML = items.length ? items.map(i => `<a class="n-item${i.ms > s ? ' new' : ''}" href="${esc(i.href)}"><span class="n-ico">${i.e}</span><span><b>${esc(i.title)}</b><small>${i.label} · ${timeAgo(i.ms)}</small></span></a>`).join('') : '<div class="empty">لا توجد إشعارات بعد.</div>';
    store.set('bs_seen', String(Date.now())); setBadge(0);
  };

  // ---------- المفضلة ----------
  routes.favorites = async () => {
    const root = mount('<div id="fav-body">' + skeleton(2) + '</div>');
    const body = root.querySelector('#fav-body');
    if (!favCount()) { body.innerHTML = '<div class="empty">⭐ لا توجد عناصر في المفضلة بعد.<br>اضغط على القلب في أي خبر أو محل أو إعلان لحفظه هنا.</div>'; return; }
    const sect = async (t, table, sel, render, title, grid) => {
      if (!fav[t].length) return '';
      const { data } = await db.from(table).select(sel).in('id', fav[t]);
      return data && data.length ? `<h2 style="color:var(--navy);font-size:1.1rem;margin:16px 0 10px">${title}</h2><div class="${grid ? 'grid' : 'list'}">${data.map(render).join('')}</div>` : '';
    };
    const html = (await sect('news', 'news', 'id,title,excerpt,image_url,published_at,is_breaking', newsCard, 'الأخبار', false)) + (await sect('shop', 'businesses', 'id,name,cover_image_url,address,phone,whatsapp', shopCard, 'المحلات', true)) + (await sect('market', 'market_listings', 'id,title,price,image_urls,item_condition', marketCard, 'سوق البركة', true));
    body.innerHTML = html || '<div class="empty">العناصر المحفوظة لم تعد متاحة.</div>';
  };

  // ---------- حسابي ----------
  let deferred = null;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  routes.account = async () => {
    const root = mount(`<div class="profile"><img src="assets/lion-logo.jpg" alt=""><div><b style="font-size:1.1rem">زائر بوابة بركة السبع</b><br><small>المفضلة والإعدادات محفوظة على جهازك فقط</small></div></div>
      <div class="rows">
        <a class="row" href="#favorites"><span class="e">⭐</span><span class="grow">المفضلة</span><small>${favCount()}</small>${icon('i-chev')}</a>
        <a class="row" href="#notifications"><span class="e">🔔</span><span class="grow">الإشعارات</span>${icon('i-chev')}</a>
        <a class="row" href="add-business.html"><span class="e">➕</span><span class="grow">أضف مشروعك أو محلك مجانًا</span>${icon('i-chev')}</a>
        <a class="row" href="https://wa.me/${WA}" target="_blank" rel="noopener"><span class="e">💬</span><span class="grow">تواصل معنا عبر واتساب</span>${icon('i-chev')}</a>
        <button class="row" type="button" id="r-install"><span class="e">📲</span><span class="grow">${standalone ? 'التطبيق مثبّت على جهازك ✓' : 'تثبيت التطبيق على الشاشة الرئيسية'}</span>${icon('i-chev')}</button>
        <button class="row" type="button" id="r-share"><span class="e">🔗</span><span class="grow">مشاركة التطبيق مع الأصدقاء</span>${icon('i-chev')}</button>
        <a class="row" href="index.html"><span class="e">🌐</span><span class="grow">الموقع الكامل</span>${icon('i-chev')}</a>
        <a class="row" href="admin.html"><span class="e">🔐</span><span class="grow">دخول الإدارة</span>${icon('i-chev')}</a>
        <button class="row" type="button" id="r-clear"><span class="e">🧹</span><span class="grow">مسح بيانات التطبيق المحفوظة</span>${icon('i-chev')}</button>
      </div>`);
    root.querySelector('#r-install').onclick = async () => {
      if (standalone) return toast('التطبيق مثبّت بالفعل ✓');
      if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; return; }
      if (isIOS) { $('ios-hint').hidden = false; return; }
      toast('من قائمة المتصفح اختر «تثبيت التطبيق»');
    };
    root.querySelector('#r-share').onclick = async () => {
      const url = location.origin + '/app.html';
      if (navigator.share) { try { await navigator.share({ title: 'بوابة بركة السبع وقراها', text: 'تطبيق بوابة بركة السبع وقراها', url }); } catch {} return; }
      try { await navigator.clipboard.writeText(url); toast('تم نسخ الرابط'); } catch { prompt('انسخ الرابط:', url); }
    };
    root.querySelector('#r-clear').onclick = () => { if (!confirm('مسح المفضلة وإعدادات التطبيق من هذا الجهاز؟')) return; ['bs_fav', 'bs_seen', 'bs_last', 'bs_ios_hint'].forEach(store.del); fav = { shop: [], news: [], market: [] }; toast('تم المسح'); refreshBadge(); route(); };
  };

  // ---------- البحث الشامل ----------
  const gres = $('gresults');
  $('gsearch').addEventListener('input', debounce(async () => {
    const t = clean($('gsearch').value);
    if (t.length < 2) { gres.innerHTML = '<p class="hint">اكتب كلمتين على الأقل للبحث.</p>'; return; }
    gres.innerHTML = '<p class="hint">جارٍ البحث…</p>';
    const [n, s, m] = await Promise.all([
      db.from('news').select('id,title').eq('status', 'published').ilike('title', `%${t}%`).limit(5),
      db.from('businesses').select('id,name').eq('status', 'published').ilike('name', `%${t}%`).limit(6),
      db.from('market_listings').select('id,title').eq('status', 'published').ilike('title', `%${t}%`).limit(5)
    ]);
    const sec = (h, rows, href, key) => rows.data?.length ? `<h5>${h}</h5>` + rows.data.map(r => `<a class="n-item" href="${href}${encodeURIComponent(r.id)}"><span><b>${esc(r[key])}</b></span></a>`).join('') : '';
    gres.innerHTML = sec('الأخبار', n, 'news.html?id=', 'title') + sec('المحلات والخدمات', s, 'business.html?id=', 'name') + sec('سوق البركة', m, 'market.html?id=', 'title') || '<p class="hint">لا توجد نتائج مطابقة.</p>';
  }));

  // ---------- التثبيت وخدمة العمل دون اتصال ----------
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  window.addEventListener('appinstalled', () => { deferred = null; toast('تم تثبيت التطبيق 🎉'); });
  if (isIOS && !standalone && !store.get('bs_ios_hint')) { $('ios-hint').hidden = false; $('ios-hint-close').onclick = () => { $('ios-hint').hidden = true; store.set('bs_ios_hint', '1'); }; }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));

  if (!db) { setTop('home'); mount('<div class="error">تعذر الاتصال بقاعدة البيانات. أعد تحميل الصفحة.</div>'); return; }
  if (!location.hash) { const last = store.get('bs_last'); if (last && last !== '#home') { history.replaceState(null, '', last); } }
  route(); refreshBadge();
})();
