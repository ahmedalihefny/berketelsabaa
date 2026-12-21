const client = window.portalDb;
const el = id => document.getElementById(id);

let current = [];

async function isAdmin() {
    const { data: { user } } = await client.auth.getUser();
    if (!user) return false;

    const { data, error } = await client
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

    return !error && data?.role === 'admin';
}

async function showPanel() {
    const ok = await isAdmin();

    el('login-panel').hidden = ok;
    el('ads-panel').hidden = !ok;

    if (ok) {
        const { data: { user } } = await client.auth.getUser();

        const { data: profile } = await client
            .from('profiles')
            .select('display_name')
            .eq('id', user.id)
            .maybeSingle();

        const badge = el('admin-user-badge');

        if (badge) {
            badge.textContent = 'مرحبًا، ' + (profile?.display_name || user.email);
        }

        loadAds();
        loadAdBusinessPicker();
        loadContentNotifications();
        loadAdminCategories();
    }
}

// =========================
// الإعلانات
// =========================

async function loadAds() {
    const { data, error } = await client
        .from('advertisements')
        .select('*')
        .order('id', { ascending: false });

    if (error) {
        el('admin-message').textContent = 'تعذر تحميل الإعلانات: ' + error.message;
        return;
    }

    current = data || [];

    el('admin-list').innerHTML = current.map(a => `
        <div class="admin-item">
            <span>
                ${a.image_url ? `<img src="${esc(a.image_url)}" alt="" style="width:64px;height:36px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-inline-end:8px">` : ''}
                <b>${esc(a.title || 'إعلان')}</b>
                — ${esc(PLACEMENT_LABELS[a.placement] || a.placement)}
                — ${a.active ? 'نشط' : 'متوقف'}
            </span>

            <span>
                <button type="button" onclick="editAd('${esc(a.id)}')">تعديل</button>
                <button type="button" onclick="toggleAd('${esc(a.id)}',${!a.active})">
                    ${a.active ? 'إيقاف' : 'تشغيل'}
                </button>
                <button type="button" onclick="deleteAd('${esc(a.id)}')">حذف</button>
            </span>
        </div>
    `).join('') || 'لا توجد إعلانات بعد.';
}

const PLACEMENT_LABELS = { header: 'هيدر الموقع', top: 'أعلى الموقع', right: 'الجانب الأيمن', left: 'الجانب الأيسر', bottom: 'أسفل الموقع', popup: 'نافذة منبثقة', app_slider: 'شرائح التطبيق', section_all: 'كل الصفحات الداخلية', section_news: 'أعلى الأخبار', section_shops: 'أعلى المحلات', section_market: 'أعلى سوق البركة', section_offers: 'أعلى العروض', section_charity: 'أعلى الخيرية' };

window.deleteAd = async id => {
    const a = current.find(x => String(x.id) === String(id));
    if (!confirm('حذف الإعلان «' + (a?.title || '') + '» نهائيًا؟')) return;
    const { error } = await client.from('advertisements').delete().eq('id', id);
    el('admin-message').textContent = error ? 'تعذر حذف الإعلان: ' + error.message : 'تم حذف الإعلان.';
    if (!error && el('ad-id').value === String(id)) el('clear-ad').click();
    loadAds();
};

async function loadAdBusinessPicker() {
    const sel = el('ad-business'); if (!sel) return;
    const { data } = await client.from('businesses').select('id,name').eq('status', 'published').order('name').limit(300);
    sel.innerHTML = '<option value="">— بدون ربط —</option>' + (data || []).map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
}
el('ad-business')?.addEventListener('change', () => {
    const v = el('ad-business').value;
    if (v) el('ad-target').value = location.origin + '/business.html?id=' + encodeURIComponent(v);
});

