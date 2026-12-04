# سجل ترحيلات قاعدة بيانات فصلاوي (Supabase: axhfjaytznwzbbvqlrjq)

## حالة الإنتاج الحالية (تم فحصها فعلياً بتاريخ 2 ديسمبر 2026)

> **تصحيح:** الفحص المباشر للقاعدة أظهر أن الترحيل `010` **لم يكن مُطبَّقاً** (لا يوجد `approval_status` في `profiles` أو `teachers`، ولا دوال `submit_teacher_registration` / `admin_*`). كذلک لا توجد سياسة `SELECT` على جدول `plans`. راجع القسم الأخير.

قاعدة البيانات الحية `Faslawy 3` (`https://axhfjaytznwzbbvqlrjq.supabase.co`) تحتوي بالفعل على جميع الترحيلات التالية ولا يجوز إعادة تشغيل `db reset` أو إعادة تطبيق المخطط المبدئي:

1. `001_schema` — 29 جدولاً في مخطط `public` (الحسابات والأدوار، الباقات والاشتراكات، الطلاب والمجموعات والجداول، الحضور والمزامنة، المالية، الامتحانات والدرجات، أولياء الأمور والإشعارات، سجل التدقيق).
2. `002_rls_policies` — تفعيل RLS على جميع الجداول الـ 29 وعزل بيانات كل مركز/مدرس.
3. `003_functions_rpc` — دوال العمليات وحدود الباقات.
4. `004_portal_invite_atomic` — استرداد الدعوات الذري.
5. `005_redeem_invite_execute_privilege` — صلاحيات تنفيذ دعوات البوابة.
6. `006_redeem_invite_revoke_public` — تقييد الاستدعاء العام.
7. `007_faslawy3_student_accounts_no_homework` — حسابات الطلاب وحصر الامتحانات في `mcq` و`essay` فقط دون بنك أسئلة أو واجبات.
8. `008_revoke_anon_rpc_execute` — إلغاء صلاحية تنفيذ الدوال على `anon`.
9. `009_storage_card_templates_policies` — سياسات مخزن `card-templates` الخاص.

## تحسينات 2 ديسمبر 2026 المطبقة مباشرة على الإنتاج (لا تعِد تنفيذها)

- عزل الدوال الحساسة في مخطط `private` وتحويل واجهات RPC العامة الست إلى `SECURITY INVOKER` مع `search_path` فارغ:
  - `create_student_with_limit`
  - `create_group_with_limit`
  - `create_exam_with_limit`
  - `record_attendance_idempotent`
  - `redeem_portal_invite_atomic`
  - `reverse_payment_atomic`
- توحيد سياسات القراءة والكتابة وتحسين استدعاءات `(select auth.uid())`.
- إضافة الفهارس الناقصة للمفاتيح الخارجية.
- الإبقاء على القراءة العامة لجدول `plans` المنشورة فقط لـ `anon`.

## الترحيل المضاف للترقية (`010_teacher_approval_and_admin_controls.sql` — المراجعة الثانية المُصلحة)

- **فصل حالة الموافقة عن قيود `status` القديمة**: يعتمد النظام على العمود الجديد `approval_status` (`pending` / `approved` / `rejected` / `suspended` / `terminated`) بينما تحافظ الدالة الداخلية `private._resolve_compatible_status` على التوافق الكامل مع قيود CHECK الموجودة في `profiles.status` و`teachers.status` دون كتابة قيم غير مسموحة (`pending` / `rejected` / `terminated`) داخل `status`.
- **أقل امتياز ممكن على مخطط `private`**: منح `USAGE` فقط لـ `authenticated` دون `PUBLIC` أو `anon`، مع إلغاء جميع الصلاحيات الافتراضية على الدوال والجداول وحصر `EXECUTE` في الدوال المربوطة بـ `auth.uid()` داخلياً (دون قبول أي معرف مستخدم خارجي `p_actor_id` أو `p_user_id`) ونقل قراءة `auth.users` إلى داخل `SECURITY DEFINER`.
- **حماية صارمة للصلاحيات ضد التعديل الذاتي**: إزالة الاعتماد على `current_user` تماماً داخل دوال `SECURITY DEFINER`، واستخدام `auth.uid()` وبيانات JWT و`session_user` و`current_setting('role', true)` عبر محفزات `BEFORE INSERT OR UPDATE` على `profiles` و`teachers`، بالإضافة إلى محفزات `BEFORE INSERT OR UPDATE OR DELETE` وسياسات `RESTRICTIVE` على جميع الجداول التشغيلية للمركز.
- **إصلاح `plans` وإدارة المالك الكاملة**: منح صلاحيات `plans` لـ `super_admin` فقط، وتوفير دوال `submit_teacher_registration`, `admin_list_teachers_overview`, `admin_review_teacher_application`, `admin_manage_teacher_subscription` مع محولات آمنة لسجلات `audit_logs` و`notifications`.



