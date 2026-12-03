import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const migration = readFileSync(
  join(process.cwd(), 'supabase/migrations/012_fix_teacher_review_notifications_audit.sql'),
  'utf8'
);

test('Migration 012 appends dynamic SQL fragments safely as array elements', () => {
  assert.equal((migration.match(/array_append\(/g) || []).length >= 20, true);
  assert.equal(migration.includes("v_insert_cols := v_insert_cols || '"), false);
  assert.equal(migration.includes("v_insert_vals := v_insert_vals || '"), false);
});
