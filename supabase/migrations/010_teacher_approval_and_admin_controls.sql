-- ============================================================================
-- Migration 010: Teacher Approval Gate, Super Admin Full Controls & Security
-- Project: Faslawy 3 (PostgreSQL 17 / Supabase)
-- Safe & Idempotent: Preserves all existing tables, rows, and super_admin.
-- ============================================================================

-- 1) Ensure required approval, activity, contact & quota columns exist safely
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terminated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS max_exams_per_month INTEGER;

ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS max_exams_per_month INTEGER;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS custom_max_students INTEGER,
  ADD COLUMN IF NOT EXISTS custom_max_groups INTEGER,
  ADD COLUMN IF NOT EXISTS custom_max_assistants INTEGER,
  ADD COLUMN IF NOT EXISTS custom_max_exams INTEGER;

-- Add safe status constraints if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_approval_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected', 'suspended', 'terminated'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'teachers_approval_status_check'
  ) THEN
    ALTER TABLE public.teachers
      ADD CONSTRAINT teachers_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected', 'suspended', 'terminated'));
  END IF;
END $$;

-- Preserve existing super_admin and any pre-existing active profiles/teachers
UPDATE public.profiles p
SET
  approval_status = 'approved',
  status = COALESCE(NULLIF(p.status, ''), 'active'),
  email = COALESCE(p.email, u.email),
  approved_at = COALESCE(p.approved_at, p.created_at, now())
FROM auth.users u
WHERE u.id = p.user_id
  AND (p.role = 'super_admin' OR p.status = 'active');

UPDATE public.teachers t
SET
  approval_status = CASE
    WHEN t.status = 'active' THEN 'approved'
    WHEN t.status IN ('rejected', 'suspended', 'terminated') THEN t.status
    ELSE COALESCE(NULLIF(t.approval_status, ''), 'pending')
  END,
  approved_at = CASE
    WHEN t.status = 'active' THEN COALESCE(t.approved_at, t.created_at, now())
    ELSE t.approved_at
  END;

CREATE INDEX IF NOT EXISTS idx_profiles_approval_status ON public.profiles(approval_status);
CREATE INDEX IF NOT EXISTS idx_teachers_approval_status ON public.teachers(approval_status);
CREATE INDEX IF NOT EXISTS idx_teachers_owner_user_id ON public.teachers(owner_user_id);

-- 2) Ensure schemas & helper functions exist in private with empty search_path
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon;
REVOKE ALL ON SCHEMA private FROM authenticated;

CREATE OR REPLACE FUNCTION private.is_super_admin(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles pr
    WHERE pr.user_id = p_user_id
      AND pr.role = 'super_admin'
      AND pr.status = 'active'
      AND pr.approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION private.is_approved_teacher(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles pr
    JOIN public.teachers t ON t.owner_user_id = pr.user_id
    WHERE pr.user_id = p_user_id
      AND pr.role = 'teacher_admin'
      AND pr.status = 'active'
      AND pr.approval_status = 'approved'
      AND t.status = 'active'
      AND t.approval_status = 'approved'
  );
$$;

-- Helper for RLS policies (active teacher OR approved assistant of active approved teacher)
CREATE OR REPLACE FUNCTION private.is_approved_center_actor(p_teacher_id UUID, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teachers t
    JOIN public.profiles p_owner ON p_owner.user_id = t.owner_user_id
    WHERE t.id = p_teacher_id
      AND t.status = 'active'
      AND t.approval_status = 'approved'
      AND p_owner.status = 'active'
      AND p_owner.approval_status = 'approved'
      AND (
        t.owner_user_id = p_user_id
        OR EXISTS (
          SELECT 1
          FROM public.tenant_members tm
          JOIN public.profiles p_mem ON p_mem.user_id = tm.user_id
          WHERE tm.teacher_id = t.id
            AND tm.user_id = p_user_id
            AND tm.status = 'active'
            AND p_mem.role = 'assistant'
            AND p_mem.status = 'active'
            AND p_mem.approval_status = 'approved'
        )
      )
  );
$$;

-- 3) Fix plans table privileges & strict super_admin write policy
GRANT SELECT ON public.plans TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.plans TO authenticated;