## المراجعة الثالثة للترحيل 010 (متوافقة مع المخطط الحي)

التعديلات التي أُجريت على الملف قبل تطبيقه (لم يُنفَّذ على القاعدة بعد):

- **منع الأعمدة المكررة**: القاعدة الحية فيها أصلاً `plans.max_monthly_exams` و`subscriptions.max_students/max_groups/max_assistants/max_monthly_exams` و`teachers.contact_phone`، وهي التي تقرأها محفزات `trg_enforce_limit_*` الموجودة. أُلغيت الأعمدة المكررة (`custom_max_*` و`max_exams_per_month` و`teachers.phone`) حتى لا تُحفظ الحدود في أعمدة لا يقرؤها أحد.
- **حالات الاشتراك** مطابقة لقيد `subscriptions_status_check`: `active / expiring_soon / expired / suspended` (كانت `trialing / past_due / canceled` ستفشل).
- **سياسة قراءة `plans`**: أُضيفت `plans_select_published` (كانت RLS مفعّلة بلا أي سياسة قراءة، فلا يرى أحد الباقات).
- **محفّز `auth.users`** لا يمنع إنشاء الحساب إذا فشل تسجيل المدرس (يُسجَّل تحذير فقط، والتطبيق يعيد المحاولة عند أول دخول).
- أُزيل محفز `trg_enforce_monthly_exam_quota` المكرر لأن `trg_enforce_limit_exams` يغطيه.

## توافق الواجهة مع المخطط الحي

الواجهة كانت تستدعي دوال RPC بوسائط وأسماء أعمدة مختلفة عن القاعدة. تم تعديل `src/lib/supabaseService.ts` ليطابق التواقيع الفعلية:
`create_student_with_limit(p_teacher_id, p_numeric_code, p_name, p_grade, p_guardian_phone, p_notes)` و`create_group_with_limit(..., p_capacity)` و`create_exam_with_limit(..., p_exam_date, p_max_score, p_notes)` و`record_attendance_idempotent(p_teacher_id, p_session_id, p_student_id, p_method, p_client_action_id, p_client_scanned_at)` و`redeem_portal_invite_atomic(p_invite_code_hash, p_guardian_user_id, p_display_name, p_phone)` و`reverse_payment_atomic(p_teacher_id, p_payment_id, p_reason)`.

## تم التطبيق

تم تطبيق الترحيل `010` (المراجعة الثالثة) على القاعدة الحية `axhfjaytznwzbbvqlrjq` بنجاح، وتم التحقق: المالك ما زال `super_admin/active/approved`، والدوال الأربع الجديدة موجودة، وسياسة `plans_select_published` فعّالة، والدوال الست الأساسية ما زالت قابلة للتنفيذ لـ `authenticated`.
تعديلان أُضيفا أثناء المراجعة: إعادة منح `EXECUTE` للدوال الست في مخطط `private` (كان `REVOKE ALL` سيعطّلها)، واستثناء في محفز الحماية يسمح لولي الأمر باسترداد دعوته.

## الترحيل 011 — إصلاح القراءة العامة الآمنة للباقات

تم تطبيق `011_fix_public_plan_read_policy` على القاعدة الحية بإصدار `20261203074812`.

- سياسة `plans_select_published` متاحة لـ `anon` و`authenticated` وتسمح فقط بقراءة الباقات التي تحقق `is_active AND is_public`.
- سياسة `plans_select_super_admin` متاحة لـ `authenticated` فقط وتستخدم `private.current_is_super_admin()` لقراءة الباقات الإدارية.
- لم يتم تعديل أي جدول أو صف أو بيانات؛ التغيير يقتصر على سياسات RLS.
- تم التحقق من REST بدون تسجيل دخول: HTTP `200` وإرجاع الباقة العامة بنجاح.

## الترحيل 012 — إصلاح إشعارات وسجل تدقيق مراجعة المدرس

تم تطبيق `012_fix_teacher_review_notifications_audit` على القاعدة الحية بعد اختبار المرحلة الثالثة.

