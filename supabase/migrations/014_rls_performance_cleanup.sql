-- Safe performance-only cleanup: no table rows or business data are changed.
DROP INDEX IF EXISTS public.idx_teachers_owner;

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((user_id = (SELECT auth.uid())) OR (SELECT app.is_super_admin()))
  WITH CHECK (
    (SELECT app.is_super_admin())
    OR (
      (user_id = (SELECT auth.uid()))
      AND (role = (SELECT app.current_profile_role()))
      AND (status = (SELECT app.current_profile_status()))
    )
  );
