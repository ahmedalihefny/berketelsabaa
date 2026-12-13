// إعداد الاتصال العام بقاعدة Supabase. استخدم مفتاح publishable فقط في الواجهة العامة.
const SUPABASE_URL = 'https://eedoifqwlorhjaonqgls.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_HCKpHpoI5aq_kO1KCEnG9Q_YUmVHTDT';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
window.portalDb = supabaseClient;
console.log('Supabase initialized');