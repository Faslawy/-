export type UserRole =
  | 'super_admin'
  | 'teacher_admin'
  | 'assistant'
  | 'student'
  | 'guardian';

export type ExamType = 'mcq' | 'essay';

export const ALLOWED_ROLES: readonly UserRole[] = [
  'super_admin',
  'teacher_admin',
  'assistant',
  'student',
  'guardian',
] as const;

export const ALLOWED_EXAM_TYPES: readonly ExamType[] = ['mcq', 'essay'] as const;

export const ROLE_LABELS_AR: Record<UserRole, string> = {
  super_admin: 'مالك المنصة',
  teacher_admin: 'المدرس (مدير المركز)',
  assistant: 'مساعد المدرس',
  student: 'طالب',
  guardian: 'ولي أمر',
};

export const EXAM_TYPE_LABELS_AR: Record<ExamType, string> = {
  mcq: 'اختيار من متعدد',
  essay: 'مقالي',
};

export interface AssistantPermissionSet {
  can_manage_students?: boolean;
  can_manage_groups?: boolean;
  can_record_attendance?: boolean;
  can_manage_finance?: boolean;
  can_manage_exams?: boolean;
  can_manage_comms?: boolean;
  can_print_cards?: boolean;
}

export type PermissionKey = keyof AssistantPermissionSet;

export interface PrintableStudentCard {
  studentName: string;
  studentCode: string;
  teacherName: string;
}

/**
 * The live DB stores assistant permissions as rows (permission_key, enabled)
 * using these keys. The UI works with the coarser can_* flags below.
 */
export const DB_PERMISSION_KEYS = [
  'attendance_scan',
  'attendance_edit',
  'students_manage',
  'groups_manage',
  'finance_collect',
  'finance_expenses',
  'finance_daily_close',
  'finance_profit_reports',
  'exams_manage',
  'whatsapp_prepare',
  'portal_invites',
] as const;

export function mapDbPermissionsToSet(
  rows: ReadonlyArray<{ permission_key?: unknown; enabled?: unknown }>
): AssistantPermissionSet {
  const on = new Set<string>();
  for (const row of rows) {
    if (typeof row.permission_key === 'string' && row.enabled === true) {
      on.add(row.permission_key);
    }
  }
  const any = (...keys: string[]) => keys.some((k) => on.has(k));
  return {
    can_manage_students: any('students_manage'),
    can_manage_groups: any('groups_manage'),
    can_record_attendance: any('attendance_scan', 'attendance_edit'),
    can_manage_finance: any(
      'finance_collect',
      'finance_expenses',
      'finance_daily_close',
      'finance_profit_reports'
    ),
    can_manage_exams: any('exams_manage'),
    can_manage_comms: any('whatsapp_prepare', 'portal_invites'),
    can_print_cards: any('students_manage'),
  };
}

export function isValidRole(role: unknown): role is UserRole {
  return typeof role === 'string' && (ALLOWED_ROLES as readonly string[]).includes(role);
}

export function isAllowedExamType(examType: unknown): examType is ExamType {
  return (
    typeof examType === 'string' &&
    (ALLOWED_EXAM_TYPES as readonly string[]).includes(examType)
  );
}

export function validateExamCreation(input: {
  title: string;
  examType: string;
  maxScore: number;
}): { valid: true } | { valid: false; reason: string } {
  if (!input.title || input.title.trim().length < 2) {
    return { valid: false, reason: 'عنوان الامتحان مطلوب (حرفان على الأقل).' };
  }
  if (!isAllowedExamType(input.examType)) {
    return {
      valid: false,
      reason: 'نوع الامتحان المسموح به حصراً هو: اختيار من متعدد (mcq) أو مقالي (essay).',
    };
  }
  if (!Number.isFinite(input.maxScore) || input.maxScore <= 0) {
    return { valid: false, reason: 'الدرجة النهائية يجب أن تكون أكبر من صفر.' };
  }
  return { valid: true };
}

/**
 * Printable student card MUST contain ONLY 3 fields:
 * 1. Student name
 * 2. Student code
 * 3. Teacher display name (never center_name, never student photo, never QR, never job/role).
 */
