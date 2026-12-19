-- إصلاح ظهور الأقسام في نموذج إضافة المحل
-- نفّذ من Supabase > SQL Editor > New query

INSERT INTO public.business_categories (name, icon, sort_order, is_active)
SELECT v.name, v.icon, v.sort_order, true
FROM (VALUES
 ('طبي وأطباء','🩺',10),
 ('مطاعم وكافيهات','🍽️',20),
 ('ملابس وأزياء','👕',30),
 ('أثاث ومفروشات','🛋️',40),
 ('موبايلات وإلكترونيات','📱',50),
 ('خدمات متنوعة','🧰',60),
 ('المحاماة ومكاتب المحاماة','⚖️',80),
 ('المحاسبون ومكاتب المحاسبة','🧾',90),
 ('الدليفري وخدمات التوصيل','🛵',100)
) AS v(name, icon, sort_order)
WHERE NOT EXISTS (
 SELECT 1 FROM public.business_categories c WHERE lower(trim(c.name))=lower(trim(v.name))
);

-- السماح للزوار بقراءة الأقسام النشطة حتى تظهر في نموذج الإضافة
DO $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_policies
   WHERE schemaname='public' AND tablename='business_categories'
     AND policyname='public read active business categories'
 ) THEN
   CREATE POLICY "public read active business categories"
   ON public.business_categories
   FOR SELECT TO anon, authenticated
   USING (is_active = true OR public.is_site_admin());
 END IF;
END $$;

NOTIFY pgrst, 'reload schema';


-- إصلاح صلاحيات القراءة العامة بشكل مباشر (لا يعتمد على is_active)
GRANT SELECT ON TABLE public.business_categories TO anon, authenticated;
DROP POLICY IF EXISTS "public read all business categories" ON public.business_categories;
DROP POLICY IF EXISTS "public read active business categories" ON public.business_categories;
CREATE POLICY "public read all business categories"
ON public.business_categories
FOR SELECT TO anon, authenticated
USING (true);
NOTIFY pgrst, 'reload schema';
