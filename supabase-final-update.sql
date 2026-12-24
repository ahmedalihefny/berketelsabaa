-- =====================================================================
-- بوابة بركة السبع — ملف SQL النهائي الموحّد (v4)
-- نفّذه مرة واحدة في Supabase > SQL Editor > New query > Run.
-- آمن لإعادة التشغيل: لا يحذف جداول ولا بيانات (أخبار/محلات/تعليقات/سوق).
-- نصيحة: خذ نسخة احتياطية قبل التشغيل (Database > Backups).
-- يفترض وجود الجداول الأساسية ودالة public.is_site_admin() من supabase-update-full-portal.sql.
-- يتضمن: دالة نشر الأنشطة، facebook_url، معرض صور الأخبار news_photos،
--        النشر التلقائي/المراجعة، حدود الرفع، وحماية من السبام.
-- =====================================================================

-- 0) أعمدة
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS owner_name text;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS location_url text;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS facebook_url text;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.businesses ALTER COLUMN village_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS businesses_status_idx ON public.businesses(status, published_at DESC);
CREATE INDEX IF NOT EXISTS businesses_phone_idx ON public.businesses(phone, created_at DESC);

DO $$
DECLARE r record;
BEGIN
  -- نستبدل فقط قيد الحالات القديم؛ و NOT VALID يعني: لا يفحص الصفوف الموجودة (لا يفشل بسببها) ويُطبَّق على الجديد فقط
  FOR r IN SELECT conname FROM pg_constraint
           WHERE conrelid='public.businesses'::regclass AND contype='c'
             AND pg_get_constraintdef(oid) ILIKE '%status%' AND pg_get_constraintdef(oid) ILIKE '%published%'
  LOOP EXECUTE format('ALTER TABLE public.businesses DROP CONSTRAINT %I', r.conname); END LOOP;
  ALTER TABLE public.businesses ADD CONSTRAINT businesses_status_check
    CHECK (status IN ('published','pending','hidden','rejected','draft')) NOT VALID;
END $$;

-- 1) إعدادات الموقع: النشر التلقائي (الافتراضي مفعّل)
CREATE TABLE IF NOT EXISTS public.site_settings(
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  auto_publish boolean NOT NULL DEFAULT true
);
INSERT INTO public.site_settings(id) VALUES(true) ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read settings" ON public.site_settings;
CREATE POLICY "public read settings" ON public.site_settings FOR SELECT TO anon, authenticated USING(true);
DROP POLICY IF EXISTS "admin manage settings" ON public.site_settings;
CREATE POLICY "admin manage settings" ON public.site_settings FOR ALL TO authenticated
  USING(public.is_site_admin()) WITH CHECK(public.is_site_admin());

