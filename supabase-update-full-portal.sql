-- التحديث الشامل لبوابة بركة السبع وقراها
-- نفّذ هذا الملف مرة واحدة في Supabase > SQL Editor > New query.
-- لا يحتوي على مفاتيح سرية ولا يغيّر إعدادات تسجيل دخول المدير.

-- 1) حقول التثبيت وتوقيت تحديث الأخبار
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;
ALTER TABLE public.news ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.news ADD COLUMN IF NOT EXISTS byline_type text NOT NULL DEFAULT 'editor';
ALTER TABLE public.news ADD COLUMN IF NOT EXISTS byline_name text;

-- 2) الأقسام التجارية المطلوبة
INSERT INTO public.business_categories(name,icon,sort_order,is_active)
SELECT v.name,v.icon,v.sort_order,true FROM (VALUES
 ('المحاماة ومكاتب المحاماة','⚖️',80),('المحاسبون ومكاتب المحاسبة','🧾',90),('الدليفري وخدمات التوصيل','🛵',100)
) v(name,icon,sort_order)
WHERE NOT EXISTS(SELECT 1 FROM public.business_categories c WHERE c.name=v.name);

-- 3) سوق البركة: جديد ومستعمل
CREATE TABLE IF NOT EXISTS public.market_categories(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, icon text DEFAULT '🛍️', sort_order int NOT NULL DEFAULT 0, is_active boolean NOT NULL DEFAULT true
);
INSERT INTO public.market_categories(name,icon,sort_order) VALUES
 ('أثاث وأجهزة منزلية','🛋️',10),('موبايلات وإلكترونيات','📱',20),('سيارات وموتوسيكلات','🚗',30),('ملابس وأحذية','👕',40),('مستلزمات أطفال','🧸',50),('عقارات وأراضٍ','🏠',60),('أدوات ومعدات','🧰',70),('منتجات متنوعة','📦',80)
ON CONFLICT(name) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.market_listings(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, description text NOT NULL, price numeric(12,2), item_condition text NOT NULL CHECK(item_condition IN ('new','used')), condition_note text, category_id uuid REFERENCES public.market_categories(id) ON DELETE SET NULL,
 image_urls text[] NOT NULL DEFAULT '{}', seller_name text NOT NULL, phone text NOT NULL, whatsapp text, address text, latitude double precision, longitude double precision,
 status text NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','sold')), is_pinned boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read published market listings" ON public.market_listings;
CREATE POLICY "public read published market listings" ON public.market_listings FOR SELECT TO anon,authenticated USING(status='published' OR public.is_site_admin());
DROP POLICY IF EXISTS "public submit market listings" ON public.market_listings;
CREATE POLICY "public submit market listings" ON public.market_listings FOR INSERT TO anon,authenticated WITH CHECK(status='published' AND is_pinned=false);
DROP POLICY IF EXISTS "admin manage market listings" ON public.market_listings;
CREATE POLICY "admin manage market listings" ON public.market_listings FOR ALL TO authenticated USING(public.is_site_admin()) WITH CHECK(public.is_site_admin());
ALTER TABLE public.market_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read market categories" ON public.market_categories;
CREATE POLICY "public read market categories" ON public.market_categories FOR SELECT TO anon,authenticated USING(is_active OR public.is_site_admin());
DROP POLICY IF EXISTS "admin manage market categories" ON public.market_categories;
CREATE POLICY "admin manage market categories" ON public.market_categories FOR ALL TO authenticated USING(public.is_site_admin()) WITH CHECK(public.is_site_admin());

-- 4) التعليقات والتقييمات للنشاط التجاري. التعليقات الجديدة تظهر بعد اعتماد المدير.
CREATE TABLE IF NOT EXISTS public.business_comments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
 guest_name text NOT NULL, comment text NOT NULL, rating int CHECK(rating BETWEEN 1 AND 5), facebook_user_id text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','hidden')), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.business_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read approved business comments" ON public.business_comments;
CREATE POLICY "public read approved business comments" ON public.business_comments FOR SELECT TO anon,authenticated USING(status='approved' OR public.is_site_admin());
DROP POLICY IF EXISTS "public submit business comments" ON public.business_comments;
CREATE POLICY "public submit business comments" ON public.business_comments FOR INSERT TO anon,authenticated WITH CHECK(status='pending' AND length(trim(guest_name)) BETWEEN 2 AND 80 AND length(trim(comment)) BETWEEN 3 AND 1500 AND (rating IS NULL OR rating BETWEEN 1 AND 5));
DROP POLICY IF EXISTS "admin manage business comments" ON public.business_comments;
CREATE POLICY "admin manage business comments" ON public.business_comments FOR ALL TO authenticated USING(public.is_site_admin()) WITH CHECK(public.is_site_admin());

-- 5) عداد زيارات آمن: يزيد رقمًا واحدًا لكل تحميل صفحة، ولا يكشف بيانات الزوار.
CREATE TABLE IF NOT EXISTS public.site_stats(id boolean PRIMARY KEY DEFAULT true CHECK(id), total_visits bigint NOT NULL DEFAULT 0);
INSERT INTO public.site_stats(id,total_visits) VALUES(true,0) ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.site_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read site stats" ON public.site_stats;
CREATE POLICY "public read site stats" ON public.site_stats FOR SELECT TO anon,authenticated USING(true);
CREATE OR REPLACE FUNCTION public.increment_site_visits() RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n bigint; BEGIN UPDATE public.site_stats SET total_visits=total_visits+1 WHERE id=true RETURNING total_visits INTO n; RETURN n; END; $$;
REVOKE ALL ON FUNCTION public.increment_site_visits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_site_visits() TO anon,authenticated;

-- 6) تحديث تاريخ الخبر تلقائيًا عند التعديل
CREATE OR REPLACE FUNCTION public.set_news_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN NEW.updated_at=now(); END IF; RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS news_updated_at_trigger ON public.news;
CREATE TRIGGER news_updated_at_trigger BEFORE UPDATE ON public.news FOR EACH ROW EXECUTE FUNCTION public.set_news_updated_at();

-- 7) رفع صور السوق من مجلد submissions (استخدم سياسة bucket الحالية إذا كانت تسمح به).
-- سياسة الإدراج العامة هنا للبيانات فقط؛ صلاحية رفع الملفات تعتمد على Storage policy الحالية.
NOTIFY pgrst,'reload schema';