window.editAd = id => {
    const a = current.find(x => String(x.id) === String(id));
    if (!a) return;

    el('ad-id').value = a.id;
    el('ad-title').value = a.title || '';
    el('ad-image').value = a.image_url || '';
    el('ad-image-file').value = '';
    el('ad-image-preview').src = a.image_url || '';
    el('ad-image-preview').hidden = !a.image_url;
    el('ad-target').value = a.target_url || '';
    el('ad-placement').value = a.placement || 'top';
    el('ad-sort').value = a.sort_order ?? 0;
    el('ad-business').value = '';
    window.scrollTo({ top: el('ad-form').offsetTop - 20, behavior: 'smooth' });
    el('ad-start').value = a.start_date || '';
    el('ad-end').value = a.end_date || '';
    el('ad-active').checked = !!a.active;
};

window.toggleAd = async (id, active) => {
    const { error } = await client
        .from('advertisements')
        .update({ active })
        .eq('id', id);

    el('admin-message').textContent = error
        ? error.message
        : 'تم تحديث حالة الإعلان.';

    loadAds();
};

el('login-btn').onclick = async () => {
    const { error } = await client.auth.signInWithPassword({
        email: el('email').value,
        password: el('password').value
    });

    el('admin-message').textContent = error
        ? error.message
        : 'تم تسجيل الدخول.';

    showPanel();
};

el('logout-btn').onclick = async () => {
    await client.auth.signOut();
    showPanel();
};

el('clear-ad').onclick = () => {
    el('ad-form').reset();
    el('ad-id').value = '';
    el('ad-image-preview').hidden = true;
    el('ad-image-preview').src = '';
};

el('ad-image-file').addEventListener('change', () => {
    const f = el('ad-image-file').files[0];

    if (!f) {
        el('ad-image-preview').hidden = true;
        return;
    }

    if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) ||
        f.size > 5 * 1024 * 1024
    ) {
        el('admin-message').textContent =
            'اختر صورة JPG أو PNG أو WEBP بحجم لا يتجاوز 5 ميجابايت.';

        el('ad-image-file').value = '';
        return;
    }

    el('ad-image-preview').src = URL.createObjectURL(f);
    el('ad-image-preview').hidden = false;
});

el('ad-form').onsubmit = async e => {
    e.preventDefault();

    let imageUrl = el('ad-image').value.trim();
    const imageFile = el('ad-image-file').files[0];

    if (imageFile) {
        if (
            !['image/jpeg', 'image/png', 'image/webp'].includes(imageFile.type) ||
            imageFile.size > 5 * 1024 * 1024
        ) {
            el('admin-message').textContent = 'صيغة الصورة أو حجمها غير صالح.';
            return;
        }

        const ext = imageFile.name.split('.').pop().toLowerCase();
        const path = 'ads/' + crypto.randomUUID() + '.' + ext;

        const { error: uploadError } = await client.storage
            .from('portal-media')
            .upload(path, imageFile, {
                cacheControl: '3600',
                upsert: false,
                contentType: imageFile.type
            });

        if (uploadError) {
            el('admin-message').textContent =
                'تعذر رفع الصورة: ' + uploadError.message;
            return;
        }

        imageUrl = client.storage
            .from('portal-media')
            .getPublicUrl(path).data.publicUrl;
    }

    if (!imageUrl) {
        el('admin-message').textContent = 'اختر صورة الإعلان.';
        return;
    }

    if (el('ad-placement').value !== 'app_slider' && !el('ad-placement').value.startsWith('section_') && !el('ad-target').value.trim()) {
        el('admin-message').textContent = 'اكتب رابط المعلن (مطلوب لهذا المكان).';
        return;
    }

    const payload = {
        title: el('ad-title').value.trim(),
        image_url: imageUrl,
        target_url: el('ad-target').value.trim(),
        placement: el('ad-placement').value,
        active: el('ad-active').checked,
        start_date: el('ad-start').value || null,
        end_date: el('ad-end').value || null,
        sort_order: Number(el('ad-sort').value) || 0
    };

    const id = el('ad-id').value;

    const result = id
        ? await client.from('advertisements').update(payload).eq('id', id)
        : await client.from('advertisements').insert(payload);

    el('admin-message').textContent = result.error
        ? 'لم يتم الحفظ: ' + result.error.message
        : 'تم حفظ الإعلان بنجاح.';

    if (!result.error) {
        el('ad-form').reset();
        el('ad-id').value = '';
        el('ad-image-preview').hidden = true;
        el('ad-image-preview').src = '';
        loadAds();
    }
};