- تم إصلاح محولي `private._safe_insert_notification` و`private._safe_insert_audit_log` لاستخدام `array_append` الصحيح عند بناء SQL الديناميكي.
- السبب السابق كان استخدام concatenation scalar مع مصفوفات PostgreSQL، ما كان يولّد `malformed-array-literal` ويتم ابتلاعه بواسطة معالج الأخطاء الاختياري؛ لذلك كانت حالة المدرس تتغير دون إنشاء الإشعار وسجل التدقيق.
- لم يتم تعديل أي بيانات موجودة، والإصلاح يقتصر على استبدال دالتين داخليتين.
- اختبار transaction مؤقت نجح في: تسجيل المدرس، منع التكرار، قبول المدرس، تفعيل `profiles` و`teachers`، إنشاء إشعار واحد، وإنشاء سجل تدقيق واحد، ثم تم تنفيذ `ROLLBACK`.
- اختبارات الحماية نجحت: المدرس غير الإداري لا يستطيع المراجعة، والرفض يتطلب سبباً.

## المرحلة الرابعة — اختبار الاشتراكات والباقات

تم فحص `main` عند `de9d2c2`، ثم اختبار مسار الباقات والاشتراكات على مشروع `axhfjaytznwzbbvqlrjq` دون ترك بيانات إنتاجية.

- تم التحقق من إنشاء/اختيار الباقة، ربطها بمدرس، حالة الاشتراك `active`، والحدود `max_students`, `max_groups`, `max_assistants`, و`max_monthly_exams` عبر `public.admin_manage_teacher_subscription`.
- تم تنفيذ اختبار تكامل داخل transaction مؤقتة بقيم حدود `7/3/1/11` ثم `ROLLBACK`؛ نجح الاستدعاء عبر هوية `super_admin`، وبعده كانت نتائج التنظيف `0` مدرسين و`0` اشتراكات و`0` دفعات اختبار.
- تم فحص RLS: قراءة الباقات المنشورة عامة، بينما إدراج/تحديث/حذف الباقات والاشتراكات ومدفوعات المنصة محصور في `super_admin`، ودالة إدارة الاشتراك تتحقق داخلياً من هوية `super_admin`.
- أُزيل fallback العميل الذي كان ينفذ `upsert` مباشراً عند غياب RPC؛ أصبح المسار يفشل مغلقاً برسالة واضحة بدلاً من تجاوز التحقق الذري والصلاحيات.
- أضيف اختبار regression ثابت في `src/lib/subscriptionFlow.test.ts` لمنع عودة هذا المسار.

## المرحلة الخامسة — تدقيق الصلاحيات ودوال SECURITY DEFINER

كشف فحص Supabase الأمني أن الدالتين `public.log_profile_status_change()` و`public.set_new_teacher_pending()` كانتا قابلتين للتنفيذ من `PUBLIC` و`anon` و`authenticated` رغم أنهما مستخدمتان فقط كمحفزين على جدول `profiles`.

تم تطبيق `013_revoke_exposed_security_definer` على الإنتاج. أعيد تعريف الدالتين باستخدام `SET search_path = ''` وتأهيل مراجع الجداول صراحةً، ثم سُحبت صلاحية `EXECUTE` من `PUBLIC`, `anon`, و`authenticated`. بقي محفزا `trg_log_profile_status_change` و`trg_new_teacher_pending` مرتبطين بالدالتين.

بعد الإصلاح أصبحت نتائج الصلاحيات للدالتين: `anon_execute=false`, `authenticated_execute=false`, و`public_execute=false`، مع بقاء `security_definer=true` و`search_path` فارغًا. لم تُنشأ أي بيانات اختبار ولم تُجرَ تغييرات على بيانات المستخدمين.

أعاد فحص Supabase الأمني اختفاء تحذيرات الدوال المكشوفة. بقي تنبيه مستقل واحد: حماية كلمات المرور المسربة في Supabase Auth غير مفعلة، وهو إعداد Auth خارجي لا يتم تغييره ضمن Migration قاعدة البيانات؛ يجب تفعيله من إعدادات Authentication/Password Security في لوحة Supabase.

أضيف الاختبار الثابت `src/lib/migration013Security.test.ts` لمنع إعادة كشف الدالتين مستقبلًا.

## إصلاح مسار ظهور طلب تسجيل المعلم — 3 ديسمبر 2026