-- 2) صور المعرض والمنيو
CREATE TABLE IF NOT EXISTS public.business_media(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  media_url text NOT NULL,
  media_type text NOT NULL CHECK(media_type IN ('gallery','menu')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS business_media_business_idx ON public.business_media(business_id);
ALTER TABLE public.business_media ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public read media of published" ON public.business_media;
CREATE POLICY "public read media of published" ON public.business_media FOR SELECT TO anon, authenticated
  USING(EXISTS(SELECT 1 FROM public.businesses b WHERE b.id=business_id AND b.status='published') OR public.is_site_admin());
DROP POLICY IF EXISTS "admin manage business media" ON public.business_media;
CREATE POLICY "admin manage business media" ON public.business_media FOR ALL TO authenticated
  USING(public.is_site_admin()) WITH CHECK(public.is_site_admin());

-- 3) دالة النشر الآمنة التي يستدعيها نموذج «إضافة نشاط»
DROP FUNCTION IF EXISTS public.publish_business_from_visitor(jsonb, text[], text[]);
CREATE FUNCTION public.publish_business_from_visitor(
  p_business jsonb, p_gallery_urls text[] DEFAULT '{}', p_menu_urls text[] DEFAULT '{}'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := btrim(coalesce(p_business->>'name',''));
  v_phone text := btrim(coalesce(p_business->>'phone',''));
  v_cat uuid;
  v_cover text := btrim(coalesce(p_business->>'cover_image_url',''));
  v_loc text := nullif(btrim(coalesce(p_business->>'location_url','')),'');
  v_fb text := nullif(btrim(coalesce(p_business->>'facebook_url','')),'');
  v_auto boolean;
  v_id uuid;
  v_url text;
  v_prefix text := '%/storage/v1/object/public/portal-media/submissions/%';
BEGIN
  IF length(v_name) NOT BETWEEN 2 AND 150 THEN RAISE EXCEPTION 'اسم النشاط غير صالح'; END IF;
  IF v_phone !~ '^\+20[0-9]{8,10}$' THEN RAISE EXCEPTION 'رقم الهاتف غير صالح'; END IF;
  BEGIN v_cat := (p_business->>'category_id')::uuid; EXCEPTION WHEN others THEN RAISE EXCEPTION 'القسم غير صالح'; END;
  IF NOT EXISTS (SELECT 1 FROM public.business_categories WHERE id=v_cat) THEN RAISE EXCEPTION 'القسم غير موجود'; END IF;
  IF v_cover NOT LIKE 'https://%' OR v_cover NOT LIKE v_prefix THEN RAISE EXCEPTION 'الصورة الرئيسية غير صالحة'; END IF;
  IF v_loc IS NOT NULL AND v_loc NOT LIKE 'https://%' THEN RAISE EXCEPTION 'رابط الموقع غير صالح'; END IF;
  IF v_fb IS NOT NULL AND v_fb !~* '^https://([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)(/|$)' THEN RAISE EXCEPTION 'رابط صفحة فيسبوك غير صالح'; END IF;
  IF coalesce(array_length(p_gallery_urls,1),0) > 8 OR coalesce(array_length(p_menu_urls,1),0) > 8 THEN
    RAISE EXCEPTION 'عدد الصور أكبر من المسموح';
  END IF;
  FOREACH v_url IN ARRAY (coalesce(p_gallery_urls,'{}') || coalesce(p_menu_urls,'{}')) LOOP
    IF v_url NOT LIKE 'https://%' OR v_url NOT LIKE v_prefix THEN RAISE EXCEPTION 'رابط صورة غير صالح'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.businesses WHERE phone=v_phone AND created_at > now()-interval '24 hours') >= 3 THEN
    RAISE EXCEPTION 'too many submissions for this phone number';
  END IF;

  SELECT coalesce(auto_publish,true) INTO v_auto FROM public.site_settings WHERE id=true;
  v_auto := coalesce(v_auto,true);

  INSERT INTO public.businesses
    (name, slug, description, category_id, address, phone, whatsapp, cover_image_url,
     status, published_at, owner_name, location_url, facebook_url)
  VALUES
    (v_name, 'b-' || substr(replace(gen_random_uuid()::text,'-',''),1,12),
     nullif(left(btrim(coalesce(p_business->>'description','')),1500),''),
     v_cat, left(btrim(coalesce(p_business->>'address','')),250), v_phone,
     nullif(btrim(coalesce(p_business->>'whatsapp','')),''), v_cover,
     CASE WHEN v_auto THEN 'published' ELSE 'pending' END,
     CASE WHEN v_auto THEN now() END,
     left(btrim(coalesce(p_business->>'owner_name','')),120), v_loc, v_fb)
  RETURNING id INTO v_id;

  INSERT INTO public.business_media(business_id, media_url, media_type)
  SELECT v_id, u, 'gallery' FROM unnest(coalesce(p_gallery_urls,'{}')) u
  UNION ALL
  SELECT v_id, u, 'menu' FROM unnest(coalesce(p_menu_urls,'{}')) u;

  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.publish_business_from_visitor(jsonb, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.publish_business_from_visitor(jsonb, text[], text[]) TO anon, authenticated;

-- 4) إيقاف الإدخال المباشر القديم من الزوار (لم يعد مستخدمًا) وإزالة الـ trigger المكرر
DROP TRIGGER IF EXISTS publish_business_submission_automatically ON public.business_submissions;
DROP POLICY IF EXISTS "public submit businesses" ON public.business_submissions;
REVOKE INSERT ON TABLE public.business_submissions FROM anon;
REVOKE INSERT ON TABLE public.business_submission_media FROM anon;

-- 5) المدير يدير الأنشطة (اعتماد/رفض/حذف)
DROP POLICY IF EXISTS "admin manage businesses" ON public.businesses;
CREATE POLICY "admin manage businesses" ON public.businesses FOR ALL TO authenticated
  USING(public.is_site_admin()) WITH CHECK(public.is_site_admin());

-- 6) رفع الصور: مجلد submissions فقط، صور فقط، حتى 5 ميجابايت
UPDATE storage.buckets SET file_size_limit=5242880,
  allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp'] WHERE id='portal-media';
DROP POLICY IF EXISTS "public upload submissions media" ON storage.objects;
CREATE POLICY "public upload submissions media" ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK(bucket_id='portal-media' AND (storage.foldername(name))[1]='submissions');

-- 7) معرض صور الأخبار (جدول جديد؛ لا يمس جدول news)
CREATE OR REPLACE FUNCTION public.is_news_editor() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin','news_editor'));
$$;

