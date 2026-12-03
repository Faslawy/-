import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const migration = readFileSync(
  join(process.cwd(), 'supabase/migrations/013_revoke_exposed_security_definer.sql'),
  'utf8'
);

test('Migration 013 hardens trigger-only SECURITY DEFINER functions', () => {
  assert.match(migration, /SET search_path = ''/g);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.log_profile_status_change\(\) FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.set_new_teacher_pending\(\) FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /INSERT INTO public\.audit_logs/);
  assert.match(migration, /FROM public\.profiles/);
});