أظهر الفحص أن قاعدة الإنتاج لا تحتوي حالياً على سجلات مدرسين أو حسابات اختبار، وأن
`public.admin_list_teachers_overview()` يعمل عند استدعائه بهوية `super_admin`. كان
الخلل في طبقة العميل: أي خطأ صلاحيات أو قاعدة بيانات من RPC كان يتحول إلى fallback
صامت، ثم كانت لوحة المالك تحول أي خطأ متبقٍ إلى `[]`، فتظهر كأنها لا تحتوي طلبات
بدلاً من إظهار سبب العطل.

تم إصلاح المسار بحيث:

- لا يتم استخدام fallback القديم إلا إذا كانت دالة RPC غير موجودة فعلاً (`PGRST202`).
- يتم تمرير أخطاء RLS/الصلاحيات/قاعدة البيانات للمستخدم بدلاً من إخفائها.
- لا يتم ابتلاع فشل `submit_teacher_registration` بعد إنشاء جلسة تسجيل المعلم أو عند
  إعادة المحاولة بعد أول دخول.
- أضيف اختبار regression ثابت في `src/lib/teacherRegistrationFlow.test.ts`.

لم تُنشأ حسابات أو اشتراكات أو دفعات اختبار في قاعدة الإنتاج، ولم تُطبق Migration
جديدة على قاعدة البيانات؛ الإصلاح برمجي في الواجهة فقط.

## المرحلة الرابعة — نتيجة الاختبار الحي بصلاحية super_admin

تم استكمال اختبار المرحلة الرابعة على مشروع `Faslawy 3` بتاريخ 4 ديسمبر 2026 دون ترك بيانات تجريبية:

- نجح استدعاء `admin_manage_teacher_subscription` بحالة `expiring_soon` وحدود موروثة من الباقة.
- نجح تحديث نفس الاشتراك بحالة `suspended` وحدود مخصصة (`77/9/4/12`) مع إعادة استخدام سجل الاشتراك.
- تم التحقق من إنشاء سجلي تدقيق داخل transaction، ثم انتهت العملية بـ `ROLLBACK`.
- تم اختبار رفض المدرس العادي لاستدعاء RPC الحساس، ونجح الرفض برسالة `FORBIDDEN`.
- بقيت أعداد الإنتاج بعد الاختبار: اشتراك واحد ودفعات منصة صفر؛ لم تُحذف أو تُنشأ بيانات إنتاجية.

## الترحيل 014 — تحسين أداء RLS والفهارس

تم تطبيق `014_rls_performance_cleanup` على القاعدة الحية دون تعديل الصفوف أو البيانات:

- إزالة الفهرس المكرر `idx_teachers_owner` مع الإبقاء على الفهرس المكافئ.
- إعادة تعريف `profiles_update_self` باستخدام `(select auth.uid())` ولفّ دوال الصلاحيات لتجنب إعادة التقييم لكل صف.
- اختفت تحذيرات `duplicate_index` و`auth_rls_initplan` من فحص Supabase.
- بقيت تحذيرات السياسات المتعددة في جدول `plans` و`teachers` لأنها سياسات مقصودة ومتوافقة وظيفياً، كما بقي إعداد حماية كلمات المرور المسربة في Supabase Auth بحاجة إلى تفعيل من لوحة Authentication/Password Security.

## الترحيل 015 — دمج سياسات RLS للباقات والمدرسين

تم تطبيق `015_consolidate_plans_teachers_rls` على القاعدة الحية لتحسين الأداء دون تعديل أي صفوف أو بيانات.

- تم دمج سياسات الكتابة المتكررة على `plans` في سياسة واحدة لكل عملية، مع الإبقاء على حماية `super_admin`.
- تم فصل قراءة `plans` إلى سياسة `anon` للباقات المنشورة فقط، وسياسة `authenticated` تسمح بالباقات المنشورة أو كل الباقات لـ `super_admin`.
- تم دمج سياستي إدخال `teachers` في سياسة واحدة تحافظ على السماح لـ `super_admin` أو تسجيل المدرس لطلبه المعلّق غير النشط.
- اختفى تحذير `multiple_permissive_policies` من فحص Supabase.
- اختبار RLS الحي نجح: الزائر رأى باقة منشورة واحدة، المدرس العادي مُنع من إنشاء باقة ونجح له إدخال طلب مدرس معلّق، و`super_admin` نجح في إنشاء باقة مؤقتة؛ انتهت كل العمليات بـ `ROLLBACK`.
