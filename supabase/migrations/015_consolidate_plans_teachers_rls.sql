-- Stage 6 performance hardening: consolidate duplicate permissive policies.
-- No rows or business data are changed. The effective access rules remain:
--   * anon: published plans only
--   * authenticated: published plans, or all plans for super_admin
--   * teachers INSERT: super_admin, or the current user's own pending non-active teacher

-- plans: remove duplicate legacy and newer policies, then recreate one policy per role/action.
DROP POLICY IF EXISTS faslawy_plans_delete ON public.plans;
DROP POLICY IF EXISTS plans_super_admin_delete ON public.plans;
DROP POLICY IF EXISTS faslawy_plans_insert ON public.plans;
DROP POLICY IF EXISTS plans_super_admin_insert ON public.plans;
DROP POLICY IF EXISTS faslawy_plans_update ON public.plans;
DROP POLICY IF EXISTS plans_super_admin_update ON public.plans;
DROP POLICY IF EXISTS plans_select_published ON public.plans;
DROP POLICY IF EXISTS plans_select_super_admin ON public.plans;

CREATE POLICY plans_select_published_anon
  ON public.plans
  FOR SELECT
  TO anon
  USING (is_active AND is_public);

CREATE POLICY plans_select_authenticated
  ON public.plans
  FOR SELECT
  TO authenticated
  USING ((is_active AND is_public) OR (SELECT private.current_is_super_admin()));

CREATE POLICY plans_super_admin_insert
  ON public.plans
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.current_is_super_admin()));

CREATE POLICY plans_super_admin_update
  ON public.plans
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.current_is_super_admin()))
  WITH CHECK ((SELECT private.current_is_super_admin()));

CREATE POLICY plans_super_admin_delete
  ON public.plans
  FOR DELETE
  TO authenticated
  USING ((SELECT private.current_is_super_admin()));

-- teachers: combine the super_admin and self-registration INSERT policies.
DROP POLICY IF EXISTS faslawy_teachers_insert ON public.teachers;
DROP POLICY IF EXISTS teachers_self_insert_pending ON public.teachers;

CREATE POLICY teachers_insert_authenticated
  ON public.teachers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.current_is_super_admin())
    OR (
      owner_user_id = (SELECT auth.uid())
      AND approval_status = 'pending'
      AND status <> 'active'
    )
  );