export function buildPrintableCardPayload(input: {
  studentName?: string | null;
  studentCode?: string | null;
  teacherDisplayName?: string | null;
}): PrintableStudentCard {
  const studentName = (input.studentName || '').trim() || '—';
  const studentCode = (input.studentCode || '').trim() || '—';
  const teacherName = (input.teacherDisplayName || '').trim() || '—';

  return Object.freeze({
    studentName,
    studentCode,
    teacherName,
  });
}

/**
 * Attendance must NEVER be blocked by student debt or unpaid fees.
 */
export function evaluateAttendanceEligibility(input: {
  studentId: string;
  outstandingDebtEgp: number;
  isActiveStudent?: boolean;
}): { allowed: boolean; debtNotice: string | null } {
  if (!input.studentId || !input.studentId.trim()) {
    return { allowed: false, debtNotice: 'معرف الطالب غير صالح.' };
  }
  if (input.isActiveStudent === false) {
    return {
      allowed: false,
      debtNotice: 'ملف الطالب غير نشط حالياً.',
    };
  }
  const hasDebt = Number(input.outstandingDebtEgp || 0) > 0;
  return {
    allowed: true,
    debtNotice: hasDebt
      ? `ملاحظة مالية: على الطالب رصيد مستحق (${Number(input.outstandingDebtEgp).toFixed(2)} ج.م) — لا يمنع تسجيل الحضور.`
      : null,
  };
}

export interface LedgerEntry {
  id: string;
  amount: number;
  isReversal?: boolean;
  reversedPaymentId?: string | null;
}

export function validatePaymentReversal(input: {
  paymentId: string;
  reason: string;
  alreadyReversed?: boolean;
}): { valid: true; reason: string } | { valid: false; error: string } {
  if (!input.paymentId || !input.paymentId.trim()) {
    return { valid: false, error: 'يجب تحديد الدفعة المراد عكسها.' };
  }
  if (input.alreadyReversed) {
    return { valid: false, error: 'تم تنفيذ حركة عكسية لهذه الدفعة مسبقاً.' };
  }
  const trimmed = (input.reason || '').trim();
  if (trimmed.length < 3) {
    return { valid: false, error: 'يجب كتابة سبب واضح للحركة العكسية (3 أحرف على الأقل).' };
  }
  return { valid: true, reason: trimmed };
}

export function calculateNetPayments(entries: readonly LedgerEntry[]): number {
  return entries.reduce((sum, entry) => {
    const val = Number(entry.amount) || 0;
    return sum + val;
  }, 0);
}

export function checkAssistantPermission(
  role: UserRole | null | undefined,
  permissions: AssistantPermissionSet | null | undefined,
  key: PermissionKey
): boolean {
  if (role === 'teacher_admin') return true;
  if (role !== 'assistant') return false;
  if (!permissions) return false;
  return Boolean(permissions[key]);
}

export function checkPlanQuota(input: {
  currentCount: number;
  limit: number | null | undefined;
}): { allowed: boolean; remaining: number | null } {
  // null/undefined = unlimited. A limit of 0 means "none allowed" (e.g. a plan with no assistants).
  if (input.limit === null || input.limit === undefined || !Number.isFinite(input.limit)) {
    return { allowed: true, remaining: null };
  }
  const remaining = Math.max(0, input.limit - input.currentCount);
  return {
    allowed: input.currentCount < input.limit,
    remaining,
  };
}

/**
 * Free-tier Supabase Auth mitigation for leaked password protection:
 * Enforce >= 8 chars with upper, lower, digit, and symbol.
 */
