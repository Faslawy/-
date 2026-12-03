import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrintableCardPayload,
  calculateNetPayments,
  calculatePlanPricing,
  checkAssistantPermission,
  checkPlanQuota,
  encodePlanDescriptionWithDiscount,
  evaluateAttendanceEligibility,
  filterTeachersBySearchAndStatus,
  isAllowedExamType,
  mapDbPermissionsToSet,
  parsePlanPresentation,
  resolveEffectiveTeacherQuotas,
  resolveTeacherAccessState,
  translateSupabaseError,
  validateExamCreation,
  validatePaymentReversal,
  validateStrongPassword,
} from './faslawyRules';

test('exam types strictly allow only mcq and essay', () => {
  assert.equal(isAllowedExamType('mcq'), true);
  assert.equal(isAllowedExamType('essay'), true);
  assert.equal(isAllowedExamType('homework'), false);
  assert.equal(isAllowedExamType('question_bank'), false);
  assert.equal(isAllowedExamType('true_false'), false);
  assert.equal(isAllowedExamType('fill_blank'), false);

  const okRes = validateExamCreation({ title: 'اختبار الشهر الأول', examType: 'mcq', maxScore: 50 });
  assert.equal(okRes.valid, true);

  const badRes = validateExamCreation({ title: 'واجب', examType: 'homework', maxScore: 20 });
  assert.equal(badRes.valid, false);
});

test('printable student card contains strictly 3 fields: studentName, studentCode, teacherName', () => {
  const card = buildPrintableCardPayload({
    studentName: 'أحمد محمد علي',
    studentCode: 'STD-1042',
    teacherDisplayName: 'أ. محمود حسن',
  });
  assert.deepEqual(Object.keys(card).sort(), ['studentCode', 'studentName', 'teacherName']);
  assert.equal(card.studentName, 'أحمد محمد علي');
  assert.equal(card.studentCode, 'STD-1042');
  assert.equal(card.teacherName, 'أ. محمود حسن');
});

test('attendance is never blocked by student debt', () => {
  const result = evaluateAttendanceEligibility({
    studentId: 'stu-1',
    outstandingDebtEgp: 1500,
    isActiveStudent: true,
  });
  assert.equal(result.allowed, true);
  assert.ok(result.debtNotice && result.debtNotice.includes('لا يمنع تسجيل الحضور'));
});

test('payment reversal requires reason and preserves immutable net ledger', () => {
  const invalid = validatePaymentReversal({ paymentId: 'pay-1', reason: '  ' });
  assert.equal(invalid.valid, false);

  const valid = validatePaymentReversal({ paymentId: 'pay-1', reason: 'خطأ في إدخال قيمة الحصة' });
  assert.equal(valid.valid, true);

  const net = calculateNetPayments([
    { id: 'p1', amount: 300 },
    { id: 'p2', amount: -300, isReversal: true, reversedPaymentId: 'p1' },
    { id: 'p3', amount: 250 },
  ]);
  assert.equal(net, 250);
});

test('assistant permissions strictly gate access while teacher_admin has full center access', () => {
  assert.equal(checkAssistantPermission('teacher_admin', null, 'can_manage_finance'), true);
  assert.equal(
    checkAssistantPermission('assistant', { can_record_attendance: true, can_manage_finance: false }, 'can_record_attendance'),
    true
  );
  assert.equal(
    checkAssistantPermission('assistant', { can_record_attendance: true, can_manage_finance: false }, 'can_manage_finance'),
    false
  );
  assert.equal(checkAssistantPermission('student', { can_manage_finance: true }, 'can_manage_finance'), false);
});

test('subscription plan quota check prevents exceeding limit', () => {
  assert.deepEqual(checkPlanQuota({ currentCount: 49, limit: 50 }), { allowed: true, remaining: 1 });
  assert.deepEqual(checkPlanQuota({ currentCount: 50, limit: 50 }), { allowed: false, remaining: 0 });
});

test('strong password policy enforces >= 8 chars with mixed classes', () => {
  assert.equal(validateStrongPassword('weak123').valid, false);
  assert.equal(validateStrongPassword('Faslawy@2026').valid, true);
});

test('supabase error translation maps FORBIDDEN, RLS, and auth confirmation errors cleanly to Arabic', () => {
  const msg = translateSupabaseError({ code: '42501', message: 'FORBIDDEN' });
  assert.ok(msg.includes('غير مصرح'));

  const permDenied = translateSupabaseError({
    code: '42501',
    message: 'permission denied for table plans',
  });
  assert.ok(permDenied.includes('permission denied for table plans'));

  const rlsDenied = translateSupabaseError({
    code: '42501',
    message: 'new row violates row-level security policy for table "plans"',
  });
  assert.ok(rlsDenied.includes('سياسة الأمان'));

  const emailConfirm = translateSupabaseError({ message: 'Email not confirmed' });
  assert.ok(emailConfirm.includes('تأكيد البريد'));
});

