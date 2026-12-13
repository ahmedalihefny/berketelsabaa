-- تحديث بوابة بركة السبع: نشر المحلات تلقائيًا + العروض + أقسام الخدمات
-- نفّذ الكود كاملًا مرة واحدة من Supabase > SQL Editor > New query.

-- 1) إضافة الأقسام المطلوبة دون تكرارها
INSERT INTO public.business_categories (name, icon, sort_order, is_active)
SELECT v.name, v.icon, v.sort_order, TRUE
FROM (VALUES
 ('المحاماة ومكاتب المحاماة','⚖️',80),
 ('المحاسبون ومكاتب المحاسبة','🧾',90),
 ('الدليفري وخدمات التوصيل','🛵',100)
) AS v(name,icon,sort_order)
WHERE NOT EXISTS (
 SELECT 1 FROM public.business_categories c WHERE c.name = v.name
);

-- 2) السماح بأن تكون القرية غير مطلوبة في الجداول القديمة
ALTER TABLE public.business_submissions ALTER COLUMN village_id DROP NOT NULL;
ALTER TABLE public.businesses ALTER COLUMN village_id DROP NOT NULL;

-- 3) عند إرسال بيانات محل: يُضاف مباشرة إلى دليل المحلات بحالة منشور
CREATE OR REPLACE FUNCTION public.publish_business_submission_automatically()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.businesses
    (name, slug, description, category_id, address, phone, whatsapp,
     cover_image_url, status, published_at, latitude, longitude)
  VALUES
    (NEW.business_name,
     lower(regexp_replace(coalesce(NEW.business_name,'business'), '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,8),
     NEW.description,
     NEW.category_id,
     NEW.address,
     NEW.phone,
     NEW.whatsapp,
     NEW.cover_image_url,
     'published',
     now(),
     NEW.latitude,
     NEW.longitude);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS publish_business_submission_automatically ON public.business_submissions;
CREATE TRIGGER publish_business_submission_automatically
AFTER INSERT ON public.business_submissions
FOR EACH ROW EXECUTE FUNCTION public.publish_business_submission_automatically();

-- 4) جدول العروض: صورة + تفاصيل + المحل + تاريخ انتهاء اختياري
CREATE TABLE IF NOT EXISTS public.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  details text NOT NULL,
  image_url text NOT NULL,
  expires_at date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public read active offers" ON public.offers;
CREATE POLICY "public read active offers"
ON public.offers FOR SELECT TO anon, authenticated
USING (active = true OR public.is_site_admin());

DROP POLICY IF EXISTS "public add offers" ON public.offers;
CREATE POLICY "public add offers"
ON public.offers FOR INSERT TO anon, authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.businesses b
          WHERE b.id = business_id AND b.status = 'published')
);

DROP POLICY IF EXISTS "admin manage offers" ON public.offers;
CREATE POLICY "admin manage offers"
ON public.offers FOR ALL TO authenticated
USING (public.is_site_admin())
WITH CHECK (public.is_site_admin());

-- 5) تأكيد صلاحية المدير لحذف أي محل مخالف (إن لم تكن سياسة الحذف موجودة)
DROP POLICY IF EXISTS "admin delete businesses" ON public.businesses;
CREATE POLICY "admin delete businesses"
ON public.businesses FOR DELETE TO authenticated
USING (public.is_site_admin());

-- 6) رفع صورة العرض داخل مجلد submissions الموجود في bucket portal-media
-- إذا كانت سياسة الرفع الحالية تسمح بمجلد submissions فلا يلزم تعديل Storage.
NOTIFY pgrst, 'reload schema';
