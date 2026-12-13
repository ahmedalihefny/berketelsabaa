// ======================================
// بوابة بركة السبع وقراها
// ربط الواجهة بقاعدة بيانات Supabase
// ======================================

const db = window.portalDb;

// تحريك شريط أحدث المحلات
function scrollLatest(direction) {
    const track = document.getElementById('latest-track');
    if (track) {
        track.scrollBy({
            left: direction * 270,
            behavior: 'smooth'
        });
    }
}

// حماية النصوص المعروضة من إدخال HTML
function safeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

// جلب اسم القسم
async function getCategoryName(id) {
    if (!id) return 'قسم عام';

    const { data } = await db
        .from('business_categories')
        .select('name')
        .eq('id', id)
        .maybeSingle();

    return data?.name || 'قسم عام';
}

// ======================================
// عرض المحلات المميزة
// ======================================

async function loadFeaturedBusinesses() {
    const section = document.querySelector('#shops .shop-grid');
    if (!section) return;

    const { data, error } = await db
        .from('businesses')
        .select(`
            id,name,slug,description,cover_image_url,
            village_id,category_id,phone,whatsapp
        `)
        .eq('status', 'published')
        .eq('is_featured', true)
        .order('published_at', { ascending: false })
        .limit(6);

    if (error) {
        console.error('Businesses error:', error);
        return;
    }

    if (!data.length) {
        section.innerHTML =
            '<p class="empty-message">لا توجد محلات مميزة حالياً.</p>';
        return;
    }

    const cards = await Promise.all(data.map(async shop => {
        const category = await getCategoryName(shop.category_id);

        return `
            <article class="shop-card">
                <div class="shop-photo"
                     style="${shop.cover_image_url ?
                     `background-image:url('${safeText(shop.cover_image_url)}');background-size:cover;background-position:center;` : ''}">
                    <span>${safeText(category)}</span>
                </div>
                <div class="shop-info">
                    <small>${safeText(category)}</small>
                    <h3>${safeText(shop.name)}</h3>
                    <p>${safeText(shop.description || '')}</p>
                    <a href="business.html?slug=${encodeURIComponent(shop.slug)}">
                        تفاصيل النشاط ←
                    </a>
                </div>
            </article>
        `;
    }));

    section.innerHTML = cards.join('');
}

// ======================================
// أحدث المحلات المضافة
// ======================================

async function loadLatestBusinesses() {
    const track = document.getElementById('latest-track');
    if (!track) return;

    const { data, error } = await db
        .from('businesses')
        .select('name,slug,cover_image_url,category_id,published_at')
        .eq('status', 'published')
        .order('published_at', { ascending: false })
        .limit(10);

    if (error) {
        console.error('Latest businesses error:', error);
        return;
    }

    if (!data.length) {
        track.innerHTML =
            '<p class="empty-message">ستظهر المحلات الجديدة هنا بعد اعتمادها.</p>';
        return;
    }

    const cards = await Promise.all(data.map(async shop => {
        const category = await getCategoryName(shop.category_id);

        return `
            <a class="latest-card"
               href="business.html?slug=${encodeURIComponent(shop.slug)}">
                <div class="mini-thumb">
                    ${shop.cover_image_url ?
                    `<img src="${safeText(shop.cover_image_url)}" alt="">` : '✦'}
                </div>
                <div>
                    <b>${safeText(shop.name)}</b>
                    <small>${safeText(category)}</small>
                </div>
                <span>جديد</span>
            </a>
        `;
    }));

    track.innerHTML = cards.join('');
}

// ======================================
// الأخبار
// ======================================

