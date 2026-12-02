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

## الترحيل المضاف للترقية (`010_teacher_approval_and_admin_controls.sql`)

- إضافة مسار اعتماد المدرسين (`pending` -> `approved` / `rejected` / `suspended` / `terminated`) مع حفظ البيانات الحالية وحساب المالك `super_admin` دون مساس.
- منع تعديل `role` أو `status` أو `approval_status` أو الحدود من طرف المستخدم غير المالك عبر Triggers وسياسات RLS تقييدية (`RESTRICTIVE`).
- إضافة صلاحيات الكتابة للمالك على جدول `plans` (`GRANT INSERT, UPDATE, DELETE TO authenticated` مع سياسات `super_admin` فقط).
- إضافة دوال إدارة المالك الكاملة (`submit_teacher_registration`, `admin_list_teachers_overview`, `admin_review_teacher_application`, `admin_manage_teacher_subscription`) وتفعيل حد الامتحانات الشهرية وتسجيل كل قرار في `audit_logs`.

