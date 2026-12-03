import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const migrationPath = path.resolve(
  process.cwd(),
  'supabase/migrations/010_teacher_approval_and_admin_controls.sql'
);
const sql = fs.readFileSync(migrationPath, 'utf8');
const sqlNoComments = sql.replace(/--.*$/gm, '');

test('Migration 010 Revision 2 never writes pending/rejected/terminated into legacy status columns', () => {
  // Legacy status columns must never receive pending, rejected, or terminated
  assert.equal(/(?<![a-z_])status\s*=\s*'pending'/i.test(sqlNoComments), false);
  assert.equal(/(?<![a-z_])status\s*=\s*'rejected'/i.test(sqlNoComments), false);
  assert.equal(/(?<![a-z_])status\s*=\s*'terminated'/i.test(sqlNoComments), false);
  assert.equal(/v_new_profile_status\s*:=\s*'(pending|rejected|terminated)'/i.test(sqlNoComments), false);

  // Uses dynamic constraint compatibility resolver
  assert.match(sqlNoComments, /CREATE OR REPLACE FUNCTION private\._resolve_compatible_status/);
  assert.match(sqlNoComments, /profiles_approval_status_check/);
  assert.match(sqlNoComments, /teachers_approval_status_check/);
});

test('Migration 010 Revision 2 enforces least-privilege private schema and caller-locked helpers', () => {
  assert.match(sqlNoComments, /REVOKE ALL ON SCHEMA private FROM PUBLIC;/);
  assert.match(sqlNoComments, /REVOKE ALL ON SCHEMA private FROM anon;/);
  assert.match(sqlNoComments, /GRANT USAGE ON SCHEMA private TO authenticated;/);
  assert.match(sqlNoComments, /REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;/);

  // Must NOT pass caller-spoofable p_user_id or p_actor_id into authenticated-callable private helpers
  assert.equal(/GRANT EXECUTE ON FUNCTION private\.[a-z0-9_]+\([^)]*(p_actor_id|p_user_id)/i.test(sqlNoComments), false);

  // Internal UID helpers must remain explicitly revoked from authenticated
  assert.match(sqlNoComments, /REVOKE ALL ON FUNCTION private\._is_super_admin_uid\(UUID\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sqlNoComments, /REVOKE ALL ON FUNCTION private\._is_approved_center_actor_uid\(UUID, UUID\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sqlNoComments, /REVOKE ALL ON FUNCTION private\._is_privileged_trigger_caller\(\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sqlNoComments, /REVOKE ALL ON FUNCTION private\._register_pending_teacher_for_uid\(/);

  // Security Invoker public functions must NOT directly query auth.users
  const publicInvokerSection = sqlNoComments.slice(
    sqlNoComments.indexOf('CREATE OR REPLACE FUNCTION public.submit_teacher_registration('),
    sqlNoComments.indexOf('CREATE OR REPLACE FUNCTION private.admin_review_teacher_application_impl(')
  );
  assert.equal(/FROM\s+auth\.users/i.test(publicInvokerSection), false);
});

test('Migration 010 Revision 2 eliminates current_user inside SECURITY DEFINER triggers', () => {
  // Never rely on `current_user` in actual SQL statements/logic
  assert.equal(/\bcurrent_user\b/i.test(sqlNoComments), false);

  // Verify _is_privileged_trigger_caller checks auth.uid(), JWT role, session_user, and role GUC
  assert.match(sqlNoComments, /private\._is_privileged_trigger_caller\(\)/);
  assert.match(sqlNoComments, /session_user IN \('postgres', 'supabase_admin', 'supabase_auth_admin'\)/);
  assert.match(sqlNoComments, /current_setting\('role', true\)/);

  // Both INSERT and UPDATE must be guarded on profiles and teachers
  assert.match(sqlNoComments, /BEFORE INSERT OR UPDATE ON public\.profiles/);
  assert.match(sqlNoComments, /BEFORE INSERT OR UPDATE ON public\.teachers/);

  // Non-approved teachers are blocked even from editing center metadata on teachers
  assert.match(sqlNoComments, /IF OLD\.approval_status IS DISTINCT FROM 'approved' THEN/);
});

test('Migration 010 Revision 2 restricts unapproved teachers across tenant tables and protects super_admin', () => {
  // Backfill preserves super_admin and guarantees approved state without touching non-null decisions on re-run
  assert.match(sql, /WHERE p\.approval_status IS NULL\s+OR \(p\.role = 'super_admin' AND p\.approval_status <> 'approved'\)/);
  assert.match(sql, /WHERE t\.approval_status IS NULL;/);

  // Admin review RPC protects super_admin accounts from modification and requires reject reason
  assert.match(sql, /Cannot modify super_admin account status via teacher review/);
  assert.match(sql, /Rejection reason is required/);

  // Both RESTRICTIVE RLS policies and BEFORE INSERT/UPDATE/DELETE triggers guard core center tables
  assert.match(sql, /AS RESTRICTIVE FOR ALL TO authenticated/);
  assert.match(sql, /BEFORE INSERT OR UPDATE OR DELETE ON public\.%I FOR EACH ROW EXECUTE FUNCTION private\.guard_approved_center_write\(\)/);

  // Reject any destructive statements (never drop tables or delete existing user/teacher rows)
  assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false);
  assert.equal(/\bTRUNCATE\b/i.test(sql), false);
  assert.equal(/\bDELETE\s+FROM\b/i.test(sql), false);
});

test('Migration 010 Revision 3 is aligned with the live schema', () => {
  // no duplicate quota columns: the live tables already have max_monthly_exams / max_* on subscriptions
  assert.equal(/ADD COLUMN IF NOT EXISTS (custom_max_|max_exams_per_month)/i.test(sqlNoComments), false);
  assert.match(sqlNoComments, /max_monthly_exams = p_max_exams/);
  // subscription statuses must match subscriptions_status_check in the live DB
  assert.match(sqlNoComments, /NOT IN \('active', 'expiring_soon', 'expired', 'suspended'\)/);
  assert.equal(/trialing|past_due/i.test(sqlNoComments), false);
  // teachers.contact_phone is the real phone column
  assert.match(sqlNoComments, /contact_phone/);
  // plans previously had no SELECT policy at all (RLS enabled => unreadable)
  assert.match(sqlNoComments, /CREATE POLICY "plans_select_published"/);
  // a failing registration trigger must never block sign-up
  assert.match(sqlNoComments, /EXCEPTION WHEN OTHERS THEN/);
});