async function loadNews() {
    const layout = document.querySelector('.news-layout');
    if (!layout) return;

    const { data, error } = await db
        .from('news')
        .select('id,title,slug,excerpt,image_url,published_at,is_breaking,category_id')
        .eq('status', 'published')
        .order('is_breaking', { ascending: false })
        .order('published_at', { ascending: false })
        .limit(5);

    if (error) {
        console.error('News error:', error);
        return;
    }

    if (!data.length) {
        layout.innerHTML =
            '<p class="empty-message">لا توجد أخبار منشورة حالياً.</p>';
        return;
    }

    const [main, ...others] = data;

    const mainNews = `
        <article class="main-news">
            <div class="news-image"
                 style="${main.image_url ?
                 `background-image:url('${safeText(main.image_url)}');background-size:cover;background-position:center;` : ''}">
                <span>${main.is_breaking ? 'خبر عاجل' : 'الخبر الرئيسي'}</span>
            </div>
            <div class="news-body">
                <small>${main.published_at ?
                new Date(main.published_at).toLocaleDateString('ar-EG') : ''}</small>
                <h3>${safeText(main.title)}</h3>
                <p>${safeText(main.excerpt || '')}</p>
                <a href="news.html?slug=${encodeURIComponent(main.slug)}"
                   class="read-more">اقرأ التفاصيل ←</a>
            </div>
        </article>
    `;

    const otherNews = others.map(item => `
        <article>
            <div class="news-thumb">أخبار</div>
            <div>
                <small>${item.is_breaking ? 'عاجل' : 'أخبار محلية'}</small>
                <h3>${safeText(item.title)}</h3>
                <a href="news.html?slug=${encodeURIComponent(item.slug)}">
                    اقرأ التفاصيل
                </a>
            </div>
        </article>
    `).join('');

    layout.innerHTML = `
        ${mainNews}
        <div class="news-list">${otherNews}</div>
    `;
}

// ======================================
// الأقسام التجارية
// ======================================

async function loadCategories() {
    const container = document.querySelector('.categories');
    if (!container) return;

    const { data, error } = await db
        .from('business_categories')
        .select('id,name,icon')
        .eq('is_active', true)
        .order('sort_order');

    if (error) {
        console.error('Categories error:', error);
        return;
    }

    if (!data.length) return;

    container.innerHTML = data.map(category => `
        <a class="category"
           href="shops.html?category=${encodeURIComponent(category.id)}">
            <i>${safeText(category.icon || '✦')}</i>
            <b>${safeText(category.name)}</b>
            <small>اكتشف الأنشطة والخدمات</small>
        </a>
    `).join('');
}

// ======================================
// البحث في الأخبار والمحلات
// ======================================

async function searchPortal() {
    const input = document.querySelector('.search input');
    const result = document.getElementById('search-result');

    if (!input || !result) return;

    const term = input.value.trim();

    if (term.length < 2) {
        result.textContent = 'اكتب حرفين على الأقل للبحث.';
        return;
    }

    result.textContent = 'جارٍ البحث...';

    const [news, shops] = await Promise.all([
        db.from('news')
            .select('title,slug')
            .eq('status', 'published')
            .ilike('title', `%${term}%`)
            .limit(5),

        db.from('businesses')
            .select('name,slug')
            .eq('status', 'published')
            .ilike('name', `%${term}%`)
            .limit(5)
    ]);

    const newsItems = news.data || [];
    const shopItems = shops.data || [];

    result.innerHTML = `
        <h3>نتائج البحث</h3>
        ${newsItems.map(item => `
            <p><a href="news.html?slug=${encodeURIComponent(item.slug)}">
                خبر: ${safeText(item.title)}
            </a></p>
        `).join('')}
        ${shopItems.map(item => `
            <p><a href="business.html?slug=${encodeURIComponent(item.slug)}">
                محل: ${safeText(item.name)}
            </a></p>
        `).join('')}
        ${!newsItems.length && !shopItems.length ?
        '<p>لم نعثر على نتائج مطابقة.</p>' : ''}
    `;
}

// ======================================
// تشغيل الموقع
// ======================================

document.addEventListener('DOMContentLoaded', async () => {

    if (!db) {
        console.error('Supabase is not initialized');
        return;
    }

    const searchForm = document.querySelector('.search');

    if (searchForm) {
        searchForm.onsubmit = event => {
            event.preventDefault();
            searchPortal();
        };
    }

    await Promise.all([
        loadFeaturedBusinesses(),
        loadLatestBusinesses(),
        loadNews(),
        loadCategories()
    ]);

    console.log('Portal data loaded successfully');
});