export function validateStrongPassword(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (password.length < 8) {
    errors.push('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('يجب أن تحتوي على حرف إنجليزي كبير واحد على الأقل.');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('يجب أن تحتوي على حرف إنجليزي صغير واحد على الأقل.');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('يجب أن تحتوي على رقم واحد على الأقل.');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push('يجب أن تحتوي على رمز خاص واحد على الأقل (مثل @ # $ !).');
  }
  return { valid: errors.length === 0, errors };
}

export function translateSupabaseError(error: unknown): string {
  if (!error) return 'حدث خطأ غير متوقع.';
  const msg =
    typeof error === 'string'
      ? error
      : typeof (error as { message?: string }).message === 'string'
      ? (error as { message: string }).message
      : 'حدث خطأ في الاتصال بقاعدة البيانات.';
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code || '')
      : '';

  const upper = msg.toUpperCase();
  if (upper.includes('FORBIDDEN') || code === '42501') {
    if (msg.toLowerCase().includes('permission denied')) {
      return `غير مصرح لك بتنفيذ هذه العملية (${msg}).`;
    }
    if (msg.toLowerCase().includes('row-level security')) {
      return `تم رفض العملية بواسطة سياسة الأمان للحساب الحالي (${msg}).`;
    }
    return `غير مصرح لك بتنفيذ هذه العملية (${msg}).`;
  }
  if (upper.includes('RATE LIMIT') || upper.includes('RATE_LIMIT') || upper.includes('TOO MANY REQUESTS') || code === '429') {
    return 'تم إرسال عدة محاولات خلال وقت قصير. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';
  }
  if (upper.includes('LIMIT') || upper.includes('QUOTA') || upper.includes('SUBSCRIPTION')) {
    return 'تم الوصول إلى الحد الأقصى المسموح به في الباقة الحالية.';
  }
  if (upper.includes('INVALID LOGIN CREDENTIALS') || upper.includes('INVALID_CREDENTIALS')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (upper.includes('EMAIL NOT CONFIRMED') || upper.includes('EMAIL_NOT_CONFIRMED')) {
    return 'يرجى تأكيد البريد الإلكتروني أولاً من الرسالة المرسلة إلى بريدك قبل تسجيل الدخول.';
  }
  if (upper.includes('USER ALREADY REGISTERED') || upper.includes('ALREADY REGISTERED')) {
    return 'هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول أو استعادة كلمة المرور.';
  }
  if (upper.includes('FAILED TO FETCH') || upper.includes('NETWORK')) {
    return 'تعذر إتمام الطلب حالياً. تحقق من اتصال الإنترنت وحاول مجدداً.';
  }
  if (code === '23505') {
    return 'يوجد سجل مطابق مسجل مسبقاً.';
  }
  if (code === '23503') {
    return 'تعذر تنفيذ العملية لعدم توفر البيانات المرتبطة.';
  }
  return msg;
}

export function formatEgp(amount: number | null | undefined): string {
  const num = Number(amount || 0);
  return `${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ج.م`;
}

export interface PlanPricingBreakdown {
  originalPrice: number;
  discountPercent: number;
  hasDiscount: boolean;
  discountAmount: number;
  finalPrice: number;
}

export interface PlanPresentation extends PlanPricingBreakdown {
  cleanDescription: string;
}

const PLAN_DISCOUNT_MARKER_REGEX = /(?:\[\[discount:(\d+(?:\.\d+)?)\]\]|\[خصم:(\d+(?:\.\d+)?)%\])/gi;

export function normalizeDiscountPercent(discountPercent: number | string | null | undefined): number {
  const raw = typeof discountPercent === 'string' ? Number(discountPercent.trim()) : Number(discountPercent);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const clamped = Math.min(100, Math.max(0, raw));
  return Math.round(clamped * 100) / 100;
}

export function calculatePlanPricing(
  priceEgp: number | null | undefined,
  discountPercent?: number | string | null
): PlanPricingBreakdown {
  const numericPrice = Number(priceEgp ?? 0);
  const originalPrice =
    Number.isFinite(numericPrice) && numericPrice > 0
      ? Math.round(numericPrice * 100) / 100
      : 0;
  const normalizedDiscount = normalizeDiscountPercent(discountPercent);
  const hasDiscount = normalizedDiscount > 0 && originalPrice > 0;
  const discountAmount = hasDiscount
    ? Math.round(originalPrice * (normalizedDiscount / 100) * 100) / 100
    : 0;
  const finalPrice = hasDiscount
    ? Math.max(0, Math.round((originalPrice - discountAmount) * 100) / 100)
    : originalPrice;

  return {
    originalPrice,
    discountPercent: hasDiscount ? normalizedDiscount : 0,
    hasDiscount,
    discountAmount,
    finalPrice,
  };
}

export function stripPlanDiscountMarkers(description: string | null | undefined): string {
  if (!description) return '';
  return description.replace(PLAN_DISCOUNT_MARKER_REGEX, '').replace(/\s{2,}/g, ' ').trim();
}

export function encodePlanDescriptionWithDiscount(
  description: string | null | undefined,
  discountPercent?: number | string | null
): string | null {
  const clean = stripPlanDiscountMarkers(description);
  const normalized = normalizeDiscountPercent(discountPercent);
  if (normalized > 0) {
    const marker = `[خصم:${normalized}%]`;
    return clean ? `${clean}\n${marker}` : marker;
  }
  return clean || null;
}

export function parsePlanPresentation(plan: {
  description?: string | null;
  price_egp?: number | null;
  discount_percent?: number | null;
}): PlanPresentation {
  const rawDesc = plan.description || '';
  let markerDiscount = 0;
  const regex = new RegExp(PLAN_DISCOUNT_MARKER_REGEX.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawDesc)) !== null) {
    const val = Number(match[1] ?? match[2]);
    if (Number.isFinite(val) && val > 0) {
      markerDiscount = val;
    }
  }

  const explicitDiscount = normalizeDiscountPercent(plan.discount_percent);
  const effectiveDiscount = explicitDiscount > 0 ? explicitDiscount : markerDiscount;
  const pricing = calculatePlanPricing(plan.price_egp, effectiveDiscount);

  return {
    ...pricing,
    cleanDescription: stripPlanDiscountMarkers(rawDesc),
  };
}

