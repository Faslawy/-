-- ============================================================================
-- Migration 010 (Revision 3, aligned with the live schema): Teacher Approval Gate, Super Admin Controls & Security
-- Project: Faslawy 3 (PostgreSQL 17 / Supabase)
--
-- Revision 2 Fixes:
--   1. Status Constraint Safety: Keeps legacy `profiles.status` & `teachers.status`
--      within existing schema CHECK constraints (never writes 'pending',
--      'rejected', or 'terminated' into `status`), while separating owner approval
--      lifecycle into `approval_status` ('pending'|'approved'|'rejected'|'suspended'|'terminated').
--   2. Least-Privilege `private` Schema: Grants USAGE ONLY to `authenticated`
--      (never PUBLIC or anon), revokes ALL default/function/table grants, removes
--      caller-supplied `p_actor_id`/`p_user_id` params from all `authenticated`-callable
--      helpers, moves `auth.users` lookup inside `SECURITY DEFINER`, and keeps
--      internal helpers/triggers strictly revoked from `authenticated`.
--   3. Tamper-Proof Privilege Guards: Completely eliminates `current_user` checks
--      inside `SECURITY DEFINER` triggers; uses verified `auth.uid()`, JWT role,
--      `session_user`, and `current_setting('role', true)` plus BEFORE INSERT &
--      BEFORE UPDATE triggers on `profiles`, `teachers`, and core center tables.
--
-- Safe & Idempotent: Preserves all existing tables, rows, data, and `super_admin`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Schema extensions (nullable first so backfill is strictly one-time & safe)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS approval_status TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

-- NOTE (Revision 3): the live schema already has teachers.contact_phone,
-- plans.max_monthly_exams and subscriptions.max_students/max_groups/max_assistants/max_monthly_exams
-- (the columns the existing trg_enforce_limit_* triggers read), so no duplicate columns are added here.
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS approval_status TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terminated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

-- One-time safe backfill of `approval_status` WITHOUT altering legacy `status` constraints.
UPDATE public.profiles p
SET
  approval_status = CASE
    WHEN p.role = 'super_admin' THEN 'approved'
    WHEN p.status = 'active' THEN 'approved'
    WHEN p.status IN ('suspended', 'inactive') THEN 'suspended'
    ELSE 'pending'
  END,
  email = COALESCE(p.email, u.email),
  approved_at = CASE
    WHEN p.role = 'super_admin' OR p.status = 'active' THEN COALESCE(p.approved_at, p.created_at, now())
    ELSE p.approved_at
  END
FROM auth.users u
WHERE u.id = p.user_id
  AND p.approval_status IS NULL;

-- Backfill any profile rows lacking a matching auth.users row or ensure super_admin is never locked
UPDATE public.profiles p
SET
  approval_status = CASE
    WHEN p.role = 'super_admin' THEN 'approved'
    WHEN p.status = 'active' THEN 'approved'
    WHEN p.status IN ('suspended', 'inactive') THEN 'suspended'
    ELSE 'pending'
  END,
  approved_at = CASE
    WHEN p.role = 'super_admin' OR p.status = 'active' THEN COALESCE(p.approved_at, p.created_at, now())
    ELSE p.approved_at
  END
WHERE p.approval_status IS NULL
   OR (p.role = 'super_admin' AND p.approval_status <> 'approved');

UPDATE public.teachers t
SET
  approval_status = CASE
    WHEN t.status = 'active' THEN 'approved'
    WHEN t.status IN ('suspended', 'inactive') THEN 'suspended'
    ELSE 'pending'
  END,
  approved_at = CASE
    WHEN t.status = 'active' THEN COALESCE(t.approved_at, t.created_at, now())
    ELSE t.approved_at
  END
WHERE t.approval_status IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN approval_status SET DEFAULT 'pending',
  ALTER COLUMN approval_status SET NOT NULL;

