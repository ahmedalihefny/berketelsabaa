-- محررو الأخبار: منح صلاحية نشر الأخبار وتعديلها دون صلاحيات المدير الكاملة.
-- يشترط أن يكون العضو قد أنشأ حسابًا بالفعل في Supabase Auth.

CREATE OR REPLACE FUNCTION public.is_news_editor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('admin','news_editor')
  );
$$;

-- المحرر يستطيع قراءة الأخبار وإضافة أخبار وتعديلها، لكن الحذف يظل للمدير.
DROP POLICY IF EXISTS "news editors insert news" ON public.news;
CREATE POLICY "news editors insert news"
ON public.news FOR INSERT TO authenticated
WITH CHECK (public.is_news_editor());

DROP POLICY IF EXISTS "news editors update news" ON public.news;
CREATE POLICY "news editors update news"
ON public.news FOR UPDATE TO authenticated
USING (public.is_news_editor())
WITH CHECK (public.is_news_editor());

-- دالة آمنة: لا يمكن استدعاؤها إلا من المدير، وتمنح/تلغي دور محرر الأخبار.
CREATE OR REPLACE FUNCTION public.admin_manage_news_editor(
  p_email text DEFAULT NULL,
  p_user_id uuid DEFAULT NULL,
  p_enable boolean DEFAULT true,
  p_display_name text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE target_id uuid; target_email text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'غير مصرح: هذه العملية للمدير فقط.';
  END IF;

  IF p_user_id IS NOT NULL THEN
    target_id := p_user_id;
    SELECT email INTO target_email FROM auth.users WHERE id = target_id;
  ELSE
    SELECT id,email INTO target_id,target_email
    FROM auth.users WHERE lower(email) = lower(trim(p_email)) LIMIT 1;
  END IF;

  IF target_id IS NULL THEN
    RAISE EXCEPTION 'لم يتم العثور على حساب بهذا البريد. اطلب من العضو إنشاء حساب أولاً.';
  END IF;

  IF target_id = auth.uid() AND NOT p_enable THEN
    RAISE EXCEPTION 'لا يمكنك إلغاء صلاحية حسابك الحالي بهذه الطريقة.';
  END IF;

  INSERT INTO public.profiles(id, display_name, role)
  VALUES (target_id, COALESCE(NULLIF(trim(p_display_name),''), split_part(COALESCE(target_email,''),'@',1)), CASE WHEN p_enable THEN 'news_editor' ELSE 'member' END)
  ON CONFLICT (id) DO UPDATE
  SET role = CASE WHEN p_enable THEN 'news_editor' ELSE 'member' END,
      display_name = COALESCE(NULLIF(trim(p_display_name),''), public.profiles.display_name);

  RETURN CASE WHEN p_enable THEN 'تم منح العضو صلاحية محرر أخبار.' ELSE 'تم إلغاء صلاحية محرر الأخبار.' END;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_news_editor(text,uuid,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_news_editor(text,uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_news_editor() TO authenticated;

NOTIFY pgrst, 'reload schema';
