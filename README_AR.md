# بوابة بركة السبع وقراها — النسخة المطورة

## الملفات
- index.html: الصفحة الرئيسية.
- styles.css: التصميم المتجاوب.
- script.js: عرض بيانات Supabase والأخبار والإعلانات.
- shops.html: دليل الأنشطة.
- business.html: تفاصيل النشاط عبر id.
- news.html: تفاصيل الخبر عبر id.
- admin.html و admin.js: إدارة الإعلانات بحساب المدير.
- supabase-config.js: إعداد الاتصال بمفتاح publishable العام.
- assets/lion-logo.jpg: شعار الأسد الذي أرسله صاحب الموقع.

## النشر
استبدل ملفات المستودع بهذه الملفات وارفع مجلد assets كاملاً. Vercel ينشر تلقائياً بعد Commit.

## إدارة الإعلانات
افتح /admin.html وسجل الدخول بحساب المدير في Supabase Auth. أضف صورة الإعلان ورابط المعلن وحدد موضع العرض. تستخدم اللوحة جدول advertisements الحالي وحقوله: title,image_url,target_url,placement,active,start_date,end_date.

## تنبيه أمني
لا تضع أي مفتاح sb_secret أو service_role في ملفات الموقع. يجب أن تمنع سياسات RLS في Supabase أي زائر غير مدير من تعديل جدول advertisements.