CREATE TABLE IF NOT EXISTS public.news_photos(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  news_id uuid NOT NULL REFERENCES public.news(id) ON DELETE CASCADE,
  photo_url text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS news_photos_news_idx ON public.news_photos(news_id, sort_order);
ALTER TABLE public.news_photos ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.news_photos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.news_photos TO authenticated;

DROP POLICY IF EXISTS "public read news photos" ON public.news_photos;
CREATE POLICY "public read news photos" ON public.news_photos FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.news n WHERE n.id = news_id AND n.status = 'published') OR public.is_news_editor());
DROP POLICY IF EXISTS "editors insert news photos" ON public.news_photos;
CREATE POLICY "editors insert news photos" ON public.news_photos FOR INSERT TO authenticated WITH CHECK (public.is_news_editor());
DROP POLICY IF EXISTS "editors update news photos" ON public.news_photos;
CREATE POLICY "editors update news photos" ON public.news_photos FOR UPDATE TO authenticated
  USING (public.is_news_editor()) WITH CHECK (public.is_news_editor());
DROP POLICY IF EXISTS "editors delete news photos" ON public.news_photos;
CREATE POLICY "editors delete news photos" ON public.news_photos FOR DELETE TO authenticated USING (public.is_news_editor());

-- 8) (اختياري، معطّل افتراضيًا) تعليقات الزوار: لا يغيّر شيئًا. إن كانت قاعدتك الحالية
-- لا تقبل التعليق المعتمد مباشرة ولا تظهره، فك التعليق عن السطرين التاليين فقط بعد مراجعتهما:
-- DROP POLICY IF EXISTS "public submit business comments" ON public.business_comments;
-- CREATE POLICY "public submit business comments" ON public.business_comments FOR INSERT TO anon, authenticated
--   WITH CHECK (status IN ('pending','approved') AND length(trim(guest_name)) BETWEEN 2 AND 80 AND length(trim(comment)) BETWEEN 2 AND 1500);

-- 9) الإعلانات: ظهورها لجميع الزوار + حذف/إضافة للمدير + مكان «شرائح التطبيق»
--    (سياسات القراءة هنا إضافية ولا تحذف أي سياسة قائمة؛ إن كانت سياستك القديمة تقصر القراءة على المدير فهذه تفتحها للزوار للإعلانات النشطة فقط)
ALTER TABLE public.advertisements ADD COLUMN IF NOT EXISTS sort_order int NOT NULL DEFAULT 0;
ALTER TABLE public.advertisements ALTER COLUMN target_url DROP NOT NULL;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
           WHERE conrelid='public.advertisements'::regclass AND contype='c'
             AND pg_get_constraintdef(oid) ILIKE '%placement%'
  LOOP EXECUTE format('ALTER TABLE public.advertisements DROP CONSTRAINT %I', r.conname); END LOOP;
END $$;
ALTER TABLE public.advertisements ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.advertisements TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.advertisements TO authenticated;
DROP POLICY IF EXISTS "public read live ads" ON public.advertisements;
CREATE POLICY "public read live ads" ON public.advertisements FOR SELECT TO anon, authenticated
  USING (active = true AND (start_date IS NULL OR start_date <= current_date) AND (end_date IS NULL OR end_date >= current_date));
DROP POLICY IF EXISTS "admin manage ads" ON public.advertisements;
CREATE POLICY "admin manage ads" ON public.advertisements FOR ALL TO authenticated
  USING (public.is_site_admin()) WITH CHECK (public.is_site_admin());

-- 10) صور الإعلانات والتحرير: الـ bucket عام للقراءة، والمدير فقط يرفع/يحذف داخل ads و editorial
UPDATE storage.buckets SET public = true WHERE id = 'portal-media';
DROP POLICY IF EXISTS "admin manage ads media" ON storage.objects;
CREATE POLICY "admin manage ads media" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'portal-media' AND (storage.foldername(name))[1] IN ('ads','editorial') AND public.is_site_admin())
  WITH CHECK (bucket_id = 'portal-media' AND (storage.foldername(name))[1] IN ('ads','editorial') AND public.is_site_admin());

-- 11) عدّاد مشاهدات كل خبر ونشاط وإعلان (يظهر للمدير فقط)
CREATE TABLE IF NOT EXISTS public.content_views(
  kind text NOT NULL CHECK (kind IN ('news','business','market','charity','offer')),
  item_id uuid NOT NULL,
  views bigint NOT NULL DEFAULT 0,
  last_viewed timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, item_id)
);
ALTER TABLE public.content_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.content_views FROM anon;
GRANT SELECT ON TABLE public.content_views TO authenticated;
DROP POLICY IF EXISTS "admin read views" ON public.content_views;
CREATE POLICY "admin read views" ON public.content_views FOR SELECT TO authenticated USING (public.is_site_admin());