ALTER TABLE public.teachers
  ALTER COLUMN approval_status SET DEFAULT 'pending',
  ALTER COLUMN approval_status SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_approval_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected', 'suspended', 'terminated'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'teachers_approval_status_check'
  ) THEN
    ALTER TABLE public.teachers
      ADD CONSTRAINT teachers_approval_status_check
      CHECK (approval_status IN ('pending', 'approved', 'rejected', 'suspended', 'terminated'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_approval_status ON public.profiles(approval_status);
CREATE INDEX IF NOT EXISTS idx_teachers_approval_status ON public.teachers(approval_status);
CREATE INDEX IF NOT EXISTS idx_teachers_owner_user_id ON public.teachers(owner_user_id);

-- ----------------------------------------------------------------------------
-- 2) Private schema with strict least-privilege setup
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon;
REVOKE ALL ON SCHEMA private FROM authenticated;
-- Minimum privilege: ONLY USAGE to authenticated so RLS expressions on public.* tables
-- and SECURITY INVOKER wrappers in public can resolve strictly whitelisted helpers.
GRANT USAGE ON SCHEMA private TO authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;

-- The REVOKE above also strips EXECUTE from the six existing business RPC implementations that the
-- SECURITY INVOKER wrappers in `public` call. Restore exactly those (and nothing else) for `authenticated`.
DO $$
BEGIN
  IF to_regprocedure('private.create_student_with_limit(uuid,text,text,text,text,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION private.create_student_with_limit(uuid,text,text,text,text,text) TO authenticated;
  END IF;
  IF to_regprocedure('private.create_group_with_limit(uuid,text,text,text,integer)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION private.create_group_with_limit(uuid,text,text,text,integer) TO authenticated;
  END IF;
  IF to_regprocedure('private.create_exam_with_limit(uuid,uuid,text,text,date,numeric,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION private.create_exam_with_limit(uuid,uuid,text,text,date,numeric,text) TO authenticated;
  END IF;
  IF to_regprocedure('private.record_attendance_idempotent(uuid,uuid,uuid,text,uuid,timestamptz)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION private.record_attendance_idempotent(uuid,uuid,uuid,text,uuid,timestamptz) TO authenticated;
  END IF;
  IF to_regprocedure('private.redeem_portal_invite_atomic(text,uuid,text,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION private.redeem_portal_invite_atomic(text,uuid,text,text) TO authenticated;
  END IF;
  IF to_regprocedure('private.reverse_payment_atomic(uuid,uuid,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION private.reverse_payment_atomic(uuid,uuid,text) TO authenticated;
  END IF;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3) Internal-only security & compatibility helpers (NOT executable by clients)
-- ----------------------------------------------------------------------------

-- Dynamically picks a legacy `status` value compatible with any existing CHECK constraint on `p_table`.
-- Guarantees non-approved states NEVER receive 'active' unless 'active' is literally the only allowed token.
CREATE OR REPLACE FUNCTION private._resolve_compatible_status(
  p_table REGCLASS,
  p_target_approval_status TEXT,
  p_fallback_current TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_constraint_defs TEXT[];
  v_candidates TEXT[];
  v_candidate TEXT;
  v_def TEXT;
  v_allowed TEXT[];
  v_all_match BOOLEAN;
BEGIN
  IF p_target_approval_status = 'approved' THEN
    v_candidates := ARRAY['active'];
  ELSIF p_target_approval_status = 'suspended' THEN
    v_candidates := ARRAY['suspended', 'inactive', 'disabled', 'paused'];
  ELSE
    -- pending, rejected, terminated -> prefer non-active tokens allowed by legacy CHECK constraints
    v_candidates := ARRAY['inactive', 'suspended', 'disabled', 'pending'];
  END IF;

  IF p_fallback_current IS NOT NULL
     AND p_fallback_current <> 'active'
     AND p_target_approval_status <> 'approved' THEN
    v_candidates := v_candidates || ARRAY[p_fallback_current];
  END IF;

  SELECT ARRAY_AGG(pg_get_constraintdef(c.oid))
  INTO v_constraint_defs
  FROM pg_constraint c
  WHERE c.conrelid = p_table
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ~* '\mstatus\M'
    AND pg_get_constraintdef(c.oid) !~* 'approval_status';

  IF v_constraint_defs IS NULL OR array_length(v_constraint_defs, 1) IS NULL THEN
    IF p_target_approval_status = 'approved' THEN
      RETURN 'active';
    ELSIF p_target_approval_status = 'suspended' THEN
      RETURN 'suspended';
    ELSE
      RETURN 'inactive';
    END IF;
  END IF;

  FOREACH v_candidate IN ARRAY v_candidates LOOP
    v_all_match := TRUE;
    FOREACH v_def IN ARRAY v_constraint_defs LOOP
      SELECT ARRAY_AGG(m[1])
      INTO v_allowed
      FROM regexp_matches(v_def, '''([^'']+)''', 'g') AS m;

      IF v_allowed IS NOT NULL AND NOT (v_candidate = ANY(v_allowed)) THEN
        v_all_match := FALSE;
        EXIT;
      END IF;
    END LOOP;

    IF v_all_match THEN
      RETURN v_candidate;
    END IF;
  END LOOP;

  -- Absolute last resort if an existing table constraint permits only e.g. 'active'
  IF p_fallback_current IS NOT NULL THEN
    RETURN p_fallback_current;
  END IF;

  RETURN 'active';
END;
$$;

-- Safe logger into audit_logs regardless of column variant (entity/metadata vs entity_type/details)
CREATE OR REPLACE FUNCTION private._safe_insert_audit_log(
  p_actor_id UUID,
  p_actor_role TEXT,
  p_action TEXT,
  p_entity TEXT,
  p_entity_id UUID,
  p_metadata JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cols TEXT[];
  v_insert_cols TEXT[] := ARRAY[]::TEXT[];
  v_insert_vals TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT ARRAY_AGG(column_name::TEXT)
  INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'audit_logs';

  IF v_cols IS NULL THEN
    RETURN;
  END IF;

  IF 'actor_id' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'actor_id';
    v_insert_vals := v_insert_vals || '$1';
  ELSIF 'actor_user_id' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'actor_user_id';
    v_insert_vals := v_insert_vals || '$1';
  END IF;

  IF 'actor_role' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'actor_role';
    v_insert_vals := v_insert_vals || '$2';
  END IF;

  IF 'action' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'action';
    v_insert_vals := v_insert_vals || '$3';
  END IF;

  IF 'entity' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'entity';
    v_insert_vals := v_insert_vals || '$4';
  ELSIF 'entity_type' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'entity_type';
    v_insert_vals := v_insert_vals || '$4';
  END IF;

  IF 'entity_id' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'entity_id';
    v_insert_vals := v_insert_vals || '$5';
  END IF;

  IF 'metadata' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'metadata';
    v_insert_vals := v_insert_vals || '$6';
  ELSIF 'details' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'details';
    v_insert_vals := v_insert_vals || '$6';
  END IF;

  IF array_length(v_insert_cols, 1) IS NULL OR array_length(v_insert_cols, 1) = 0 THEN
    RETURN;
  END IF;

  EXECUTE format(
    'INSERT INTO public.audit_logs (%s) VALUES (%s)',
    array_to_string(v_insert_cols, ', '),
    array_to_string(v_insert_vals, ', ')
  )
  USING p_actor_id, p_actor_role, p_action, p_entity, p_entity_id, p_metadata;
EXCEPTION
  WHEN OTHERS THEN
    -- Audit insertion must never break core transactional registration/approval if optional NOT NULL column differs
    NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private._safe_insert_notification(
  p_user_id UUID,
  p_title TEXT,
  p_body TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cols TEXT[];
  v_insert_cols TEXT[] := ARRAY[]::TEXT[];
  v_insert_vals TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT ARRAY_AGG(column_name::TEXT)
  INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'notifications';

  IF v_cols IS NULL THEN
    RETURN;
  END IF;

  IF 'user_id' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'user_id';
    v_insert_vals := v_insert_vals || '$1';
  ELSIF 'recipient_user_id' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'recipient_user_id';
    v_insert_vals := v_insert_vals || '$1';
  END IF;

  IF 'title' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'title';
    v_insert_vals := v_insert_vals || '$2';
  END IF;

  IF 'body' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'body';
    v_insert_vals := v_insert_vals || '$3';
  ELSIF 'message' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'message';
    v_insert_vals := v_insert_vals || '$3';
  END IF;

  IF 'is_read' = ANY(v_cols) THEN
    v_insert_cols := v_insert_cols || 'is_read';
    v_insert_vals := v_insert_vals || 'FALSE';
  END IF;

  IF array_length(v_insert_cols, 1) IS NULL OR array_length(v_insert_cols, 1) = 0 THEN
    RETURN;
  END IF;

  EXECUTE format(
    'INSERT INTO public.notifications (%s) VALUES (%s)',
    array_to_string(v_insert_cols, ', '),
    array_to_string(v_insert_vals, ', ')
  )
  USING p_user_id, p_title, p_body;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END;
$$;

-- Internal UID checks (NEVER granted to authenticated/anon/PUBLIC)
CREATE OR REPLACE FUNCTION private._is_super_admin_uid(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles pr
    WHERE pr.user_id = p_user_id
      AND pr.role = 'super_admin'
      AND pr.status = 'active'
      AND pr.approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION private._is_teacher_approved_by_id(p_teacher_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_teacher_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.teachers t
    JOIN public.profiles p_owner ON p_owner.user_id = t.owner_user_id
    WHERE t.id = p_teacher_id
      AND t.status = 'active'
      AND t.approval_status = 'approved'
      AND p_owner.status = 'active'
      AND p_owner.approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION private._is_approved_center_actor_uid(p_teacher_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_teacher_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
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

-- Helper that evaluates if the current DB/API execution context is a trusted DB migration/admin/service_role session.
-- NEVER inspects `current_user` (which changes to owner inside SECURITY DEFINER!).
CREATE OR REPLACE FUNCTION private._is_privileged_trigger_caller()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_jwt_role TEXT := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), ''),
    ''
  );
  v_set_role TEXT := COALESCE(NULLIF(current_setting('role', true), ''), 'none');
BEGIN
  -- 1) Server-side service_role JWT
  IF v_jwt_role = 'service_role' THEN
    RETURN TRUE;
  END IF;

  -- 2) Direct Postgres / Supabase SQL Editor / Supabase Auth Admin trigger WITHOUT any API role/JWT
  IF session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
     AND v_uid IS NULL
     AND v_jwt_role = ''
     AND v_set_role IN ('none', 'postgres', 'supabase_admin', 'supabase_auth_admin') THEN
    RETURN TRUE;
  END IF;

  -- 3) Authenticated super_admin verified via JWT `auth.uid()`
  IF v_uid IS NOT NULL AND private._is_super_admin_uid(v_uid) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION private._resolve_compatible_status(REGCLASS, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private._safe_insert_audit_log(UUID, TEXT, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private._safe_insert_notification(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private._is_super_admin_uid(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private._is_teacher_approved_by_id(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private._is_approved_center_actor_uid(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private._is_privileged_trigger_caller() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4) Caller-locked RLS helpers (zero user-id parameters -> bind strictly to auth.uid())
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.current_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private._is_super_admin_uid(auth.uid());
$$;

CREATE OR REPLACE FUNCTION private.current_is_approved_teacher()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles pr
    JOIN public.teachers t ON t.owner_user_id = pr.user_id
    WHERE pr.user_id = auth.uid()
      AND pr.role = 'teacher_admin'
      AND pr.status = 'active'
      AND pr.approval_status = 'approved'
      AND t.status = 'active'
      AND t.approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION private.current_is_approved_center_actor(p_teacher_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private._is_approved_center_actor_uid(p_teacher_id, auth.uid());
$$;

REVOKE ALL ON FUNCTION private.current_is_super_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.current_is_approved_teacher() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.current_is_approved_center_actor(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.current_is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_is_approved_teacher() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_is_approved_center_actor(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5) Fix `plans` table privileges & strict `super_admin` write policies
-- ----------------------------------------------------------------------------
GRANT SELECT ON public.plans TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.plans TO authenticated;

DROP POLICY IF EXISTS "plans_super_admin_write" ON public.plans;
DROP POLICY IF EXISTS "plans_super_admin_insert" ON public.plans;
DROP POLICY IF EXISTS "plans_super_admin_update" ON public.plans;
DROP POLICY IF EXISTS "plans_super_admin_delete" ON public.plans;

DROP POLICY IF EXISTS "plans_select_published" ON public.plans;
CREATE POLICY "plans_select_published"
  ON public.plans FOR SELECT TO anon, authenticated
  USING ((is_active AND is_public) OR private.current_is_super_admin());

CREATE POLICY "plans_super_admin_insert"
  ON public.plans FOR INSERT TO authenticated
  WITH CHECK (private.current_is_super_admin());

CREATE POLICY "plans_super_admin_update"
  ON public.plans FOR UPDATE TO authenticated
  USING (private.current_is_super_admin())
  WITH CHECK (private.current_is_super_admin());

CREATE POLICY "plans_super_admin_delete"
  ON public.plans FOR DELETE TO authenticated
  USING (private.current_is_super_admin());

-- ----------------------------------------------------------------------------
-- 6) Tamper-proof INSERT & UPDATE guard triggers on `profiles` and `teachers`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.guard_profile_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF private._is_privileged_trigger_caller() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'super_admin' THEN
      RAISE EXCEPTION 'FORBIDDEN: Only platform owner can assign super_admin role.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.role IN ('assistant', 'student', 'guardian') THEN
      -- Invited portal accounts can only be created when a valid invite exists for this flow
      IF NEW.user_id IS DISTINCT FROM v_uid
         OR NEW.approved_by IS NOT NULL
         OR NEW.rejection_reason IS NOT NULL
         OR NOT EXISTS (
           SELECT 1
           FROM public.portal_invites pi
           WHERE pi.revoked_at IS NULL
             AND (pi.redeemed_by = v_uid OR pi.redeemed_at IS NULL)
         ) THEN
        RAISE EXCEPTION 'FORBIDDEN: Portal role requires a valid non-revoked invitation.'
          USING ERRCODE = '42501';
      END IF;

      -- Keep invited non-teacher accounts compatible even when legacy invite RPC omits approval_status
      IF NEW.status = 'active' AND COALESCE(NEW.approval_status, 'pending') = 'pending' THEN
        NEW.approval_status := 'approved';
        NEW.approved_at := COALESCE(NEW.approved_at, now());
      END IF;
      RETURN NEW;
    END IF;

    IF NEW.user_id IS DISTINCT FROM v_uid
       OR NEW.role IS DISTINCT FROM 'teacher_admin'
       OR NEW.approval_status IS DISTINCT FROM 'pending'
       OR NEW.status = 'active'
       OR NEW.approved_at IS NOT NULL
       OR NEW.approved_by IS NOT NULL
       OR NEW.rejection_reason IS NOT NULL THEN
      RAISE EXCEPTION 'FORBIDDEN: Only platform owner can assign elevated roles or pre-approved accounts.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: non-owners may NEVER modify identity, role, status, approval_status, or audit metadata
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.role IS DISTINCT FROM OLD.role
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
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_profile_privilege_columns();

CREATE OR REPLACE FUNCTION private.guard_teacher_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF private._is_privileged_trigger_caller() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_user_id IS DISTINCT FROM v_uid
       OR NEW.approval_status IS DISTINCT FROM 'pending'
       OR NEW.status = 'active'
       OR NEW.approved_at IS NOT NULL
       OR NEW.approved_by IS NOT NULL
       OR NEW.suspended_at IS NOT NULL
       OR NEW.terminated_at IS NOT NULL
       OR NEW.rejection_reason IS NOT NULL THEN
      RAISE EXCEPTION 'FORBIDDEN: New teacher accounts must start pending owner approval without elevated quotas.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Block non-approved teachers from mutating any business fields
  IF OLD.approval_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'FORBIDDEN: Pending, rejected, suspended, or terminated teacher records cannot be edited.'
      USING ERRCODE = '42501';
  END IF;

  -- UPDATE: non-owners may NEVER modify ownership, status, approval_status, timestamps, or quotas
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
     OR NEW.terminated_at IS DISTINCT FROM OLD.terminated_at
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
    RAISE EXCEPTION 'FORBIDDEN: Only platform owner can approve, suspend, terminate, or change teacher limits.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_teacher_privilege_columns ON public.teachers;
CREATE TRIGGER trg_guard_teacher_privilege_columns
  BEFORE INSERT OR UPDATE ON public.teachers
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_teacher_privilege_columns();

REVOKE ALL ON FUNCTION private.guard_profile_privilege_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_teacher_privilege_columns() FROM PUBLIC, anon, authenticated;

-- Self-insert RLS policies aligned with existing legacy status constraints (non-active) + pending approval_status
DROP POLICY IF EXISTS "profiles_self_insert_pending" ON public.profiles;
CREATE POLICY "profiles_self_insert_pending"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND role = 'teacher_admin'
    AND approval_status = 'pending'
    AND status <> 'active'
  );

DROP POLICY IF EXISTS "teachers_self_insert_pending" ON public.teachers;
CREATE POLICY "teachers_self_insert_pending"
  ON public.teachers FOR INSERT TO authenticated
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND approval_status = 'pending'
    AND status <> 'active'
  );

-- ----------------------------------------------------------------------------
-- 7) Teacher registration on Auth user creation + safe RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private._register_pending_teacher_for_uid(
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
  v_profile_status TEXT;
  v_teacher_status TEXT;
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

  v_profile_status := private._resolve_compatible_status('public.profiles'::regclass, 'pending', NULL);
  v_teacher_status := private._resolve_compatible_status('public.teachers'::regclass, 'pending', NULL);

  IF v_existing_role IS NULL THEN
    INSERT INTO public.profiles (
      user_id, email, role, display_name, phone, status, approval_status, last_active_at
    )
    VALUES (
      p_user_id,
      NULLIF(TRIM(p_email), ''),
      'teacher_admin',
      COALESCE(NULLIF(TRIM(p_display_name), ''), 'مدرس جديد'),
      NULLIF(TRIM(p_phone), ''),
      v_profile_status,
      'pending',
      now()
    );
  ELSE
    -- Existing non-admin profile: update only non-privileged metadata (never changes status or approval_status)
    UPDATE public.profiles
    SET
      email = COALESCE(NULLIF(TRIM(p_email), ''), public.profiles.email),
      display_name = COALESCE(NULLIF(TRIM(p_display_name), ''), public.profiles.display_name),
      phone = COALESCE(NULLIF(TRIM(p_phone), ''), public.profiles.phone),
      last_active_at = now()
    WHERE user_id = p_user_id;
  END IF;

  SELECT id INTO v_teacher_id
  FROM public.teachers
  WHERE owner_user_id = p_user_id
  LIMIT 1;

  IF v_teacher_id IS NULL THEN
    INSERT INTO public.teachers (
      owner_user_id, center_name, subject, contact_phone, status, approval_status, last_active_at
    )
    VALUES (
      p_user_id,
      COALESCE(NULLIF(TRIM(p_center_name), ''), NULLIF(TRIM(p_display_name), ''), 'مركز تعليمي جديد'),
      NULLIF(TRIM(p_subject), ''),
      NULLIF(TRIM(p_phone), ''),
      v_teacher_status,
      'pending',
      now()
    )
    RETURNING id INTO v_teacher_id;

    PERFORM private._safe_insert_audit_log(
      p_user_id,
      'teacher_admin',
      'teacher_registration_submitted',
      'teachers',
      v_teacher_id,
      jsonb_build_object(
        'center_name', COALESCE(NULLIF(TRIM(p_center_name), ''), p_display_name),
        'email', p_email,
        'approval_status', 'pending'
      )
    );
  END IF;

  RETURN v_teacher_id;
END;
$$;

REVOKE ALL ON FUNCTION private._register_pending_teacher_for_uid(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.on_auth_user_created_teacher()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(NEW.raw_user_meta_data->>'registration_type', '') = 'teacher' THEN
    BEGIN
      PERFORM private._register_pending_teacher_for_uid(
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.email),
        COALESCE(NEW.raw_user_meta_data->>'center_name', NEW.raw_user_meta_data->>'display_name'),
        NEW.raw_user_meta_data->>'subject',
        NEW.raw_user_meta_data->>'phone'
      );
    EXCEPTION WHEN OTHERS THEN
      -- Never block sign-up; the app retries via public.submit_teacher_registration() on first login.
      RAISE WARNING 'on_auth_user_created_teacher failed for %: %', NEW.id, SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.on_auth_user_created_teacher() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_faslawy_teacher ON auth.users;
CREATE TRIGGER on_auth_user_created_faslawy_teacher
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.on_auth_user_created_teacher();

-- Reads `auth.uid()` and `auth.users.email` strictly inside SECURITY DEFINER (never in SECURITY INVOKER!)
CREATE OR REPLACE FUNCTION private.submit_teacher_registration_for_current_user(
  p_center_name TEXT,
  p_subject TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_display_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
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

  RETURN private._register_pending_teacher_for_uid(
    v_uid,
    v_email,
    p_display_name,
    p_center_name,
    p_subject,
    p_phone
  );
END;
$$;

REVOKE ALL ON FUNCTION private.submit_teacher_registration_for_current_user(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.submit_teacher_registration_for_current_user(TEXT, TEXT, TEXT, TEXT) TO authenticated;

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
BEGIN
  RETURN private.submit_teacher_registration_for_current_user(
    p_center_name,
    p_subject,
    p_phone,
    p_display_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_teacher_registration(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_teacher_registration(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8) Super Admin Teacher Review, Subscription & Overview RPCs (caller bound to auth.uid())
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.admin_review_teacher_application_impl(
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
  v_actor_id UUID := auth.uid();
  v_teacher RECORD;
  v_owner_role TEXT;
  v_new_approval_status TEXT;
  v_new_teacher_status TEXT;
  v_new_profile_status TEXT;
  v_clean_reason TEXT := NULLIF(TRIM(p_reason), '');
  v_notif_title TEXT;
  v_notif_body TEXT;
BEGIN
  IF NOT private._is_super_admin_uid(v_actor_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only super_admin can review teacher accounts.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_teacher FROM public.teachers WHERE id = p_teacher_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher record not found';
  END IF;

  SELECT role INTO v_owner_role FROM public.profiles WHERE user_id = v_teacher.owner_user_id;
  IF v_owner_role = 'super_admin' THEN
    RAISE EXCEPTION 'FORBIDDEN: Cannot modify super_admin account status via teacher review.' USING ERRCODE = '42501';
  END IF;

  IF p_decision IN ('approve', 'reactivate') THEN
    v_new_approval_status := 'approved';
    v_clean_reason := NULL;
    v_notif_title := 'تم تفعيل حسابك في فصلاوي';
    v_notif_body := 'وافق مالك المنصة على تفعيل حسابك كمدرس. يمكنك الآن دخول لوحة إدارة مركزك.';
  ELSIF p_decision = 'reject' THEN
    IF v_clean_reason IS NULL THEN
      RAISE EXCEPTION 'Rejection reason is required';
    END IF;
    v_new_approval_status := 'rejected';
    v_notif_title := 'تم رفض طلب الانضمام';
    v_notif_body := v_clean_reason;
  ELSIF p_decision = 'suspend' THEN
    v_new_approval_status := 'suspended';
    v_notif_title := 'تم إيقاف الحساب مؤقتاً';
    v_notif_body := COALESCE(v_clean_reason, 'تم إيقاف حساب المدرس مؤقتاً من قبل مالك المنصة.');
  ELSIF p_decision = 'terminate' THEN
    v_new_approval_status := 'terminated';
    v_notif_title := 'تم إنهاء وصول الحساب';
    v_notif_body := COALESCE(v_clean_reason, 'تم إنهاء صلاحية الوصول لهذا الحساب من قبل مالك المنصة.');
  ELSE
    RAISE EXCEPTION 'Unsupported decision: %', p_decision;
  END IF;

  v_new_teacher_status := private._resolve_compatible_status('public.teachers'::regclass, v_new_approval_status, v_teacher.status);
  v_new_profile_status := private._resolve_compatible_status('public.profiles'::regclass, v_new_approval_status, NULL);

  UPDATE public.teachers
  SET
    status = v_new_teacher_status,
    approval_status = v_new_approval_status,
    rejection_reason = CASE WHEN p_decision IN ('approve', 'reactivate') THEN NULL ELSE v_clean_reason END,
    approved_at = CASE WHEN p_decision IN ('approve', 'reactivate') THEN now() ELSE approved_at END,
    approved_by = CASE WHEN p_decision IN ('approve', 'reactivate') THEN v_actor_id ELSE approved_by END,
    suspended_at = CASE WHEN p_decision = 'suspend' THEN now() ELSE suspended_at END,
    terminated_at = CASE WHEN p_decision = 'terminate' THEN now() ELSE terminated_at END
  WHERE id = p_teacher_id;

  UPDATE public.profiles
  SET
    status = v_new_profile_status,
    approval_status = v_new_approval_status,
    rejection_reason = CASE WHEN p_decision IN ('approve', 'reactivate') THEN NULL ELSE v_clean_reason END,
    approved_at = CASE WHEN p_decision IN ('approve', 'reactivate') THEN now() ELSE approved_at END,
    approved_by = CASE WHEN p_decision IN ('approve', 'reactivate') THEN v_actor_id ELSE approved_by END,
    updated_at = now()
  WHERE user_id = v_teacher.owner_user_id
    AND role <> 'super_admin';

  PERFORM private._safe_insert_notification(v_teacher.owner_user_id, v_notif_title, v_notif_body);

  PERFORM private._safe_insert_audit_log(
    v_actor_id,
    'super_admin',
    'teacher_' || p_decision,
    'teachers',
    p_teacher_id,
    jsonb_build_object(
      'owner_user_id', v_teacher.owner_user_id,
      'center_name', v_teacher.center_name,
      'decision', p_decision,
      'reason', v_clean_reason,
      'approval_status', v_new_approval_status,
      'legacy_status', v_new_teacher_status
    )
  );

  RETURN jsonb_build_object(
    'teacher_id', p_teacher_id,
    'status', v_new_teacher_status,
    'approval_status', v_new_approval_status
  );
END;
$$;

REVOKE ALL ON FUNCTION private.admin_review_teacher_application_impl(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_review_teacher_application_impl(UUID, TEXT, TEXT) TO authenticated;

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
  RETURN private.admin_review_teacher_application_impl(p_teacher_id, p_decision, p_reason);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_teacher_application(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_teacher_application(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION private.admin_manage_teacher_subscription_impl(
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
  v_actor_id UUID := auth.uid();
  v_plan RECORD;
  v_sub_id UUID;
  v_days INTEGER := GREATEST(1, COALESCE(p_duration_days, 30));
  v_sub_status TEXT := COALESCE(NULLIF(TRIM(p_status), ''), 'active');
BEGIN
  IF NOT private._is_super_admin_uid(v_actor_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only super_admin can manage subscriptions or quotas.' USING ERRCODE = '42501';
  END IF;

  IF v_sub_status NOT IN ('active', 'expiring_soon', 'expired', 'suspended') THEN
    RAISE EXCEPTION 'Invalid subscription status: %', v_sub_status;
  END IF;

  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected plan not found';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.teachers WHERE id = p_teacher_id) THEN
    RAISE EXCEPTION 'Teacher not found';
  END IF;

  SELECT id INTO v_sub_id
  FROM public.subscriptions
  WHERE teacher_id = p_teacher_id
  ORDER BY starts_at DESC NULLS LAST
  LIMIT 1;

  IF v_sub_id IS NULL THEN
    INSERT INTO public.subscriptions (
      teacher_id, plan_id, status, starts_at, ends_at,
      max_students, max_groups, max_assistants, max_monthly_exams, updated_by, updated_at
    )
    VALUES (
      p_teacher_id,
      p_plan_id,
      v_sub_status,
      now(),
      now() + make_interval(days => v_days),
      p_max_students,
      p_max_groups,
      p_max_assistants,
      p_max_exams,
      v_actor_id,
      now()
    )
    RETURNING id INTO v_sub_id;
  ELSE
    UPDATE public.subscriptions
    SET
      plan_id = p_plan_id,
      status = v_sub_status,
      starts_at = COALESCE(starts_at, now()),
      ends_at = GREATEST(now(), COALESCE(ends_at, now())) + make_interval(days => v_days),
      -- NULL = inherit the plan's limit
      max_students = p_max_students,
      max_groups = p_max_groups,
      max_assistants = p_max_assistants,
      max_monthly_exams = p_max_exams,
      updated_by = v_actor_id,
      updated_at = now()
    WHERE id = v_sub_id;
  END IF;

  PERFORM private._safe_insert_audit_log(
    v_actor_id,
    'super_admin',
    'teacher_subscription_updated',
    'subscriptions',
    v_sub_id,
    jsonb_build_object(
      'teacher_id', p_teacher_id,
      'plan_id', p_plan_id,
      'duration_days', v_days,
      'status', v_sub_status,
      'max_students', p_max_students,
      'max_groups', p_max_groups,
      'max_assistants', p_max_assistants,
      'max_exams_per_month', p_max_exams
    )
  );

  RETURN v_sub_id;
END;
$$;

REVOKE ALL ON FUNCTION private.admin_manage_teacher_subscription_impl(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_manage_teacher_subscription_impl(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;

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

REVOKE ALL ON FUNCTION public.admin_manage_teacher_subscription(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_teacher_subscription(UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION private.admin_list_teachers_overview_impl()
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
  IF NOT private._is_super_admin_uid(auth.uid()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only super_admin can view all teacher accounts.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    t.id AS teacher_id,
    t.owner_user_id,
    t.center_name,
    t.subject,
    COALESCE(t.contact_phone, p.phone) AS teacher_phone,
    p.display_name,
    COALESCE(p.email, u.email::text) AS email,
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
    COALESCE(sub.max_students, pl.max_students) AS max_students,
    COALESCE(sub.max_groups, pl.max_groups) AS max_groups,
    COALESCE(sub.max_assistants, pl.max_assistants) AS max_assistants,
    COALESCE(sub.max_monthly_exams, pl.max_monthly_exams) AS max_exams_per_month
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

REVOKE ALL ON FUNCTION private.admin_list_teachers_overview_impl() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_list_teachers_overview_impl() TO authenticated;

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
  RETURN QUERY SELECT * FROM private.admin_list_teachers_overview_impl();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_teachers_overview() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_teachers_overview() TO authenticated;

-- ----------------------------------------------------------------------------
-- 9) RESTRICTIVE RLS policies across ALL tenant tables (column-aware, zero 42703 risk)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_table TEXT;
  v_has_teacher_id BOOLEAN;
  v_has_group_id BOOLEAN;
  v_has_exam_id BOOLEAN;
  v_has_payment_id BOOLEAN;
  v_has_student_id BOOLEAN;
  v_has_member_id BOOLEAN;
  v_tables TEXT[] := ARRAY[
    'students',
    'groups',
    'group_students',
    'group_schedules',
    'group_sessions',
    'attendance',
    'student_qr_tokens',
    'student_charges',
    'payments',
    'payment_allocations',
    'expenses',
    'daily_closures',
    'exams',
    'exam_scores',
    'portal_invites',
    'guardian_links',
    'card_templates',
    'message_templates',
    'message_consents',
    'tenant_members',
    'assistant_permissions',
    'sync_actions',
    'subscriptions',
    'platform_payments'
  ];
  v_actor_expr TEXT;
  v_student_guardian_ok TEXT :=
    'EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.user_id = (SELECT auth.uid()) AND pr.role IN (''student'', ''guardian'') AND pr.status = ''active'' AND pr.approval_status = ''approved'')';
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    CONTINUE WHEN to_regclass(format('public.%I', v_table)) IS NULL;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'teacher_id'
    ) INTO v_has_teacher_id;

    v_actor_expr := NULL;

    IF v_has_teacher_id THEN
      v_actor_expr := 'private.current_is_approved_center_actor(teacher_id)';
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'group_id'
      ) INTO v_has_group_id;

      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'exam_id'
      ) INTO v_has_exam_id;

      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'payment_id'
      ) INTO v_has_payment_id;

      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'student_id'
      ) INTO v_has_student_id;

      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'member_id'
      ) INTO v_has_member_id;

      IF v_has_group_id THEN
        v_actor_expr := 'EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND private.current_is_approved_center_actor(g.teacher_id))';
      ELSIF v_has_exam_id THEN
        v_actor_expr := 'EXISTS (SELECT 1 FROM public.exams e WHERE e.id = exam_id AND private.current_is_approved_center_actor(e.teacher_id))';
      ELSIF v_has_payment_id THEN
        v_actor_expr := 'EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_id AND private.current_is_approved_center_actor(p.teacher_id))';
      ELSIF v_has_student_id THEN
        v_actor_expr := 'EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND private.current_is_approved_center_actor(s.teacher_id))';
      ELSIF v_has_member_id THEN
        v_actor_expr := 'EXISTS (SELECT 1 FROM public.tenant_members tm WHERE tm.id = member_id AND private.current_is_approved_center_actor(tm.teacher_id))';
      END IF;
    END IF;

    IF v_actor_expr IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS "restrict_approved_teacher_write_%s" ON public.%I;', v_table, v_table);

    IF v_table IN ('subscriptions', 'platform_payments') THEN
      -- Owner-only writes; approved teachers/assistants may only read own center billing rows
      EXECUTE format(
        'CREATE POLICY "restrict_approved_teacher_write_%s" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (private.current_is_super_admin() OR %s) WITH CHECK (private.current_is_super_admin());',
        v_table,
        v_table,
        v_actor_expr
      );
    ELSE
      EXECUTE format(
        'CREATE POLICY "restrict_approved_teacher_write_%s" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (private.current_is_super_admin() OR %s OR %s) WITH CHECK (private.current_is_super_admin() OR %s);',
        v_table,
        v_table,
        v_actor_expr,
        v_student_guardian_ok,
        v_actor_expr
      );
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 10) Defense-in-depth write triggers (block unapproved teachers even via legacy RPCs)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.guard_approved_center_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row JSONB;
  v_teacher_id UUID;
  v_student_id UUID;
BEGIN
  IF private._is_privileged_trigger_caller() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_row := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;

  IF v_row ? 'teacher_id' AND NULLIF(v_row->>'teacher_id', '') IS NOT NULL THEN
    v_teacher_id := (v_row->>'teacher_id')::UUID;
  ELSIF v_row ? 'student_id' AND NULLIF(v_row->>'student_id', '') IS NOT NULL THEN
    v_student_id := (v_row->>'student_id')::UUID;
    SELECT s.teacher_id INTO v_teacher_id FROM public.students s WHERE s.id = v_student_id;
  ELSIF TG_TABLE_NAME = 'group_sessions' AND v_row ? 'group_id' THEN
    SELECT g.teacher_id INTO v_teacher_id FROM public.groups g WHERE g.id = (v_row->>'group_id')::UUID;
  ELSIF TG_TABLE_NAME = 'exam_scores' AND v_row ? 'exam_id' THEN
    SELECT e.teacher_id INTO v_teacher_id FROM public.exams e WHERE e.id = (v_row->>'exam_id')::UUID;
  END IF;

  -- Allow student invite redemption on `students` ONLY if linking user_id to an approved center without altering other columns
  IF TG_TABLE_NAME = 'students'
     AND TG_OP = 'UPDATE'
     AND OLD.user_id IS NULL
     AND NEW.user_id = v_uid
     AND (to_jsonb(NEW) - 'user_id' - 'updated_at') = (to_jsonb(OLD) - 'user_id' - 'updated_at') THEN
    IF private._is_teacher_approved_by_id(v_teacher_id) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'FORBIDDEN: Center account is not approved by platform owner.' USING ERRCODE = '42501';
  END IF;

  -- Allow a guardian to redeem an invite: only redeemed_at/redeemed_by may change, and only for an approved center
  IF TG_TABLE_NAME = 'portal_invites'
     AND TG_OP = 'UPDATE'
     AND OLD.redeemed_at IS NULL
     AND OLD.revoked_at IS NULL
     AND NEW.redeemed_by = v_uid
     AND (to_jsonb(NEW) - 'redeemed_at' - 'redeemed_by') = (to_jsonb(OLD) - 'redeemed_at' - 'redeemed_by') THEN
    IF private._is_teacher_approved_by_id(v_teacher_id) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'FORBIDDEN: Center account is not approved by platform owner.' USING ERRCODE = '42501';
  END IF;

  IF NOT private._is_approved_center_actor_uid(v_teacher_id, v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: Teacher account is pending owner approval or inactive.' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION private.guard_approved_center_write() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_table TEXT;
  v_core_tables TEXT[] := ARRAY[
    'students',
    'groups',
    'group_sessions',
    'attendance',
    'student_charges',
    'payments',
    'expenses',
    'daily_closures',
    'exams',
    'exam_scores',
    'portal_invites'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_core_tables LOOP
    CONTINUE WHEN to_regclass(format('public.%I', v_table)) IS NULL;
    EXECUTE format('DROP TRIGGER IF EXISTS trg_guard_approved_center_write ON public.%I;', v_table);
    EXECUTE format(
      'CREATE TRIGGER trg_guard_approved_center_write BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.guard_approved_center_write();',
      v_table
    );
  END LOOP;
END $$;

-- Monthly exam quota: enforced by the existing trg_enforce_limit_exams trigger
-- (reads subscriptions.max_monthly_exams / plans.max_monthly_exams). Revision 3 removes the
-- duplicate trigger that read a second, never-populated column.
DROP TRIGGER IF EXISTS trg_enforce_monthly_exam_quota ON public.exams;
DROP FUNCTION IF EXISTS private.enforce_monthly_exam_quota();
