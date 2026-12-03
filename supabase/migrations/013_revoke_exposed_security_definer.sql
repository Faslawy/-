-- Stage 5 security hardening: trigger-only SECURITY DEFINER functions.
-- These functions are invoked by PostgreSQL triggers and must not be callable via
-- the PostgREST RPC surface by anon or authenticated users.

CREATE OR REPLACE FUNCTION public.log_profile_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.audit_logs(
      actor_id,
      actor_role,
      action,
      entity,
      entity_id,
      reason,
      metadata
    )
    VALUES (
      auth.uid(),
      CASE
        WHEN auth.uid() IS NULL THEN 'system'
        ELSE (SELECT role FROM public.profiles WHERE user_id = auth.uid())
      END,
      'profile_status_changed',
      'profile',
      NEW.user_id::text,
      NULL,
      jsonb_build_object('old_status', OLD.status, 'new_status', NEW.status)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_new_teacher_pending()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.role = 'teacher_admin' THEN
    NEW.status := 'pending';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_profile_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_new_teacher_pending() FROM PUBLIC, anon, authenticated;
