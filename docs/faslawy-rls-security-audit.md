# تقرير تدقيق أمان RLS — Faslawy 3

**المشروع:** Supabase `Faslawy 3`
**المعرّف:** `axhfjaytznwzbbvqlrjq`
**تاريخ التدقيق:** 4 ديسمبر 2026
**نطاق التدقيق:** RLS، صلاحيات الأدوار، دوال RPC، دوال `SECURITY DEFINER`، وتعريض REST

## النتيجة المختصرة

لم تظهر ثغرة RLS حرجة أو مسار وصول عام إلى بيانات المراكز. جميع جداول `public` التشغيلية وعددها 29 مفعّل عليها RLS. الوصول العام محصور في قراءة الباقات المنشورة فقط، بينما الجداول الحساسة لا تمنح صلاحيات جدولية لـ `anon` أو `public`.

## نتائج الفحص

- **RLS:** كل الجداول الـ29 في مخطط `public` لديها `rls_enabled = true`. لا يوجد جدول عام خارج RLS في النطاق المفحوص.
- **FORCE RLS:** لا توجد جداول تعتمد على `FORCE RLS`، لكن أدوار التطبيق لا تملك صلاحيات مالك الجداول؛ والحماية الفعلية عبر RLS والسياسات والصلاحيات الممنوحة للأدوار العامة.
- **سياسات anon/public:** السياسة الوحيدة هي `plans_select_published` على جدول `plans`، وتسمح فقط بـ `is_active AND is_public`.
- **سياسات ناقصة:** البحث عن `SELECT` بلا شرط، أو `INSERT` بلا `WITH CHECK`، أو `UPDATE` بلا شروط، أعاد نتيجة فارغة.
- **صلاحيات الجداول:** لا توجد صلاحيات جدولية لـ `anon` أو `public` خارج `plans`; صلاحيات `authenticated` محكومة بسياسات RLS المقيدة بالمركز والصلاحيات.
- **دوال SECURITY DEFINER:** الدوال الداخلية في `private` غير قابلة للتنفيذ من `anon` أو `public`. الدوال المستخدمة كـ triggers في `public` (`log_profile_status_change` و`set_new_teacher_pending`) غير قابلة للتنفيذ من الأدوار العامة. دوال المساعدة في `app` لها `SECURITY DEFINER` لكنها غير قابلة للوصول من API لأن مخطط `app` لا يمنح `USAGE` لـ `anon` أو `authenticated` أو `public`.
- **REST بصلاحية anon:**
  - `GET /rest/v1/plans`: HTTP `200` ويعيد الباقات المنشورة فقط.
  - `GET /rest/v1/subscriptions`: HTTP `401` بسبب عدم وجود صلاحية جدولية لـ `anon`.
  - `GET /rest/v1/platform_payments`: HTTP `401` بسبب عدم وجود صلاحية جدولية لـ `anon`.
  - `GET /rest/v1/rpc/admin_manage_teacher_subscription`: HTTP `404` بدون جلسة وبلا تعريف عام قابل للاستدعاء.
  - `GET /rest/v1/rpc/is_super_admin`: HTTP `404` لأن مخطط `app` غير معرّض عبر API.
- **اختبار RLS بمحاكاة الهويات داخل transaction قراءة فقط:**
  - `anon_public_plans = 1`.
  - `regular_teacher_subscriptions = 0`.
  - `regular_teacher_platform_payments = 0`.
  - `super_admin_subscriptions = 1`.
  - `super_admin_platform_payments = 0`.
  - انتهت transaction بـ `ROLLBACK` ولم تُجرَ أي كتابة.

## التحذيرات المتبقية

1. **Leaked Password Protection معطلة** في Supabase Auth. هذا إعداد Authentication خارجي وليس ثغرة RLS. يجب تفعيله من لوحة Supabase عبر: `Authentication → Password Security → Leaked password protection`.
2. يوجد تحذير أداء بسبب عدة سياسات permissive على `plans` و`teachers`. السياسات لا تمنح وصولاً عاماً غير مقصود؛ بعضها يكرر شرط `super_admin` بصيغتين، وإزالتها تحتاج اختباراً منفصلاً حتى لا تتغير دلالة الصلاحيات.

## الخلاصة

لا توجد ثغرة RLS أخرى مثبتة في الفحص الحالي. تم التحقق من عدم وجود وصول عام للجداول الحساسة، وعدم وجود سياسات بلا شروط، وعدم تعريض مخططات `app/private` عبر REST. يظل تفعيل حماية كلمات المرور المسربة الإجراء الأمني الخارجي الموصى به قبل الإطلاق.

## تحديث لاحق — Migration 015

تم دمج السياسات permissive المتكررة على `plans` و`teachers` في `015_consolidate_plans_teachers_rls`. بقيت قراءة `anon` للباقات المنشورة فقط، وبقيت عمليات إدارة الباقات محصورة في `super_admin`، وبقي تسجيل المدرس الذاتي محصوراً في طلب معلّق غير نشط. اختفى تحذير `multiple_permissive_policies` من Supabase، ونجح اختبار السلوك داخل transaction انتهت بـ `ROLLBACK`.