DROP POLICY IF EXISTS "plans_super_admin_write" ON public.plans;
DROP POLICY IF EXISTS "plans_super_admin_insert" ON public.plans;
DROP POLICY IF EXISTS "plans_super_admin_update" ON public.plans;
DROP POLICY IF EXISTS "plans_super_admin_delete" ON public.plans;

CREATE POLICY "plans_super_admin_insert"
  ON public.plans FOR INSERT TO authenticated
  WITH CHECK (private.is_super_admin((SELECT auth.uid())));

CREATE POLICY "plans_super_admin_update"
  ON public.plans FOR UPDATE TO authenticated
  USING (private.is_super_admin((SELECT auth.uid())))
  WITH CHECK (private.is_super_admin((SELECT auth.uid())));

CREATE POLICY "plans_super_admin_delete"
  ON public.plans FOR DELETE TO authenticated
  USING (private.is_super_admin((SELECT auth.uid())));

-- 4) Prevent privilege/role/status self-escalation on profiles & teachers
CREATE OR REPLACE FUNCTION private.guard_profile_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin') OR private.is_super_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
    RAISE EXCEPTION 'FORBIDDEN: Only platform owner can modify account role or approval status.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_privilege_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_privilege_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_profile_privilege_columns();

CREATE OR REPLACE FUNCTION private.guard_teacher_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin') OR private.is_super_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
     OR NEW.terminated_at IS DISTINCT FROM OLD.terminated_at
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     OR NEW.max_exams_per_month IS DISTINCT FROM OLD.max_exams_per_month
     OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN: Only platform owner can approve, suspend, terminate, or change teacher limits.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_teacher_privilege_columns ON public.teachers;
CREATE TRIGGER trg_guard_teacher_privilege_columns
  BEFORE UPDATE ON public.teachers
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_teacher_privilege_columns();

-- Restrictive RLS on teachers/profiles/subscriptions so non-super_admin cannot insert approved records
DROP POLICY IF EXISTS "profiles_self_insert_pending" ON public.profiles;
CREATE POLICY "profiles_self_insert_pending"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND role = 'teacher_admin'
    AND status = 'pending'
    AND approval_status = 'pending'
  );

DROP POLICY IF EXISTS "teachers_self_insert_pending" ON public.teachers;
CREATE POLICY "teachers_self_insert_pending"
  ON public.teachers FOR INSERT TO authenticated
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND approval_status = 'pending'
  );

-- 5) Automatic pending teacher registration on Auth user creation + explicit RPC
CREATE OR REPLACE FUNCTION private.register_pending_teacher_for_user(
  p_user_id UUID,
  p_email TEXT,
  p_display_name TEXT,
  p_center_name TEXT,
  p_subject TEXT,
  p_phone TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_teacher_id UUID;
  v_existing_role TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Unauthenticated request' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_existing_role
  FROM public.profiles
  WHERE user_id = p_user_id;

  IF v_existing_role = 'super_admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: Cannot overwrite super_admin profile' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.profiles (
    user_id, email, role, display_name, phone, status, approval_status, last_active_at
  )
  VALUES (
    p_user_id,
    NULLIF(TRIM(p_email), ''),
    'teacher_admin',
    COALESCE(NULLIF(TRIM(p_display_name), ''), 'مدرس جديد'),
    NULLIF(TRIM(p_phone), ''),
    'pending',
    'pending',
    now()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.profiles.display_name),
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
    last_active_at = now();

  SELECT id INTO v_teacher_id
  FROM public.teachers
  WHERE owner_user_id = p_user_id
  LIMIT 1;

  IF v_teacher_id IS NULL THEN
    INSERT INTO public.teachers (
      owner_user_id, center_name, subject, phone, status, approval_status, last_active_at
    )
    VALUES (
      p_user_id,
      COALESCE(NULLIF(TRIM(p_center_name), ''), NULLIF(TRIM(p_display_name), ''), 'مركز تعليمي جديد'),
      NULLIF(TRIM(p_subject), ''),
      NULLIF(TRIM(p_phone), ''),
      'pending',
      'pending',
      now()
    )
    RETURNING id INTO v_teacher_id;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity, entity_id, metadata)
    VALUES (
      p_user_id,
      'teacher_admin',
      'teacher_registration_submitted',
      'teachers',
      v_teacher_id,
      jsonb_build_object(
        'center_name', COALESCE(NULLIF(TRIM(p_center_name), ''), p_display_name),
        'email', p_email,
        'status', 'pending'
      )
    );
  END IF;

  RETURN v_teacher_id;
