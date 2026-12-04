import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const service = readFileSync(join(process.cwd(), 'src/lib/supabaseService.ts'), 'utf8');

test('teacher registration does not hide RPC failures after signup', () => {
  const signupBlock = service.slice(
    service.indexOf('export async function signUpWithEmail'),
    service.indexOf('export async function resendSignupConfirmation')
  );
  assert.doesNotMatch(signupBlock, /submitTeacherRegistration[\s\S]*?\.catch\(\(\) => undefined\)/);
});

test('admin teacher overview only falls back when migration 010 is missing', () => {
  const overviewBlock = service.slice(
    service.indexOf('export async function fetchAdminTeachersOverview'),
    service.indexOf('export type TeacherAdminDecision')
  );
  assert.match(overviewBlock, /error\.code !== 'PGRST202'/);
  assert.match(overviewBlock, /fallbackError = teachersRes\.error \|\| profilesRes\.error \|\| subsRes\.error \|\| plansRes\.error/);
});

test('super admin dashboard propagates teacher overview errors', () => {
  const dashboardBlock = service.slice(
    service.indexOf('export async function fetchSuperAdminDashboardData'),
    service.indexOf('export interface PlanUpsertInput')
  );
  assert.doesNotMatch(dashboardBlock, /fetchAdminTeachersOverview\(\)\.catch\(\(\) => \[\]\)/);
  assert.match(dashboardBlock, /fetchAdminTeachersOverview\(\),/);
});