// =========================
// تحميل محتويات لوحة المدير
// =========================

async function loadContentNotifications() {

    const [businesses, offers, market, comments] = await Promise.all([

        client.from('businesses')
            .select('id,name,address,created_at,phone,is_pinned,is_featured')
            .order('created_at', { ascending: false })
            .limit(30),

        client.from('offers')
            .select('id,details,created_at,businesses(name)')
            .order('created_at', { ascending: false })
            .limit(30),

        client.from('market_listings')
            .select('id,title,status,is_pinned,created_at')
            .order('created_at', { ascending: false })
            .limit(40),

        client.from('business_comments')
            .select('id,business_id,guest_name,comment,rating,status,created_at,businesses(name)')
            .order('created_at', { ascending: false })
            .limit(50)
    ]);

    const bBox = el('business-admin-list') || document.createElement('div'); // قائمة الأنشطة صارت في business-admin.js
    const oBox = el('offers-admin-list');
    const mBox = el('market-admin-list');
    const cBox = el('comments-admin-list');

    // المحلات

    if (businesses.error) {
        bBox.textContent = 'تعذر تحميل المحلات: ' + businesses.error.message;
    } else {
        bBox.innerHTML = (businesses.data || []).map(b => `
            <div class="admin-item">
                <span>
                    <b>${b.name || 'محل'}</b>
                    — ${b.address || 'بدون عنوان'}
                    <br>
                    <small>
                        ${b.phone || ''}
                        · ${b.created_at ? new Date(b.created_at).toLocaleString('ar-EG') : ''}
                    </small>
                </span>

                <span>
                    <button onclick="toggleBusinessPin('${b.id}',${!b.is_pinned})">
                        ${b.is_pinned ? 'إلغاء التثبيت' : 'تثبيت بالأعلى'}
                    </button>

                    <button onclick="deleteBusiness('${b.id}')">
                        حذف المحل
                    </button>
                </span>
            </div>
        `).join('') || 'لا توجد محلات بعد.';
    }

    // سوق البركة

    if (market.error) {
        mBox.textContent = 'تعذر تحميل سوق البركة: ' + market.error.message;
    } else {
        mBox.innerHTML = (market.data || []).map(m => `
            <div class="admin-item">
                <span>
                    <b>${m.title}</b>
                    — ${m.status}
                    ${m.is_pinned ? ' · مثبت' : ''}
                </span>

                <span>
                    <button onclick="toggleMarketPin('${m.id}',${!m.is_pinned})">
                        ${m.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}
                    </button>

                    <button onclick="deleteMarket('${m.id}')">
                        حذف
                    </button>
                </span>
            </div>
        `).join('') || 'لا توجد منتجات.';
    }

    // التعليقات والتقييمات

    if (comments.error) {
        cBox.textContent = 'تعذر تحميل التعليقات: ' + comments.error.message;
    } else {
        cBox.innerHTML = (comments.data || []).map(c => `
            <div class="admin-item">
                <span>
                    <b>${c.guest_name || 'زائر'}</b>
                    — ${'★'.repeat(Number(c.rating) || 0)}
                    <br>
                    ${String(c.comment || '').slice(0, 250)}
                    <br>
                    <small>
                        ${c.businesses?.name || ''}
                        · ${c.created_at ? new Date(c.created_at).toLocaleString('ar-EG') : ''}
                    </small>
                </span>

                <span>
                    <button onclick="editComment('${c.id}')">
                        تعديل
                    </button>

                    <button onclick="deleteComment('${c.id}')">
                        حذف
                    </button>
                </span>
            </div>
        `).join('') || 'لا توجد تعليقات.';
    }

    // العروض

    if (offers.error) {
        oBox.textContent = 'تعذر تحميل العروض: ' + offers.error.message;
    } else {
        oBox.innerHTML = (offers.data || []).map(o => `
            <div class="admin-item">
                <span>
                    <b>${o.businesses?.name || 'عرض'}</b>
                    — ${(o.details || '').slice(0, 100)}
                </span>

                <button onclick="deleteOffer('${o.id}')">
                    حذف العرض
                </button>
            </div>
        `).join('') || 'لا توجد عروض بعد.';
    }
}

