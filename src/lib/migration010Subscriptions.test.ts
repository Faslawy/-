import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const migration = readFileSync(
  join(process.cwd(), 'supabase/migrations/010_teacher_approval_and_admin_controls.sql'),
  'utf8'
);
const service = readFileSync(join(process.cwd(), 'src/lib/supabaseService.ts'), 'utf8');

test('teacher subscription RPC is super-admin-only and validates billing inputs', () => {
  const section = migration.slice(
    migration.indexOf('CREATE OR REPLACE FUNCTION private.admin_manage_teacher_subscription_impl('),
    migration.indexOf('CREATE OR REPLACE FUNCTION private.admin_list_teachers_overview_impl()')
  );

  assert.match(section, /Only super_admin can manage subscriptions or quotas/);
  assert.match(section, /v_sub_status NOT IN \('active', 'expiring_soon', 'expired', 'suspended'\)/);
  assert.match(section, /Selected plan not found/);
  assert.match(section, /Teacher not found/);
  assert.match(section, /max_students = p_max_students/);
  assert.match(section, /max_monthly_exams = p_max_exams/);
  assert.match(section, /NULL = inherit the plan's limit/);
});

test('subscription and platform payment writes are restricted to super_admin', () => {
  const section = migration.slice(migration.indexOf("v_tables TEXT[] := ARRAY["), migration.indexOf('END $$;', migration.indexOf("v_tables TEXT[] := ARRAY[")));
  assert.match(section, /'subscriptions'/);
  assert.match(section, /'platform_payments'/);
  assert.match(migration, /Owner-only writes; approved teachers\/assistants may only read own center billing rows/);
  assert.match(migration, /WITH CHECK \(private\.current_is_super_admin\(\)\)/);
});

test('client rejects non-positive student payments before sending them to Supabase', () => {
  const paymentSection = service.slice(
    service.indexOf('export async function recordStudentPayment('),
    service.indexOf('export async function createExpense(', service.indexOf('export async function recordStudentPayment('))
  );
  assert.match(paymentSection, /if \(!\(input\.amountEgp > 0\)\)/);
  assert.match(paymentSection, /allowed = \['cash', 'vodafone_cash', 'instapay', 'bank_transfer', 'other'\]/);
});
