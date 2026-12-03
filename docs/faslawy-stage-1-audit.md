# تقرير المرحلة الأولى — الفحص والتثبيت

**المشروع المعتمد:** Faslawy 3  
**Supabase project ref:** `axhfjaytznwzbbvqlrjq`  
**التاريخ:** 2026-12-03

## نطاق الفحص

تم فحص مستودع GitHub الحالي، إعدادات الاتصال، ملفات migrations الموجودة في Git، جداول Supabase العامة، RLS، الدوال العامة، وحالة الاختبارات والبناء. لم يتم تنفيذ أي `DROP` أو `TRUNCATE` أو `RESET` أو تعديل بنيوي أو تغيير بيانات في Supabase.

## النتيجة العامة

المستودع متصل بمشروع **Faslawy 3** من خلال المرجع `axhfjaytznwzbbvqlrjq`. هذا هو المشروع الذي اعتمده المستخدم بدل المرجع القديم المذكور في وثيقة المواصفات.

قاعدة البيانات تحتوي على الهيكل الأساسي المطلوب للنسخة الأولى، والجداول العامة المفحوصة كلها مفعّل عليها Row Level Security. توجد 28 migration مطبقة فعليًا حتى migration `010_teacher_approval_and_admin_controls`، مع migrations تأسيسية للأدوار، RLS، RPC، الدعوات، حسابات الطلاب، التخزين، وموافقة المدرسين.

## الجداول الموجودة

تشمل الجداول الأساسية:

- الحسابات والمدرسون: `profiles`, `teachers`, `tenant_members`, `assistant_permissions`
- الباقات والاشتراكات: `plans`, `subscriptions`, `platform_payments`
- الطلاب والمجموعات: `students`, `groups`, `group_students`, `group_schedules`, `group_sessions`
- الحضور والبطاقات: `attendance`, `student_qr_tokens`, `card_templates`
- الحسابات المالية: `student_charges`, `payments`, `payment_allocations`, `expenses`, `daily_closures`
- التعليم والبوابات: `exams`, `exam_scores`, `portal_invites`, `guardian_links`
- الإشعارات والتدقيق والمزامنة: `message_templates`, `message_consents`, `notifications`, `audit_logs`, `sync_actions`

## الدوال وRPC الموجودة

الدوال العامة المهمة الموجودة:

- `create_student_with_limit`
- `create_group_with_limit`
- `create_exam_with_limit`
- `record_attendance_idempotent`
- `reverse_payment_atomic`
- `redeem_portal_invite_atomic`
- `submit_teacher_registration`
- `admin_list_teachers_overview`
- `admin_review_teacher_application`
- `admin_manage_teacher_subscription`

وتوجد دوال أمان داخل schema `private`، منها:

- `private.current_is_super_admin()`
- `private.current_is_approved_center_actor(uuid)`

الدوال الحساسة مملوكة لـ `postgres` ومعلّمة `SECURITY DEFINER` مع `search_path` مقيد، وهو اتجاه صحيح أمنيًا ويحتاج فقط لاختبارات صلاحيات كاملة على رحلات حقيقية.

## سبب خطأ الباقات المكتشف

سياسة قراءة الباقات الحالية هي منطقيًا:

```sql
(is_active AND is_public) OR private.current_is_super_admin()
```

الدالة `private.current_is_super_admin()` لديها `EXECUTE` للمستخدم `authenticated`، وليس `anon`. صفحة البداية تقرأ الباقات قبل تسجيل الدخول، لذلك يقوم Supabase بتقييم السياسة للمستخدم الزائر ويظهر:

```text
permission denied for function current_is_super_admin
```

هذا ليس دليلًا على أن قاعدة البيانات تالفة. إنه خلل في تركيب سياسة القراءة العامة. الإصلاح الآمن المقترح في المرحلة الثانية هو فصل سياسة القراءة العامة عن سياسة المالك، بحيث يستطيع الزائر قراءة الباقات العامة دون استدعاء دالة المالك، بينما تظل عمليات المالك محمية بسياسة منفصلة.

## اختبارات المستودع

- الاختبارات: **23 ناجحة من 23**.
- TypeScript: **ناجح بلا أخطاء**.
- Production build: **ناجح**.
- فحص Git: لا توجد تغييرات غير محفوظة قبل إضافة هذا التقرير.
- لا توجد عمليات حذف أو إعادة ضبط لقاعدة البيانات.

## ملاحظات التثبيت

1. تم تثبيت المشروع المعتمد: **Faslawy 3 / `axhfjaytznwzbbvqlrjq`**.
2. تم تثبيت أن الكود وملف migration 010 يشيران إلى نفس المشروع.
3. تم تثبيت أن الجداول الرئيسية موجودة وأن RLS مفعّل عليها.
4. قاعدة البيانات ما زالت شبه فارغة: يوجد ملف مستخدم واحد وباقة واحدة، ولا توجد بيانات مدرسين أو طلاب أو مجموعات أو حركات مالية فعلية؛ لذلك لم تُثبت بعد الرحلات الكاملة من الواجهة إلى القاعدة ببيانات حقيقية.
5. يوجد فرق بين وثيقة المواصفات والواقع: الوثيقة ذكرت مرجعًا آخر، لكن المستخدم اعتمد رسميًا مشروع Faslawy 3 في هذه المهمة.
6. الواجبات ليست جزءًا من الهيكل الحالي، كما يظهر من migration الخاصة بحسابات الطلاب بدون واجبات؛ ستحتاج مرحلة مستقلة إذا ظلّت ضمن نطاق الإصدار الأول.

## قرار المرحلة

المرحلة الأولى مكتملة. لا توجد حاجة لتغيير بنية البيانات قبل إصلاح سياسة قراءة الباقات واختبار الدخول وموافقة المدرس.

**المرحلة التالية المقترحة:** إصلاح سياسة قراءة الباقات العامة بأقل Migration آمنة، ثم اختبار صفحة البداية وقسم الباقات قبل الانتقال إلى رحلة تسجيل المدرس وموافقته.
