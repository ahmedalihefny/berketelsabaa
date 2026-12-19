-- تحديث رابط الموقع وعداد الزوار وإتاحة قراءة أقسام الأنشطة
-- آمن لإعادة التنفيذ ولا يحذف بيانات أو جداول قائمة.

GRANT SELECT ON TABLE public.business_categories TO anon, authenticated;
DROP POLICY IF EXISTS "public read all business categories" ON public.business_categories;
CREATE POLICY "public read all business categories"
ON public.business_categories
FOR SELECT TO anon, authenticated
USING (TRUE);

ALTER TABLE public.business_submissions
  ADD COLUMN IF NOT EXISTS location_url TEXT;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS location_url TEXT;

CREATE TABLE IF NOT EXISTS public.site_stats (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  total_visits BIGINT NOT NULL DEFAULT 0
);

INSERT INTO public.site_stats (id, total_visits)
VALUES (TRUE, 0)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.site_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public read site stats" ON public.site_stats;
CREATE POLICY "public read site stats"
ON public.site_stats
FOR SELECT TO anon, authenticated
USING (TRUE);

CREATE OR REPLACE FUNCTION public.increment_site_visits()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE current_total BIGINT;
BEGIN
  UPDATE public.site_stats
  SET total_visits = total_visits + 1
  WHERE id = TRUE
  RETURNING total_visits INTO current_total;
  RETURN current_total;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_site_visits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_site_visits() TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