CREATE OR REPLACE FUNCTION public.track_view(p_kind text, p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok boolean := false;
BEGIN
  IF p_kind = 'news' THEN SELECT EXISTS(SELECT 1 FROM public.news WHERE id = p_id AND status = 'published') INTO ok;
  ELSIF p_kind = 'business' THEN SELECT EXISTS(SELECT 1 FROM public.businesses WHERE id = p_id AND status = 'published') INTO ok;
  ELSIF p_kind = 'market' THEN SELECT EXISTS(SELECT 1 FROM public.market_listings WHERE id = p_id AND status = 'published') INTO ok;
  ELSIF p_kind = 'charity' THEN SELECT EXISTS(SELECT 1 FROM public.charity_cases WHERE id = p_id AND status = 'published') INTO ok;
  END IF;
  IF NOT ok THEN RETURN; END IF;
  INSERT INTO public.content_views(kind, item_id, views) VALUES (p_kind, p_id, 1)
  ON CONFLICT (kind, item_id) DO UPDATE SET views = public.content_views.views + 1, last_viewed = now();
END $$;
REVOKE ALL ON FUNCTION public.track_view(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_view(text, uuid) TO anon, authenticated;

-- للتشخيص (اختياري): اعرض سياسات الإعلانات الحالية لتتأكد من ظهورها للزوار
-- SELECT policyname, roles, cmd, qual FROM pg_policies WHERE tablename = 'advertisements';

-- 12) إدارة أقسام الدليل: المدير يضيف ويعدّل اسم القسم ويخفيه ويحذفه.
--     المحل مرتبط بالقسم بمعرّفه (category_id) وليس باسمه، لذلك تعديل اسم القسم يظهر تلقائيًا على كل محلاته.
ALTER TABLE public.business_categories ADD COLUMN IF NOT EXISTS icon text;
ALTER TABLE public.business_categories ADD COLUMN IF NOT EXISTS sort_order int NOT NULL DEFAULT 100;
ALTER TABLE public.business_categories ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='business_categories' AND column_name='slug') THEN
    ALTER TABLE public.business_categories ALTER COLUMN slug DROP NOT NULL;
  END IF;
END $$;
ALTER TABLE public.business_categories ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.business_categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.business_categories TO authenticated;
DROP POLICY IF EXISTS "public read all business categories" ON public.business_categories;
CREATE POLICY "public read all business categories" ON public.business_categories FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "admin manage business categories" ON public.business_categories;
CREATE POLICY "admin manage business categories" ON public.business_categories FOR ALL TO authenticated
  USING (public.is_site_admin()) WITH CHECK (public.is_site_admin());

-- 13) مربعات الإعلانات داخل الصفحات: مفتاح إظهار/إخفاء مربع «أعلن هنا» عند عدم وجود إعلان (الافتراضي: يظهر)
ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS show_ad_placeholder boolean NOT NULL DEFAULT true;

-- 14) العروض: إنشاء الجدول إن لم يكن موجودًا + الأعمدة + الصلاحيات + السياسات
--     (كان جدول العروض معرَّفًا في ملف قديم فقط؛ هذا القسم يغني عنه)
CREATE TABLE IF NOT EXISTS public.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  details text NOT NULL,
  image_url text NOT NULL,
  expires_at date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS business_id uuid;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS details text;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS expires_at date;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
-- علاقة العرض بالمحل (يحتاجها الموقع ليعرض اسم المحل داخل العرض)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.offers'::regclass AND contype = 'f' AND confrelid = 'public.businesses'::regclass) THEN
    ALTER TABLE public.offers ADD CONSTRAINT offers_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS offers_active_idx ON public.offers(active, created_at DESC);
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON TABLE public.offers TO anon, authenticated;
GRANT UPDATE, DELETE ON TABLE public.offers TO authenticated;

DROP POLICY IF EXISTS "public read active offers" ON public.offers;
CREATE POLICY "public read active offers" ON public.offers FOR SELECT TO anon, authenticated
  USING (active = true OR public.is_site_admin());
DROP POLICY IF EXISTS "public add offers" ON public.offers;
CREATE POLICY "public add offers" ON public.offers FOR INSERT TO anon, authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.status = 'published')
    AND length(btrim(details)) BETWEEN 5 AND 600
    AND image_url LIKE 'https://%/storage/v1/object/public/portal-media/submissions/offers/%'
  );
DROP POLICY IF EXISTS "admin manage offers" ON public.offers;
CREATE POLICY "admin manage offers" ON public.offers FOR ALL TO authenticated
  USING (public.is_site_admin()) WITH CHECK (public.is_site_admin());

NOTIFY pgrst, 'reload schema';