export type TeacherApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended'
  | 'terminated';

export const TEACHER_STATUS_LABELS_AR: Record<TeacherApprovalStatus, string> = {
  pending: 'قيد مراجعة المالك',
  approved: 'مفعّل ونشط',
  rejected: 'مرفوض',
  suspended: 'موقوف مؤقتاً',
  terminated: 'منتهي الوصول',
};

export const SUBSCRIPTION_STATUS_LABELS_AR: Record<string, string> = {
  active: 'نشط',
  expiring_soon: 'قارب على الانتهاء',
  expired: 'منتهي',
  suspended: 'موقوف',
  // legacy labels kept so older rows still render
  trialing: 'تجريبي',
  past_due: 'متأخر السداد',
  canceled: 'ملغي',
};

function normalizeStatusToken(raw: string | null | undefined): TeacherApprovalStatus | null {
  if (!raw) return null;
  const token = raw.trim().toLowerCase();
  if (token === 'terminated') return 'terminated';
  if (token === 'suspended' || token === 'inactive') return 'suspended';
  if (token === 'rejected') return 'rejected';
  if (token === 'pending') return 'pending';
  if (token === 'approved' || token === 'active') return 'approved';
  return null;
}

export function resolveTeacherAccessState(input: {
  role: UserRole | null | undefined;
  profileStatus?: string | null;
  profileApprovalStatus?: string | null;
  teacherStatus?: string | null;
  teacherApprovalStatus?: string | null;
}): {
  effectiveStatus: TeacherApprovalStatus;
  canAccessWorkspace: boolean;
} {
  const approvalTokens = [
    normalizeStatusToken(input.teacherApprovalStatus),
    normalizeStatusToken(input.profileApprovalStatus),
  ].filter((t): t is TeacherApprovalStatus => t !== null);

  const legacyTokens = [
    normalizeStatusToken(input.teacherStatus),
    normalizeStatusToken(input.profileStatus),
  ].filter((t): t is TeacherApprovalStatus => t !== null);

  if (input.role === 'super_admin') {
    const blockedSuper =
      approvalTokens.some((t) => t !== 'approved') || legacyTokens.some((t) => t !== 'approved');
    if (!blockedSuper) {
      return { effectiveStatus: 'approved', canAccessWorkspace: true };
    }
  }

  // Evaluate explicit approval_status lifecycle FIRST so legacy status='inactive' never masks pending/rejected/terminated
  if (approvalTokens.includes('terminated')) {
    return { effectiveStatus: 'terminated', canAccessWorkspace: false };
  }
  if (approvalTokens.includes('rejected')) {
    return { effectiveStatus: 'rejected', canAccessWorkspace: false };
  }
  if (approvalTokens.includes('suspended')) {
    return { effectiveStatus: 'suspended', canAccessWorkspace: false };
  }
  if (approvalTokens.includes('pending')) {
    return { effectiveStatus: 'pending', canAccessWorkspace: false };
  }

  // Legacy fallback if approval_status is absent or already 'approved'
  if (legacyTokens.includes('terminated')) {
    return { effectiveStatus: 'terminated', canAccessWorkspace: false };
  }
  if (legacyTokens.includes('rejected')) {
    return { effectiveStatus: 'rejected', canAccessWorkspace: false };
  }
  if (legacyTokens.includes('suspended')) {
    return { effectiveStatus: 'suspended', canAccessWorkspace: false };
  }
  if (legacyTokens.includes('pending')) {
    return { effectiveStatus: 'pending', canAccessWorkspace: false };
  }

  if (input.role === 'teacher_admin') {
    const profileOk =
      normalizeStatusToken(input.profileApprovalStatus) === 'approved' ||
      normalizeStatusToken(input.profileStatus) === 'approved';
    const teacherOk =
      (input.teacherStatus === undefined && input.teacherApprovalStatus === undefined) ||
      normalizeStatusToken(input.teacherApprovalStatus) === 'approved' ||
      normalizeStatusToken(input.teacherStatus) === 'approved';

    if (profileOk && teacherOk) {
      return { effectiveStatus: 'approved', canAccessWorkspace: true };
    }
    return { effectiveStatus: 'pending', canAccessWorkspace: false };
  }

  if (input.role === 'assistant' || input.role === 'student' || input.role === 'guardian') {
    const profileBlocked =
      approvalTokens.some((t) => t !== 'approved') || legacyTokens.some((t) => t !== 'approved');
    return {
      effectiveStatus: profileBlocked ? 'suspended' : 'approved',
      canAccessWorkspace: !profileBlocked,
    };
  }

  return { effectiveStatus: 'pending', canAccessWorkspace: false };
}

