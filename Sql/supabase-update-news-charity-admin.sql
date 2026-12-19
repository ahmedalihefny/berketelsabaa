-- تحديث بوابة بركة السبع: إدارة الأخبار والحالات الخيرية واسم المدير
-- انسخ هذا الملف كاملًا إلى Supabase > SQL Editor > New query ثم اضغط Run مرة واحدة.

-- 1) حقول المحرر / المصدر في الأخبار
ALTER TABLE public.news
  ADD COLUMN IF NOT EXISTS byline_type TEXT NOT NULL DEFAULT 'editor',
  ADD COLUMN IF NOT EXISTS byline_name TEXT;

-- 2) جدول الحالات الخيرية
CREATE TABLE IF NOT EXISTS public.charity_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  image_url TEXT NOT NULL,
  donation_method TEXT NOT NULL,
  donation_details TEXT,
  contact_info TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.charity_cases ENABLE ROW LEVEL SECURITY;

-- 3) سياسات قراءة الأخبار المنشورة وإدارة الأخبار للمدير
DROP POLICY IF EXISTS "public read published news" ON public.news;
CREATE POLICY "public read published news" ON public.news
  FOR SELECT TO anon, authenticated USING (status = 'published' OR public.is_site_admin());
DROP POLICY IF EXISTS "admin manage news" ON public.news;
CREATE POLICY "admin manage news" ON public.news
  FOR ALL TO authenticated USING (public.is_site_admin())
  WITH CHECK (public.is_site_admin());

-- 4) سياسات الحالات الخيرية
DROP POLICY IF EXISTS "public read published charity cases" ON public.charity_cases;
CREATE POLICY "public read published charity cases" ON public.charity_cases
  FOR SELECT TO anon, authenticated USING (status = 'published' OR public.is_site_admin());
DROP POLICY IF EXISTS "admin manage charity cases" ON public.charity_cases;
CREATE POLICY "admin manage charity cases" ON public.charity_cases
  FOR ALL TO authenticated USING (public.is_site_admin())
  WITH CHECK (public.is_site_admin());

-- 5) السماح للمدير برفع صور الأخبار والحالات داخل مجلد editorial في bucket portal-media
DROP POLICY IF EXISTS "admin upload editorial media" ON storage.objects;
CREATE POLICY "admin upload editorial media" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'portal-media' AND (storage.foldername(name))[1] = 'editorial' AND public.is_site_admin());
DROP POLICY IF EXISTS "admin update editorial media" ON storage.objects;
CREATE POLICY "admin update editorial media" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'portal-media' AND (storage.foldername(name))[1] = 'editorial' AND public.is_site_admin())
  WITH CHECK (bucket_id = 'portal-media' AND (storage.foldername(name))[1] = 'editorial' AND public.is_site_admin());
DROP POLICY IF EXISTS "admin delete editorial media" ON storage.objects;
CREATE POLICY "admin delete editorial media" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'portal-media' AND (storage.foldername(name))[1] = 'editorial' AND public.is_site_admin());

NOTIFY pgrst, 'reload schema';
