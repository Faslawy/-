import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const sql = readFileSync(
  join(process.cwd(), 'supabase/migrations/015_consolidate_plans_teachers_rls.sql'),
  'utf8'
).replace(/--.*$/gm, '');

test('Migration 015 consolidates plans and teachers permissive policies', () => {
  assert.match(sql, /DROP POLICY IF EXISTS plans_select_published ON public\.plans/i);
  assert.match(sql, /CREATE POLICY plans_select_published_anon/i);
  assert.match(sql, /CREATE POLICY plans_select_authenticated/i);
  assert.match(sql, /CREATE POLICY teachers_insert_authenticated/i);
  assert.match(sql, /private\.current_is_super_admin\(\)/i);
  assert.match(sql, /approval_status = 'pending'/i);
  assert.match(sql, /status <> 'active'/i);
});
