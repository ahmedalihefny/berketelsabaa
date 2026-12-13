// اتصال بوابة بركة السبع بقاعدة البيانات

const SUPABASE_URL = 'https://eedoifqwlorhjaonqgls.supabase.co';

const SUPABASE_ANON_KEY = 'sb_publishable_HCKpHpoI5aq_kO1KCEnG9Q_YUmVHTDT';

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);

window.portalDb = supabaseClient;

console.log('Supabase connected successfully');
// اختبار الاتصال بقاعدة البيانات
(async function () {
    const { data, error } = await window.portalDb
        .from('villages')
        .select('id')
        .limit(1);

    const status = document.createElement('div');

    status.style.cssText = `
        position:fixed;
        bottom:15px;
        left:15px;
        z-index:99999;
        background:#102438;
        color:white;
        padding:12px 18px;
        border-radius:10px;
        font-size:14px;
        direction:rtl;
    `;

    status.textContent = error
        ? 'تعذر الاتصال بقاعدة البيانات: ' + error.message
        : 'تم الاتصال بقاعدة البيانات بنجاح ✓';

    document.body.appendChild(status);

    console.log('Supabase test:', { data, error });
})();