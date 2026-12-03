import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const service = readFileSync(join(process.cwd(), 'src/lib/supabaseService.ts'), 'utf8');

test('subscription management is fail-closed when its RPC is unavailable', () => {
  const manageStart = service.indexOf('export async function manageTeacherSubscription');
  const manageEnd = service.indexOf('export async function fetchSuperAdminDashboardData');
  assert.ok(manageStart >= 0 && manageEnd > manageStart);
  const manageSource = service.slice(manageStart, manageEnd);

  assert.ok(manageSource.includes("rpc('admin_manage_teacher_subscription'"));
  assert.ok(manageSource.includes("error.code === 'PGRST202'"));
  assert.equal(manageSource.includes("from('subscriptions').upsert"), false);
});