test('plan discount pricing computes final price, savings, and clamps bounds safely', () => {
  const noDiscount = calculatePlanPricing(400, 0);
  assert.deepEqual(noDiscount, {
    originalPrice: 400,
    discountPercent: 0,
    hasDiscount: false,
    discountAmount: 0,
    finalPrice: 400,
  });

  const discounted = calculatePlanPricing(400, 25);
  assert.deepEqual(discounted, {
    originalPrice: 400,
    discountPercent: 25,
    hasDiscount: true,
    discountAmount: 100,
    finalPrice: 300,
  });

  const fullDiscount = calculatePlanPricing(300, 100);
  assert.deepEqual(fullDiscount, {
    originalPrice: 300,
    discountPercent: 100,
    hasDiscount: true,
    discountAmount: 300,
    finalPrice: 0,
  });

  const clamped = calculatePlanPricing(200, 150);
  assert.equal(clamped.discountPercent, 100);
  assert.equal(clamped.finalPrice, 0);

  const freePlan = calculatePlanPricing(0, 20);
  assert.equal(freePlan.hasDiscount, false);
  assert.equal(freePlan.finalPrice, 0);
});

test('plan description discount encoding and parsing stays clean without leaking markers', () => {
  const encoded = encodePlanDescriptionWithDiscount('باقة مثالية للمراكز المتوسطة', 20);
  assert.ok(encoded && encoded.includes('20%'));

  const parsed = parsePlanPresentation({
    price_egp: 500,
    description: encoded,
  });
  assert.equal(parsed.cleanDescription, 'باقة مثالية للمراكز المتوسطة');
  assert.equal(parsed.discountPercent, 20);
  assert.equal(parsed.hasDiscount, true);
  assert.equal(parsed.originalPrice, 500);
  assert.equal(parsed.discountAmount, 100);
  assert.equal(parsed.finalPrice, 400);

  // Removing discount strips old marker cleanly
  const cleared = encodePlanDescriptionWithDiscount(encoded, 0);
  assert.equal(cleared, 'باقة مثالية للمراكز المتوسطة');
  const parsedCleared = parsePlanPresentation({ price_egp: 500, description: cleared });
  assert.equal(parsedCleared.hasDiscount, false);
  assert.equal(parsedCleared.finalPrice, 500);

  // Empty description with discount parses to empty cleanDescription
  const emptyDescEncoded = encodePlanDescriptionWithDiscount('', 15);
  const parsedEmptyDesc = parsePlanPresentation({ price_egp: 200, description: emptyDescEncoded });
  assert.equal(parsedEmptyDesc.cleanDescription, '');
  assert.equal(parsedEmptyDesc.discountPercent, 15);
  assert.equal(parsedEmptyDesc.finalPrice, 170);
});

test('teacher access gate blocks pending, rejected, suspended, and terminated teachers until super_admin approves', () => {
  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'pending',
      profileApprovalStatus: 'pending',
      teacherStatus: 'pending',
      teacherApprovalStatus: 'pending',
    }),
    { effectiveStatus: 'pending', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'active',
      profileApprovalStatus: 'approved',
      teacherStatus: 'suspended',
      teacherApprovalStatus: 'suspended',
    }),
    { effectiveStatus: 'suspended', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'active',
      profileApprovalStatus: 'approved',
      teacherStatus: 'rejected',
      teacherApprovalStatus: 'rejected',
    }),
    { effectiveStatus: 'rejected', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'terminated',
      profileApprovalStatus: 'terminated',
    }),
    { effectiveStatus: 'terminated', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'active',
      profileApprovalStatus: 'approved',
      teacherStatus: 'active',
      teacherApprovalStatus: 'approved',
    }),
    { effectiveStatus: 'approved', canAccessWorkspace: true }
  );

  // Assistant is also blocked if linked teacher center is suspended
  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'assistant',
      profileStatus: 'active',
      teacherStatus: 'suspended',
    }),
    { effectiveStatus: 'suspended', canAccessWorkspace: false }
  );

  // Legacy status='inactive' or 'suspended' MUST NOT mask approval_status='pending'/'rejected'/'terminated'
  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'inactive',
      profileApprovalStatus: 'pending',
      teacherStatus: 'inactive',
      teacherApprovalStatus: 'pending',
    }),
    { effectiveStatus: 'pending', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'suspended',
      profileApprovalStatus: 'rejected',
      teacherStatus: 'suspended',
      teacherApprovalStatus: 'rejected',
    }),
    { effectiveStatus: 'rejected', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: 'active',
      profileApprovalStatus: 'approved',
      teacherStatus: 'suspended',
      teacherApprovalStatus: 'approved',
    }),
    { effectiveStatus: 'suspended', canAccessWorkspace: false }
  );

  assert.deepEqual(
    resolveTeacherAccessState({
      role: 'super_admin',
      profileStatus: 'active',
      profileApprovalStatus: 'approved',
    }),
    { effectiveStatus: 'approved', canAccessWorkspace: true }
  );
});