// =========================
// تعديل التعليقات
// =========================

window.editComment = async id => {

    const { data: c, error } = await client
        .from('business_comments')
        .select('id,guest_name,comment,rating')
        .eq('id', id)
        .single();

    if (error || !c) {
        el('admin-message').textContent =
            'تعذر تحميل التعليق: ' + (error?.message || '');

        return;
    }

    const name = prompt('تعديل اسم الزائر:', c.guest_name || '');
    if (name === null) return;

    const comment = prompt('تعديل نص التعليق:', c.comment || '');
    if (comment === null) return;

    const ratingText = prompt(
        'التقييم من نجمة إلى 5 نجوم:',
        String(c.rating || 5)
    );

    if (ratingText === null) return;

    const rating = Number(ratingText);

    if (
        !name.trim() ||
        !comment.trim() ||
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5
    ) {
        el('admin-message').textContent =
            'تأكد من إدخال الاسم والتعليق وتقييم صحيح من 1 إلى 5.';

        return;
    }

    const { error: updateError } = await client
        .from('business_comments')
        .update({
            guest_name: name.trim(),
            comment: comment.trim(),
            rating: rating
        })
        .eq('id', id);

    el('admin-message').textContent = updateError
        ? 'تعذر تعديل التعليق: ' + updateError.message
        : 'تم تعديل التعليق بنجاح.';

    if (!updateError) {
        loadContentNotifications();
    }
};

// حذف التعليقات

window.deleteComment = async id => {

    if (!confirm('هل تريد حذف هذا التعليق نهائيًا؟')) return;

    const { error } = await client
        .from('business_comments')
        .delete()
        .eq('id', id);

    el('admin-message').textContent = error
        ? 'تعذر حذف التعليق: ' + error.message
        : 'تم حذف التعليق بنجاح.';

    if (!error) {
        loadContentNotifications();
    }
};

// =========================
// حذف المحلات والعروض
// =========================

window.deleteBusiness = async id => {

    if (!confirm('هل تريد حذف هذا المحل نهائيًا؟')) return;

    const { error } = await client
        .from('businesses')
        .delete()
        .eq('id', id);

    el('admin-message').textContent = error
        ? 'تعذر الحذف: ' + error.message
        : 'تم حذف المحل.';

    loadContentNotifications();
};

window.deleteOffer = async id => {

    if (!confirm('هل تريد حذف هذا العرض؟')) return;

    const { error } = await client
        .from('offers')
        .delete()
        .eq('id', id);

    el('admin-message').textContent = error
        ? error.message
        : 'تم حذف العرض.';

    loadContentNotifications();
};

// =========================
// سوق البركة
// =========================

window.toggleMarketPin = async (id, v) => {

    const { error } = await client
        .from('market_listings')
        .update({ is_pinned: v })
        .eq('id', id);

    el('admin-message').textContent = error
        ? error.message
        : 'تم تحديث تثبيت المنتج.';

    loadContentNotifications();
};

window.deleteMarket = async id => {

    if (!confirm('حذف المنتج من سوق البركة؟')) return;

    const { error } = await client
        .from('market_listings')
        .delete()
        .eq('id', id);

    el('admin-message').textContent = error
        ? error.message
        : 'تم حذف المنتج.';

    loadContentNotifications();
};

// =========================
// تثبيت المحلات
// =========================

window.toggleBusinessPin = async (id, v) => {

    const { error } = await client
        .from('businesses')
        .update({ is_pinned: v })
        .eq('id', id);

    el('admin-message').textContent = error
        ? error.message
        : 'تم تحديث تثبيت النشاط.';

    loadContentNotifications();
};

// =========================
// أقسام الأنشطة
// =========================

// إدارة الأقسام انتقلت إلى category-admin.js (إضافة وتعديل الأسماء والنقل والحذف)
async function loadAdminCategories() {}

// =========================
// تشغيل لوحة الإدارة
// =========================

document.addEventListener('DOMContentLoaded', showPanel);