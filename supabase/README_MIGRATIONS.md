# سجل ترحيلات قاعدة بيانات فصلاوي (Supabase: axhfjaytznwzbbvqlrjq)

## حالة الإنتاج الحالية (تم التحقق منها بتاريخ 2 ديسمبر 2026)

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