export interface TeacherSearchableRecord {
  center_name?: string | null;
  display_name?: string | null;
  email?: string | null;
  teacher_phone?: string | null;
  subject?: string | null;
  approval_status?: TeacherApprovalStatus | string | null;
}

export function filterTeachersBySearchAndStatus<T extends TeacherSearchableRecord>(
  items: readonly T[],
  query: string,
  statusFilter: 'all' | TeacherApprovalStatus
): T[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    const status = (item.approval_status || 'pending') as TeacherApprovalStatus;
    if (statusFilter !== 'all' && status !== statusFilter) {
      return false;
    }
    if (!q) return true;
    return [
      item.center_name,
      item.display_name,
      item.email,
      item.teacher_phone,
      item.subject,
    ].some((field) => (field || '').toLowerCase().includes(q));
  });
}

export function resolveEffectiveTeacherQuotas(input: {
  plan?: {
    max_students?: number | null;
    max_groups?: number | null;
    max_assistants?: number | null;
    max_exams_per_month?: number | null;
    max_monthly_exams?: number | null;
  } | null;
  subscription?: {
    max_students?: number | null;
    max_groups?: number | null;
    max_assistants?: number | null;
    max_monthly_exams?: number | null;
    custom_max_students?: number | null;
    custom_max_groups?: number | null;
    custom_max_assistants?: number | null;
    custom_max_exams?: number | null;
  } | null;
  teacher?: {
    max_exams_per_month?: number | null;
  } | null;
}): {
  maxStudents: number | null;
  maxGroups: number | null;
  maxAssistants: number | null;
  maxExamsPerMonth: number | null;
} {
  return {
    maxStudents:
      input.subscription?.custom_max_students ??
      input.subscription?.max_students ??
      input.plan?.max_students ??
      null,
    maxGroups:
      input.subscription?.custom_max_groups ??
      input.subscription?.max_groups ??
      input.plan?.max_groups ??
      null,
    maxAssistants:
      input.subscription?.custom_max_assistants ??
      input.subscription?.max_assistants ??
      input.plan?.max_assistants ??
      null,
    maxExamsPerMonth:
      input.subscription?.custom_max_exams ??
      input.subscription?.max_monthly_exams ??
      input.teacher?.max_exams_per_month ??
      input.plan?.max_monthly_exams ??
      input.plan?.max_exams_per_month ??
      null,
  };
}


