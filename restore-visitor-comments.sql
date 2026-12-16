-- استعادة ظهور تعليقات الزوار فور إرسالها.
-- لا يحذف أي تعليق، ولا يغير صلاحيات المدير.
BEGIN;

-- إظهار التعليقات القديمة التي كانت تنتظر المراجعة.
-- التعليقات المخفية status='hidden' تظل مخفية.
UPDATE public.business_comments
SET status = 'approved'
WHERE status = 'pending';

-- السماح للزائر بإرسال تعليق معتمد ليظهر فورًا.
DROP POLICY IF EXISTS "public submit business comments" ON public.business_comments;
CREATE POLICY "public submit business comments"
ON public.business_comments
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'approved'
  AND length(trim(guest_name)) BETWEEN 2 AND 80
  AND length(trim(comment)) BETWEEN 3 AND 1500
  AND (rating IS NULL OR rating BETWEEN 1 AND 5)
);

-- سياسة القراءة الحالية تبقى كما هي: approved للزوار، والمدير يرى الكل.
-- سياسة "admin manage business comments" لا يتم حذفها أو تعديلها.
NOTIFY pgrst, 'reload schema';
COMMIT;