test('teacher filtering searches by name, email, phone, and approval status cleanly', () => {
  const rows = [
    {
      center_name: 'سنتر الأوائل',
      display_name: 'أ. محمود',
      email: 'mahmoud@example.com',
      teacher_phone: '01012345678',
      approval_status: 'pending',
    },
    {
      center_name: 'أكاديمية النخبة',
      display_name: 'أ. سارة',
      email: 'sara@example.com',
      teacher_phone: '01199887766',
      approval_status: 'approved',
    },
  ] as const;

  assert.equal(filterTeachersBySearchAndStatus(rows, '', 'pending').length, 1);
  assert.equal(filterTeachersBySearchAndStatus(rows, '01199', 'all')[0].display_name, 'أ. سارة');
  assert.equal(filterTeachersBySearchAndStatus(rows, 'mahmoud@', 'pending').length, 1);
  assert.equal(filterTeachersBySearchAndStatus(rows, 'mahmoud@', 'approved').length, 0);
});

test('effective teacher quota resolver prioritizes subscription overrides over plan defaults', () => {
  const quotas = resolveEffectiveTeacherQuotas({
    plan: { max_students: 100, max_groups: 10, max_assistants: 2, max_exams_per_month: 8 },
    subscription: { custom_max_students: 250, custom_max_exams: 20 },
    teacher: { max_exams_per_month: 12 },
  });
  assert.deepEqual(quotas, {
    maxStudents: 250,
    maxGroups: 10,
    maxAssistants: 2,
    maxExamsPerMonth: 20,
  });
});



test('rate-limit errors are not mislabeled as plan quota errors', () => {
  const msg = translateSupabaseError({ message: 'email rate limit exceeded' });
  assert.ok(msg.includes('الانتظار'));
  assert.ok(!msg.includes('الباقة'));
  const quota = translateSupabaseError({ message: 'LIMIT: Monthly exam quota reached (10)' });
  assert.ok(quota.includes('الباقة'));
});

test('plan quota: null means unlimited, zero means none allowed', () => {
  assert.deepEqual(checkPlanQuota({ currentCount: 5, limit: null }), { allowed: true, remaining: null });
  assert.deepEqual(checkPlanQuota({ currentCount: 0, limit: 0 }), { allowed: false, remaining: 0 });
});

test('attendance eligibility rejects an empty student id with a proper notice', () => {
  const res = evaluateAttendanceEligibility({ studentId: ' ', outstandingDebtEgp: 0 });
  assert.equal(res.allowed, false);
  assert.ok(res.debtNotice);
});

test('assistant permission rows from the DB map to the UI flags', () => {
  const set = mapDbPermissionsToSet([
    { permission_key: 'attendance_scan', enabled: true },
    { permission_key: 'finance_collect', enabled: true },
    { permission_key: 'students_manage', enabled: false },
    { permission_key: 'exams_manage', enabled: false },
  ]);
  assert.equal(set.can_record_attendance, true);
  assert.equal(set.can_manage_finance, true);
  assert.equal(set.can_manage_students, false);
  assert.equal(set.can_manage_exams, false);
  assert.equal(checkAssistantPermission('assistant', set, 'can_manage_finance'), true);
  assert.equal(checkAssistantPermission('assistant', set, 'can_manage_groups'), false);
});

test('quota resolver reads the live DB columns (max_monthly_exams, subscription overrides)', () => {
  const q = resolveEffectiveTeacherQuotas({
    plan: { max_students: 100, max_groups: 5, max_assistants: 2, max_monthly_exams: 8 },
    subscription: { max_students: 150, max_groups: null, max_assistants: 0, max_monthly_exams: null },
  });
  assert.equal(q.maxStudents, 150);
  assert.equal(q.maxGroups, 5);
  assert.equal(q.maxAssistants, 0);
  assert.equal(q.maxExamsPerMonth, 8);
});