END;
$$;

CREATE OR REPLACE FUNCTION private.on_auth_user_created_teacher()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(NEW.raw_user_meta_data->>'registration_type', '') = 'teacher' THEN
    PERFORM private.register_pending_teacher_for_user(
      NEW.id,
      NEW.email,
      COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.email),
      COALESCE(NEW.raw_user_meta_data->>'center_name', NEW.raw_user_meta_data->>'display_name'),
      NEW.raw_user_meta_data->>'subject',
      NEW.raw_user_meta_data->>'phone'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_faslawy_teacher ON auth.users;
CREATE TRIGGER on_auth_user_created_faslawy_teacher
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.on_auth_user_created_teacher();

CREATE OR REPLACE FUNCTION public.submit_teacher_registration(
  p_center_name TEXT,
  p_subject TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_display_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;
  RETURN private.register_pending_teacher_for_user(
    v_uid,
    v_email,
    p_display_name,
    p_center_name,
    p_subject,
    p_phone
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_teacher_registration(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_teacher_registration(TEXT, TEXT, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.submit_teacher_registration(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 6) Super Admin Teacher Management & Approval RPCs
CREATE OR REPLACE FUNCTION private.admin_review_teacher_application_impl(
  p_actor_id UUID,
  p_teacher_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_teacher RECORD;
  v_new_profile_status TEXT;
  v_new_approval_status TEXT;
  v_notif_title TEXT;
  v_notif_body TEXT;
BEGIN
  IF NOT private.is_super_admin(p_actor_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only super_admin can review teacher accounts.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_teacher FROM public.teachers WHERE id = p_teacher_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher record not found';
  END IF;

  IF p_decision IN ('approve', 'reactivate') THEN
    v_new_profile_status := 'active';
    v_new_approval_status := 'approved';
    v_notif_title := 'تم تفعيل حسابك في فصلاوي';
    v_notif_body := 'وافق مالك المنصة على تفعيل حسابك كمدرس. يمكنك الآن دخول لوحة إدارة مركزك.';
  ELSIF p_decision = 'reject' THEN
    v_new_profile_status := 'rejected';
    v_new_approval_status := 'rejected';
    v_notif_title := 'تم رفض طلب الانضمام';
    v_notif_body := COALESCE(NULLIF(TRIM(p_reason), ''), 'تم رفض طلب انضمام المدرس من قبل مالك المنصة.');
  ELSIF p_decision = 'suspend' THEN
    v_new_profile_status := 'suspended';
    v_new_approval_status := 'suspended';
    v_notif_title := 'تم إيقاف الحساب مؤقتاً';
    v_notif_body := COALESCE(NULLIF(TRIM(p_reason), ''), 'تم إيقاف حساب المدرس مؤقتاً من قبل مالك المنصة.');
  ELSIF p_decision = 'terminate' THEN
    v_new_profile_status := 'terminated';
    v_new_approval_status := 'terminated';
    v_notif_title := 'تم إنهاء وصول الحساب';
    v_notif_body := COALESCE(NULLIF(TRIM(p_reason), ''), 'تم إنهاء صلاحية الوصول لهذا الحساب من قبل مالك المنصة.');
  ELSE
    RAISE EXCEPTION 'Unsupported decision: %', p_decision;
  END IF;

  UPDATE public.teachers
  SET
    status = v_new_profile_status,
    approval_status = v_new_approval_status,
    rejection_reason = CASE WHEN p_decision IN ('approve', 'reactivate') THEN NULL ELSE NULLIF(TRIM(p_reason), '') END,
    approved_at = CASE WHEN p_decision IN ('approve', 'reactivate') THEN now() ELSE approved_at END,
    approved_by = CASE WHEN p_decision IN ('approve', 'reactivate') THEN p_actor_id ELSE approved_by END,
    suspended_at = CASE WHEN p_decision = 'suspend' THEN now() ELSE suspended_at END,
    terminated_at = CASE WHEN p_decision = 'terminate' THEN now() ELSE terminated_at END
  WHERE id = p_teacher_id;

  UPDATE public.profiles
  SET
    status = v_new_profile_status,
    approval_status = v_new_approval_status,
    rejection_reason = CASE WHEN p_decision IN ('approve', 'reactivate') THEN NULL ELSE NULLIF(TRIM(p_reason), '') END,
    approved_at = CASE WHEN p_decision IN ('approve', 'reactivate') THEN now() ELSE approved_at END,
    approved_by = CASE WHEN p_decision IN ('approve', 'reactivate') THEN p_actor_id ELSE approved_by END,
    updated_at = now()
  WHERE user_id = v_teacher.owner_user_id;

  INSERT INTO public.notifications (user_id, title, body, is_read)
  VALUES (v_teacher.owner_user_id, v_notif_title, v_notif_body, FALSE);

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity, entity_id, metadata)
  VALUES (
    p_actor_id,
    'super_admin',
    'teacher_' || p_decision,
    'teachers',
    p_teacher_id,
    jsonb_build_object(
      'owner_user_id', v_teacher.owner_user_id,
      'center_name', v_teacher.center_name,
      'decision', p_decision,
      'reason', p_reason,
      'new_status', v_new_approval_status
    )
  );

  RETURN jsonb_build_object(
    'teacher_id', p_teacher_id,
    'status', v_new_profile_status,
    'approval_status', v_new_approval_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_teacher_application(
  p_teacher_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RETURN private.admin_review_teacher_application_impl(auth.uid(), p_teacher_id, p_decision, p_reason);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_teacher_application(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_review_teacher_application(UUID, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_review_teacher_application(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION private.admin_manage_teacher_subscription_impl(
  p_actor_id UUID,
  p_teacher_id UUID,
  p_plan_id UUID,
  p_duration_days INTEGER DEFAULT 30,
  p_status TEXT DEFAULT 'active',
  p_max_students INTEGER DEFAULT NULL,
  p_max_groups INTEGER DEFAULT NULL,
  p_max_assistants INTEGER DEFAULT NULL,
  p_max_exams INTEGER DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan RECORD;
  v_sub_id UUID;
  v_days INTEGER := GREATEST(1, COALESCE(p_duration_days, 30));
BEGIN
  IF NOT private.is_super_admin(p_actor_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only super_admin can manage subscriptions or quotas.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected plan not found';
  END IF;

  SELECT id INTO v_sub_id
  FROM public.subscriptions
  WHERE teacher_id = p_teacher_id
  ORDER BY starts_at DESC NULLS LAST
  LIMIT 1;

  IF v_sub_id IS NULL THEN
    INSERT INTO public.subscriptions (
      teacher_id, plan_id, status, starts_at, ends_at,
      max_students, custom_max_students, custom_max_groups, custom_max_assistants, custom_max_exams, updated_at
    )
    VALUES (
      p_teacher_id,
      p_plan_id,
      COALESCE(NULLIF(TRIM(p_status), ''), 'active'),
      now(),
      now() + make_interval(days => v_days),
      COALESCE(p_max_students, v_plan.max_students),
      p_max_students,
      p_max_groups,
      p_max_assistants,
      p_max_exams,
      now()
    )
    RETURNING id INTO v_sub_id;
  ELSE
    UPDATE public.subscriptions
    SET
      plan_id = p_plan_id,
      status = COALESCE(NULLIF(TRIM(p_status), ''), 'active'),
      starts_at = COALESCE(starts_at, now()),
      ends_at = GREATEST(now(), COALESCE(ends_at, now())) + make_interval(days => v_days),
      max_students = COALESCE(p_max_students, v_plan.max_students),
      custom_max_students = COALESCE(p_max_students, custom_max_students),
      custom_max_groups = COALESCE(p_max_groups, custom_max_groups),
      custom_max_assistants = COALESCE(p_max_assistants, custom_max_assistants),
      custom_max_exams = COALESCE(p_max_exams, custom_max_exams),
      updated_at = now()
    WHERE id = v_sub_id;
  END IF;

  UPDATE public.teachers
  SET max_exams_per_month = COALESCE(p_max_exams, max_exams_per_month)
  WHERE id = p_teacher_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity, entity_id, metadata)
  VALUES (
    p_actor_id,
    'super_admin',
    'teacher_subscription_updated',
    'subscriptions',
    v_sub_id,
    jsonb_build_object(
      'teacher_id', p_teacher_id,
      'plan_id', p_plan_id,
      'duration_days', v_days,
      'status', p_status,
      'max_students', p_max_students,
      'max_groups', p_max_groups,
      'max_assistants', p_max_assistants,
      'max_exams_per_month', p_max_exams
    )
  );

  RETURN v_sub_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_manage_teacher_subscription(
  p_teacher_id UUID,
  p_plan_id UUID,
  p_duration_days INTEGER DEFAULT 30,
  p_status TEXT DEFAULT 'active',
  p_max_students INTEGER DEFAULT NULL,
  p_max_groups INTEGER DEFAULT NULL,
  p_max_assistants INTEGER DEFAULT NULL,
  p_max_exams INTEGER DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RETURN private.admin_manage_teacher_subscription_impl(
    auth.uid(),
    p_teacher_id,
    p_plan_id,
    p_duration_days,
    p_status,
    p_max_students,
    p_max_groups,
    p_max_assistants,
    p_max_exams
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_teacher_subscription(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_manage_teacher_subscription(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_teacher_subscription(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION private.admin_list_teachers_overview_impl(p_actor_id UUID)
RETURNS TABLE (
  teacher_id UUID,
  owner_user_id UUID,
  center_name TEXT,
  subject TEXT,
  teacher_phone TEXT,
  display_name TEXT,
  email TEXT,
  status TEXT,
  approval_status TEXT,
  rejection_reason TEXT,
  registered_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ,
  subscription_id UUID,
  plan_id UUID,
  plan_name TEXT,
  subscription_status TEXT,
  subscription_starts_at TIMESTAMPTZ,
  subscription_ends_at TIMESTAMPTZ,
  max_students INTEGER,
  max_groups INTEGER,
  max_assistants INTEGER,
  max_exams_per_month INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_super_admin(p_actor_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only super_admin can view all teacher accounts.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    t.id AS teacher_id,
    t.owner_user_id,
    t.center_name,
    t.subject,
    COALESCE(t.phone, p.phone) AS teacher_phone,
    p.display_name,
    COALESCE(p.email, u.email) AS email,
    COALESCE(t.status, p.status) AS status,
    COALESCE(t.approval_status, p.approval_status, 'pending') AS approval_status,
    COALESCE(t.rejection_reason, p.rejection_reason) AS rejection_reason,
    t.created_at AS registered_at,
    t.approved_at,
    COALESCE(t.last_active_at, p.last_active_at, u.last_sign_in_at) AS last_active_at,
    sub.id AS subscription_id,
    sub.plan_id,
    pl.name AS plan_name,
    sub.status AS subscription_status,
    sub.starts_at AS subscription_starts_at,
    sub.ends_at AS subscription_ends_at,
    COALESCE(sub.custom_max_students, sub.max_students, pl.max_students) AS max_students,
    COALESCE(sub.custom_max_groups, pl.max_groups) AS max_groups,
    COALESCE(sub.custom_max_assistants, pl.max_assistants) AS max_assistants,
    COALESCE(sub.custom_max_exams, t.max_exams_per_month, pl.max_exams_per_month) AS max_exams_per_month
  FROM public.teachers t
  LEFT JOIN public.profiles p ON p.user_id = t.owner_user_id
  LEFT JOIN auth.users u ON u.id = t.owner_user_id
  LEFT JOIN LATERAL (
    SELECT s.*
    FROM public.subscriptions s
    WHERE s.teacher_id = t.id
    ORDER BY s.starts_at DESC NULLS LAST
    LIMIT 1
  ) sub ON TRUE
  LEFT JOIN public.plans pl ON pl.id = sub.plan_id
  ORDER BY
    CASE WHEN COALESCE(t.approval_status, 'pending') = 'pending' THEN 0 ELSE 1 END,
    t.created_at DESC NULLS LAST;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_teachers_overview()
RETURNS TABLE (
  teacher_id UUID,
  owner_user_id UUID,
  center_name TEXT,
  subject TEXT,
  teacher_phone TEXT,
  display_name TEXT,
  email TEXT,
  status TEXT,
  approval_status TEXT,
  rejection_reason TEXT,
  registered_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ,
  subscription_id UUID,
  plan_id UUID,
  plan_name TEXT,
  subscription_status TEXT,
  subscription_starts_at TIMESTAMPTZ,
  subscription_ends_at TIMESTAMPTZ,
  max_students INTEGER,
  max_groups INTEGER,
  max_assistants INTEGER,
  max_exams_per_month INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY SELECT * FROM private.admin_list_teachers_overview_impl(auth.uid());
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_teachers_overview() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_list_teachers_overview() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_teachers_overview() TO authenticated;

-- 7) Enforce approval + monthly exam limits via RESTRICTIVE RLS & Triggers on tenant tables
-- Using RESTRICTIVE policies ensures pending/rejected/suspended teachers cannot bypass approval even if an older permissive policy exists.
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'students',
    'groups',
    'group_sessions',
    'attendance',
    'student_charges',
    'payments',
    'expenses',
    'daily_closures',
    'exams',
    'portal_invites',
    'card_templates',
    'message_templates'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "restrict_approved_teacher_write_%s" ON public.%I;', v_table, v_table);
    EXECUTE format(
      'CREATE POLICY "restrict_approved_teacher_write_%s" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (private.is_super_admin((SELECT auth.uid())) OR private.is_approved_center_actor(teacher_id, (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.user_id = (SELECT auth.uid()) AND pr.role IN (''student'', ''guardian'') AND pr.status = ''active'')) WITH CHECK (private.is_super_admin((SELECT auth.uid())) OR private.is_approved_center_actor(teacher_id, (SELECT auth.uid())));',
      v_table,
      v_table
    );
  END LOOP;
END $$;

-- Monthly exam limit enforcement trigger (counts exams in current calendar month per teacher)
CREATE OR REPLACE FUNCTION private.enforce_monthly_exam_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit INTEGER;
  v_used INTEGER;
BEGIN
  IF NOT private.is_approved_center_actor(NEW.teacher_id, auth.uid()) AND NOT private.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Teacher account is not active or pending owner approval.' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(sub.custom_max_exams, t.max_exams_per_month, pl.max_exams_per_month)
  INTO v_limit
  FROM public.teachers t
  LEFT JOIN LATERAL (
    SELECT s.*
    FROM public.subscriptions s
    WHERE s.teacher_id = t.id AND s.status = 'active'
    ORDER BY s.starts_at DESC NULLS LAST
    LIMIT 1
  ) sub ON TRUE
  LEFT JOIN public.plans pl ON pl.id = sub.plan_id
  WHERE t.id = NEW.teacher_id;

  IF v_limit IS NOT NULL AND v_limit > 0 THEN
    SELECT COUNT(*) INTO v_used
    FROM public.exams e
    WHERE e.teacher_id = NEW.teacher_id
      AND date_trunc('month', COALESCE(e.created_at, now())) = date_trunc('month', now());

    IF v_used >= v_limit THEN
      RAISE EXCEPTION 'LIMIT: Monthly exam quota reached (%)', v_limit;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_monthly_exam_quota ON public.exams;
CREATE TRIGGER trg_enforce_monthly_exam_quota
  BEFORE INSERT ON public.exams
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_monthly_exam_quota();
