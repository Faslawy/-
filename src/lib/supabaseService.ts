import type { Session } from '@supabase/supabase-js';
import { getSupabaseRuntime } from './supabaseClient';
import {
  encodePlanDescriptionWithDiscount,
  isAllowedExamType,
  isValidRole,
  parsePlanPresentation,
  resolveEffectiveTeacherQuotas,
  resolveTeacherAccessState,
  translateSupabaseError,
  validatePaymentReversal,
  type AssistantPermissionSet,
  type ExamType,
  type TeacherApprovalStatus,
  type UserRole,
} from './faslawyRules';
import type {
  AdminTeacherOverviewRow,
  AttendanceRow,
  AuditLogRow,
  AuthSessionContext,
  CardTemplateRow,
  DailyClosureRow,
  ExamRow,
  ExamScoreRow,
  ExpenseRow,
  GroupRow,
  GroupScheduleRow,
  GroupSessionRow,
  GuardianLinkRow,
  MessageTemplateRow,
  NotificationRow,
  PaymentRow,
  PlanRow,
  PlatformPaymentRow,
  PortalInviteRow,
  ProfileRow,
  StudentChargeRow,
  StudentQrTokenRow,
  StudentRow,
  SubscriptionRow,
  TeacherAccountStatus,
  TeacherRow,
} from './types';

export const ALL_29_TABLES = [
  'profiles',
  'teachers',
  'tenant_members',
  'assistant_permissions',
  'plans',
  'subscriptions',
  'platform_payments',
  'students',
  'groups',
  'group_students',
  'group_schedules',
  'group_sessions',
  'student_qr_tokens',
  'card_templates',
  'attendance',
  'sync_actions',
  'student_charges',
  'payments',
  'payment_allocations',
  'expenses',
  'daily_closures',
  'exams',
  'exam_scores',
  'portal_invites',
  'guardian_links',
  'message_templates',
  'message_consents',
  'notifications',
  'audit_logs',
] as const;

export const ALL_6_RPCS = [
  'create_student_with_limit',
  'create_group_with_limit',
  'create_exam_with_limit',
  'record_attendance_idempotent',
  'redeem_portal_invite_atomic',
  'reverse_payment_atomic',
] as const;

async function client() {
  const { client: sb } = await getSupabaseRuntime();
  return sb;
}

export async function fetchPublicPlans(): Promise<{
  plans: PlanRow[];
  error: string | null;
}> {
  try {
    const sb = await client();
    const { data, error } = await sb
      .from('plans')
      .select('*')
      .eq('is_active', true)
      .order('price_egp', { ascending: true });

    if (error) {
      return { plans: [], error: translateSupabaseError(error) };
    }
    const rows = ((data || []) as PlanRow[]).slice().sort((a, b) => {
      return parsePlanPresentation(a).finalPrice - parsePlanPresentation(b).finalPrice;
    });
    return { plans: rows, error: null };
  } catch (err) {
    return { plans: [], error: translateSupabaseError(err) };
  }
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<Session> {
  const sb = await client();
  const { data, error } = await sb.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(translateSupabaseError(error));
  if (!data.session) {
    throw new Error('لم يتم فتح جلسة دخول صالحة. تأكد من تفعيل الحساب.');
  }
  return data.session;
}

export interface SignUpTeacherOptions {
  registrationType?: 'teacher' | 'invite';
  centerName?: string;
  subject?: string;
  phone?: string;
}

export async function submitTeacherRegistration(input: {
  displayName?: string;
  centerName: string;
  subject?: string | null;
  phone?: string | null;
}): Promise<string | null> {
  const sb = await client();
  const { data: sessionRes } = await sb.auth.getSession();
  const sessionUser = sessionRes.session?.user;
  if (!sessionUser) return null;

  const centerName =
    input.centerName.trim() || input.displayName?.trim() || 'مركز تعليمي جديد';
  const displayName = input.displayName?.trim() || centerName;
  const subject = input.subject?.trim() || null;
  const phone = input.phone?.trim() || null;

  const { data, error } = await sb.rpc('submit_teacher_registration', {
    p_center_name: centerName,
    p_subject: subject,
    p_phone: phone,
    p_display_name: displayName,
  });

  if (!error) {
    return (data as string | null) ?? null;
  }

  // Fallback before migration 010 is executed on live DB: strictly create ONLY non-active pending records
  if (error.code === 'PGRST202') {
    const { data: existingProfile } = await sb
      .from('profiles')
      .select('user_id, role')
      .eq('user_id', sessionUser.id)
      .maybeSingle();

    if (
      existingProfile &&
      (existingProfile as { role?: string }).role === 'super_admin'
    ) {
      return null;
    }

    if (!existingProfile) {
      for (const fallbackStatus of ['inactive', 'suspended'] as const) {
        const { error: pErr } = await sb.from('profiles').insert({
          user_id: sessionUser.id,
          role: 'teacher_admin',
          display_name: displayName,
          phone,
          email: sessionUser.email || null,
          status: fallbackStatus,
          approval_status: 'pending',
        });
        if (!pErr) break;
        if (pErr.code === '42703') {
          const { error: legPErr } = await sb.from('profiles').insert({
            user_id: sessionUser.id,
            role: 'teacher_admin',
            display_name: displayName,
            status: fallbackStatus,
          });
          if (!legPErr) break;
        }
        if (pErr.code !== '23514') break;
      }
    }

    const { data: existingTeacher } = await sb
      .from('teachers')
      .select('id')
      .eq('owner_user_id', sessionUser.id)
      .maybeSingle();

    if (existingTeacher) {
      return (existingTeacher as { id: string }).id;
    }

    for (const fallbackStatus of ['inactive', 'suspended'] as const) {
      const { data: insertedTeacher, error: tErr } = await sb
        .from('teachers')
        .insert({
          owner_user_id: sessionUser.id,
          center_name: centerName,
          subject,
          phone,
          status: fallbackStatus,
          approval_status: 'pending',
        })
        .select('id')
        .maybeSingle();

      if (!tErr && insertedTeacher) {
        return (insertedTeacher as { id: string }).id;
      }

      if (tErr?.code === '42703') {
        const { data: legacyTeacher, error: legTErr } = await sb
          .from('teachers')
          .insert({
            owner_user_id: sessionUser.id,
            center_name: centerName,
            subject,
            status: fallbackStatus,
          })
          .select('id')
          .maybeSingle();
        if (!legTErr && legacyTeacher) {
          return (legacyTeacher as { id: string }).id;
        }
      }

      if (tErr?.code !== '23514') break;
    }
  }

  return null;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
  options?: SignUpTeacherOptions
): Promise<{
  needsEmailConfirmation: boolean;
  session: Session | null;
  registrationType: 'teacher' | 'invite';
}> {
  const sb = await client();
  const registrationType: 'teacher' | 'invite' = options?.registrationType ?? 'teacher';
  const cleanDisplayName = displayName.trim();
  const cleanCenterName = options?.centerName?.trim() || cleanDisplayName;
  const cleanSubject = options?.subject?.trim() || null;
  const cleanPhone = options?.phone?.trim() || null;

  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        display_name: cleanDisplayName,
        registration_type: registrationType,
        center_name: cleanCenterName,
        subject: cleanSubject,
        phone: cleanPhone,
      },
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) throw new Error(translateSupabaseError(error));

  if (data.session && registrationType === 'teacher') {
    await submitTeacherRegistration({
      displayName: cleanDisplayName,
      centerName: cleanCenterName,
      subject: cleanSubject,
      phone: cleanPhone,
    }).catch(() => undefined);
  }

  return {
    needsEmailConfirmation: !data.session,
    session: data.session ?? null,
    registrationType,
  };
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const sb = await client();
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('يرجى إدخال البريد الإلكتروني أولاً.');
  }
  const { error } = await sb.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: {
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function sendPasswordReset(email: string): Promise<void> {
  const sb = await client();
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('يرجى إدخال البريد الإلكتروني أولاً.');
  }
  const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: window.location.origin,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function signOutUser(): Promise<void> {
  const sb = await client();
  const { error } = await sb.auth.signOut();
  if (error) throw new Error(translateSupabaseError(error));
}

export async function loadAuthSessionContext(
  providedSession?: Session | null
): Promise<AuthSessionContext | null> {
  const sb = await client();

  let session = providedSession;
  if (session === undefined) {
    const { data, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw new Error(translateSupabaseError(sessionError));
    session = data.session;
  }

  if (!session?.user) return null;

  const user = session.user;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;

  let profile: ProfileRow | null = null;
  const { data: byUserIdData, error: byUserIdErr } = await sb
    .from('profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (byUserIdErr) {
    if (byUserIdErr.code === '42703') {
      const { data: byIdData, error: byIdErr } = await sb
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (byIdErr && byIdErr.code !== 'PGRST116') {
        throw new Error(translateSupabaseError(byIdErr));
      }
      profile = (byIdData as ProfileRow | null) ?? null;
    } else if (byUserIdErr.code !== 'PGRST116') {
      throw new Error(translateSupabaseError(byUserIdErr));
    }
  } else {
    profile = (byUserIdData as ProfileRow | null) ?? null;
  }

  // If user registered as teacher and now has an authenticated session but no profile yet, submit pending registration cleanly
  if (!profile && meta.registration_type === 'teacher') {
    await submitTeacherRegistration({
      displayName: typeof meta.display_name === 'string' ? meta.display_name : undefined,
      centerName:
        typeof meta.center_name === 'string'
          ? meta.center_name
          : typeof meta.display_name === 'string'
          ? meta.display_name
          : 'مركز تعليمي جديد',
      subject: typeof meta.subject === 'string' ? meta.subject : null,
      phone: typeof meta.phone === 'string' ? meta.phone : null,
    }).catch(() => undefined);

    const { data: refreshedProfile } = await sb
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    profile = (refreshedProfile as ProfileRow | null) ?? null;
  }

  if (profile) {
    void sb
      .from('profiles')
      .update({ last_active_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .then(
        () => undefined,
        () => undefined
      );
  }

  const role: UserRole | null = profile && isValidRole(profile.role) ? profile.role : null;

  let teacher: TeacherRow | null = null;
  let teacherId: string | null = null;
  let assistantPermissions: AssistantPermissionSet | null = null;

  if (role === 'teacher_admin') {
    const { data: tData, error: tErr } = await sb
      .from('teachers')
      .select('*')
      .eq('owner_user_id', user.id)
      .maybeSingle();

    if (tErr?.code === '42703') {
      const { data: fallbackTeacher } = await sb
        .from('teachers')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      teacher = (fallbackTeacher as TeacherRow | null) ?? null;
    } else {
      teacher = (tData as TeacherRow | null) ?? null;
    }
    teacherId = teacher?.id ?? null;

    if (teacher?.id && teacher.approval_status === 'approved') {
      void sb
        .from('teachers')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', teacher.id)
        .then(
          () => undefined,
          () => undefined
        );
    }
  } else if (role === 'assistant') {
    const { data: memberData } = await sb
      .from('tenant_members')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    const memberRow = memberData as { id?: string; teacher_id?: string; status?: string } | null;
    teacherId = memberRow?.teacher_id ?? null;

    if (memberRow?.id) {
      const { data: permRows } = await sb
        .from('assistant_permissions')
        .select('*')
        .eq('member_id', memberRow.id);

      if (Array.isArray(permRows) && permRows.length > 0) {
        const mapped: Record<string, boolean> = {};
        for (const row of permRows as Array<Record<string, unknown>>) {
          if (typeof row.permission_key === 'string') {
            mapped[row.permission_key] = Boolean(row.enabled ?? true);
          } else {
            Object.assign(mapped, row);
          }
        }
        assistantPermissions = mapped as AssistantPermissionSet;
      }
    }

    if (teacherId) {
      const { data: tData } = await sb
        .from('teachers')
        .select('*')
        .eq('id', teacherId)
        .maybeSingle();
      teacher = (tData as TeacherRow | null) ?? null;
    }
  }

  const pendingTeacherDraft =
    !profile && meta.registration_type === 'teacher'
      ? {
          centerName:
            (typeof meta.center_name === 'string' && meta.center_name) ||
            (typeof meta.display_name === 'string' && meta.display_name) ||
            null,
          subject: typeof meta.subject === 'string' ? meta.subject : null,
          phone: typeof meta.phone === 'string' ? meta.phone : null,
        }
      : null;

  const access = resolveTeacherAccessState({
    role,
    profileStatus: profile?.status,
    profileApprovalStatus: profile?.approval_status,
    teacherStatus: teacher?.status,
    teacherApprovalStatus: teacher?.approval_status,
  });

  const teacherDisplayName =
    profile?.display_name ||
    profile?.full_name ||
    teacher?.center_name ||
    (typeof meta.display_name === 'string' ? meta.display_name : '') ||
    user.email ||
    'المدرس';

  return {
    userId: user.id,
    email: user.email || '',
    profile,
    teacher,
    teacherId,
    teacherDisplayName,
    assistantPermissions,
    accountApprovalStatus: pendingTeacherDraft ? 'pending' : access.effectiveStatus,
    rejectionReason: teacher?.rejection_reason ?? profile?.rejection_reason ?? null,
    canAccessWorkspace: pendingTeacherDraft ? false : access.canAccessWorkspace,
    pendingTeacherDraft,
  };
}

// ==========================================
// 6 Documented Public RPCs
// ==========================================

export async function rpcRedeemPortalInvite(inviteCode: string): Promise<unknown> {
  const sb = await client();
  const code = inviteCode.trim();
  if (!code) throw new Error('يرجى إدخال كود الدعوة.');

  const attempts: Record<string, unknown>[] = [
    { p_invite_code: code },
    { p_code: code },
    { p_token: code },
    { p_invite_token: code },
    { invite_code: code },
    { code },
    { token: code },
  ];

  let lastError: unknown = null;
  for (const params of attempts) {
    const { data, error } = await sb.rpc('redeem_portal_invite_atomic', params);
    if (!error) return data;
    lastError = error;
    if (error.code !== 'PGRST202') {
      throw new Error(translateSupabaseError(error));
    }
  }
  throw new Error(translateSupabaseError(lastError));
}

export async function rpcCreateStudentWithLimit(input: {
  teacherId?: string | null;
  fullName: string;
  studentCode: string;
  phone?: string;
  guardianPhone?: string;
  grade?: string;
}): Promise<unknown> {
  const sb = await client();
  const fullName = input.fullName.trim();
  const studentCode = input.studentCode.trim();
  if (!fullName || !studentCode) {
    throw new Error('اسم الطالب وكود الطالب حقول إلزامية.');
  }

  const attempts: Record<string, unknown>[] = [
    {
      p_teacher_id: input.teacherId,
      p_full_name: fullName,
      p_student_code: studentCode,
      p_phone: input.phone || null,
      p_guardian_phone: input.guardianPhone || null,
      p_grade: input.grade || null,
    },
    {
      p_full_name: fullName,
      p_student_code: studentCode,
      p_phone: input.phone || null,
    },
    {
      p_name: fullName,
      p_code: studentCode,
      p_phone: input.phone || null,
    },
  ];

  let lastError: unknown = null;
  for (const params of attempts) {
    const { data, error } = await sb.rpc('create_student_with_limit', params);
    if (!error) return data;
    lastError = error;
    if (error.code !== 'PGRST202') {
      throw new Error(translateSupabaseError(error));
    }
  }
  throw new Error(translateSupabaseError(lastError));
}

export async function rpcCreateGroupWithLimit(input: {
  teacherId?: string | null;
  name: string;
  subject?: string;
  grade?: string;
  monthlyFeeEgp?: number;
  sessionFeeEgp?: number;
}): Promise<unknown> {
  const sb = await client();
  const name = input.name.trim();
  if (!name) throw new Error('اسم المجموعة مطلوب.');

  const attempts: Record<string, unknown>[] = [
    {
      p_teacher_id: input.teacherId,
      p_name: name,
      p_subject: input.subject || null,
      p_grade: input.grade || null,
      p_monthly_fee_egp: input.monthlyFeeEgp ?? 0,
      p_session_fee_egp: input.sessionFeeEgp ?? 0,
    },
    {
      p_name: name,
      p_subject: input.subject || null,
      p_grade: input.grade || null,
    },
  ];

  let lastError: unknown = null;
  for (const params of attempts) {
    const { data, error } = await sb.rpc('create_group_with_limit', params);
    if (!error) return data;
    lastError = error;
    if (error.code !== 'PGRST202') {
      throw new Error(translateSupabaseError(error));
    }
  }
  throw new Error(translateSupabaseError(lastError));
}

export async function rpcCreateExamWithLimit(input: {
  teacherId?: string | null;
  groupId?: string | null;
  title: string;
  examType: ExamType;
  maxScore: number;
  examDate?: string;
}): Promise<unknown> {
  if (!isAllowedExamType(input.examType)) {
    throw new Error('نوع الامتحان المسموح به هو اختيار من متعدد (mcq) أو مقالي (essay) فقط.');
  }
  const sb = await client();
  const attempts: Record<string, unknown>[] = [
    {
      p_teacher_id: input.teacherId,
      p_group_id: input.groupId || null,
      p_title: input.title.trim(),
      p_exam_type: input.examType,
      p_max_score: input.maxScore,
      p_exam_date: input.examDate || null,
    },
    {
      p_group_id: input.groupId || null,
      p_title: input.title.trim(),
      p_exam_type: input.examType,
      p_max_score: input.maxScore,
    },
  ];

  let lastError: unknown = null;
  for (const params of attempts) {
    const { data, error } = await sb.rpc('create_exam_with_limit', params);
    if (!error) return data;
    lastError = error;
    if (error.code !== 'PGRST202') {
      throw new Error(translateSupabaseError(error));
    }
  }
  throw new Error(translateSupabaseError(lastError));
}

export async function rpcRecordAttendanceIdempotent(input: {
  studentId: string;
  groupId?: string | null;
  sessionId?: string | null;
  status?: 'present' | 'late' | 'absent';
  clientActionId?: string;
  note?: string;
}): Promise<unknown> {
  const sb = await client();
  const actionId = input.clientActionId || crypto.randomUUID();
  const attempts: Record<string, unknown>[] = [
    {
      p_student_id: input.studentId,
      p_group_id: input.groupId || null,
      p_session_id: input.sessionId || null,
      p_status: input.status || 'present',
      p_client_action_id: actionId,
      p_note: input.note || null,
    },
    {
      p_student_id: input.studentId,
      p_session_id: input.sessionId || null,
      p_status: input.status || 'present',
      p_idempotency_key: actionId,
    },
    {
      p_student_id: input.studentId,
      p_group_id: input.groupId || null,
      p_status: input.status || 'present',
    },
  ];

  let lastError: unknown = null;
  for (const params of attempts) {
    const { data, error } = await sb.rpc('record_attendance_idempotent', params);
    if (!error) return data;
    lastError = error;
    if (error.code !== 'PGRST202') {
      throw new Error(translateSupabaseError(error));
    }
  }
  throw new Error(translateSupabaseError(lastError));
}

export async function rpcReversePaymentAtomic(input: {
  paymentId: string;
  reason: string;
}): Promise<unknown> {
  const check = validatePaymentReversal({
    paymentId: input.paymentId,
    reason: input.reason,
  });
  if (!check.valid) {
    throw new Error(check.error);
  }
  const sb = await client();
  const attempts: Record<string, unknown>[] = [
    { p_payment_id: input.paymentId, p_reason: check.reason },
    { payment_id: input.paymentId, reason: check.reason },
  ];

  let lastError: unknown = null;
  for (const params of attempts) {
    const { data, error } = await sb.rpc('reverse_payment_atomic', params);
    if (!error) return data;
    lastError = error;
    if (error.code !== 'PGRST202') {
      throw new Error(translateSupabaseError(error));
    }
  }
  throw new Error(translateSupabaseError(lastError));
}

// ==========================================
// Super Admin Teacher Approvals, Quotas & CRUD
// ==========================================

function mergeTeacherOverviewFallback(
  teachers: TeacherRow[],
  profiles: ProfileRow[],
  subscriptions: SubscriptionRow[],
  plans: PlanRow[]
): AdminTeacherOverviewRow[] {
  const planMap = new Map(plans.map((p) => [p.id, p]));
  const profileByUserId = new Map<string, ProfileRow>();
  for (const pr of profiles) {
    if (pr.user_id) profileByUserId.set(pr.user_id, pr);
  }

  return teachers.map((t) => {
    const ownerUid = t.owner_user_id || t.user_id || '';
    const profile = ownerUid ? profileByUserId.get(ownerUid) : undefined;
    const sub = subscriptions.find((s) => s.teacher_id === t.id) || null;
    const plan = sub?.plan_id ? planMap.get(sub.plan_id) || null : null;
    const quotas = resolveEffectiveTeacherQuotas({ plan, subscription: sub, teacher: t });
    const access = resolveTeacherAccessState({
      role: 'teacher_admin',
      profileStatus: profile?.status,
      profileApprovalStatus: profile?.approval_status,
      teacherStatus: t.status,
      teacherApprovalStatus: t.approval_status,
    });

    return {
      teacher_id: t.id,
      owner_user_id: ownerUid,
      center_name: t.center_name ?? null,
      subject: t.subject ?? null,
      teacher_phone: t.phone ?? profile?.phone ?? null,
      display_name: profile?.display_name ?? profile?.full_name ?? null,
      email: profile?.email ?? null,
      status: t.status ?? profile?.status ?? null,
      approval_status: access.effectiveStatus as TeacherAccountStatus,
      rejection_reason: t.rejection_reason ?? profile?.rejection_reason ?? null,
      registered_at: t.created_at ?? profile?.created_at ?? null,
      approved_at: t.approved_at ?? profile?.approved_at ?? null,
      last_active_at: t.last_active_at ?? profile?.last_active_at ?? null,
      subscription_id: sub?.id ?? null,
      plan_id: sub?.plan_id ?? null,
      plan_name: plan?.name ?? null,
      subscription_status: sub?.status ?? null,
      subscription_starts_at: sub?.starts_at ?? null,
      subscription_ends_at: sub?.ends_at ?? null,
      max_students: quotas.maxStudents,
      max_groups: quotas.maxGroups,
      max_assistants: quotas.maxAssistants,
      max_exams_per_month: quotas.maxExamsPerMonth,
    };
  });
}

export async function fetchAdminTeachersOverview(): Promise<AdminTeacherOverviewRow[]> {
  const sb = await client();
  const { data, error } = await sb.rpc('admin_list_teachers_overview');
  if (!error && Array.isArray(data)) {
    return (data as AdminTeacherOverviewRow[]).map((row) => ({
      ...row,
      approval_status: (row.approval_status || 'pending') as TeacherAccountStatus,
    }));
  }

  // Fallback before migration 010 RPC is deployed
  const [teachersRes, profilesRes, subsRes, plansRes] = await Promise.all([
    sb.from('teachers').select('*').order('created_at', { ascending: false }),
    sb.from('profiles').select('*').eq('role', 'teacher_admin'),
    sb.from('subscriptions').select('*').order('starts_at', { ascending: false }),
    sb.from('plans').select('*'),
  ]);

  return mergeTeacherOverviewFallback(
    (teachersRes.data || []) as TeacherRow[],
    (profilesRes.data || []) as ProfileRow[],
    (subsRes.data || []) as SubscriptionRow[],
    (plansRes.data || []) as PlanRow[]
  );
}

export type TeacherAdminDecision =
  | 'approve'
  | 'reject'
  | 'suspend'
  | 'reactivate'
  | 'terminate';

export async function reviewTeacherApplication(input: {
  teacherId: string;
  decision: TeacherAdminDecision;
  reason?: string;
}): Promise<void> {
  const sb = await ensureActiveAuthenticatedSession();
  const cleanReason = input.reason?.trim() || null;

  if (input.decision === 'reject' && !cleanReason) {
    throw new Error('يرجى كتابة سبب الرفض ليظهر للمدرس بوضوح.');
  }

  const { error } = await sb.rpc('admin_review_teacher_application', {
    p_teacher_id: input.teacherId,
    p_decision: input.decision,
    p_reason: cleanReason,
  });

  if (!error) return;

  if (error.code === 'PGRST202') {
    throw new Error(
      'وظيفة اعتماد/إيقاف المدرسين تعتمد على ترحيل قاعدة البيانات رقم 010. يرجى تشغيل ملف 010_teacher_approval_and_admin_controls.sql في Supabase SQL Editor.'
    );
  }

  throw new Error(translateSupabaseError(error));
}

export async function manageTeacherSubscription(input: {
  teacherId: string;
  planId: string;
  durationDays?: number;
  status?: string;
  maxStudents?: number | null;
  maxGroups?: number | null;
  maxAssistants?: number | null;
  maxExamsPerMonth?: number | null;
}): Promise<void> {
  const sb = await ensureActiveAuthenticatedSession();
  const durationDays = Math.max(1, Math.round(Number(input.durationDays ?? 30)));
  const status = (input.status || 'active').trim();

  const toIntOrNull = (val: number | null | undefined) =>
    val === null || val === undefined || !Number.isFinite(Number(val))
      ? null
      : Math.max(0, Math.round(Number(val)));

  const { error } = await sb.rpc('admin_manage_teacher_subscription', {
    p_teacher_id: input.teacherId,
    p_plan_id: input.planId,
    p_duration_days: durationDays,
    p_status: status,
    p_max_students: toIntOrNull(input.maxStudents),
    p_max_groups: toIntOrNull(input.maxGroups),
    p_max_assistants: toIntOrNull(input.maxAssistants),
    p_max_exams: toIntOrNull(input.maxExamsPerMonth),
  });

  if (!error) return;

  if (error.code === 'PGRST202') {
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const { error: legacyErr } = await sb.from('subscriptions').insert({
      teacher_id: input.teacherId,
      plan_id: input.planId,
      status,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      max_students: toIntOrNull(input.maxStudents),
    });
    if (legacyErr) throw new Error(translateSupabaseError(legacyErr));
    return;
  }

  throw new Error(translateSupabaseError(error));
}

export async function fetchSuperAdminDashboardData(): Promise<{
  plans: PlanRow[];
  teachers: TeacherRow[];
  teacherOverview: AdminTeacherOverviewRow[];
  subscriptions: SubscriptionRow[];
  platformPayments: PlatformPaymentRow[];
  invites: PortalInviteRow[];
  auditLogs: AuditLogRow[];
  notifications: NotificationRow[];
}> {
  const sb = await client();
  const [
    plansRes,
    teachersRes,
    subsRes,
    payRes,
    invRes,
    auditRes,
    notifRes,
    teacherOverview,
  ] = await Promise.all([
    sb.from('plans').select('*').order('created_at', { ascending: false }),
    sb.from('teachers').select('*').order('created_at', { ascending: false }),
    sb.from('subscriptions').select('*').order('starts_at', { ascending: false }),
    sb.from('platform_payments').select('*').order('paid_at', { ascending: false }),
    sb.from('portal_invites').select('*').order('created_at', { ascending: false }),
    sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(80),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(30),
    fetchAdminTeachersOverview().catch(() => []),
  ]);

  if (plansRes.error) {
    throw new Error(translateSupabaseError(plansRes.error));
  }

  return {
    plans: (plansRes.data || []) as PlanRow[],
    teachers: (teachersRes.data || []) as TeacherRow[],
    teacherOverview,
    subscriptions: (subsRes.data || []) as SubscriptionRow[],
    platformPayments: (payRes.data || []) as PlatformPaymentRow[],
    invites: (invRes.data || []) as PortalInviteRow[],
    auditLogs: (auditRes.data || []) as AuditLogRow[],
    notifications: (notifRes.data || []) as NotificationRow[],
  };
}

export interface PlanUpsertInput {
  name: string;
  description: string;
  priceEgp: number;
  discountPercent?: number;
  durationDays: number;
  maxStudents: number;
  maxGroups: number;
  maxAssistants: number;
  maxExamsPerMonth?: number | null;
  isActive: boolean;
}

function validateAndSerializePlanInput(input: PlanUpsertInput) {
  const name = input.name.trim();
  if (name.length < 2) {
    throw new Error('اسم الباقة مطلوب (حرفان على الأقل).');
  }
  if (!Number.isFinite(input.priceEgp) || input.priceEgp < 0) {
    throw new Error('السعر يجب أن يكون رقماً صحيحاً أكبر من أو يساوي صفر.');
  }
  const discount = Number(input.discountPercent ?? 0);
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    throw new Error('نسبة الخصم يجب أن تكون بين 0% و100%.');
  }
  if (!Number.isFinite(input.durationDays) || input.durationDays < 1) {
    throw new Error('مدة الباقة يجب أن تكون يوماً واحداً على الأقل.');
  }
  if (!Number.isFinite(input.maxStudents) || input.maxStudents < 1) {
    throw new Error('حد الطلاب يجب أن يكون 1 على الأقل.');
  }
  if (!Number.isFinite(input.maxGroups) || input.maxGroups < 1) {
    throw new Error('حد المجموعات يجب أن يكون 1 على الأقل.');
  }
  if (!Number.isFinite(input.maxAssistants) || input.maxAssistants < 0) {
    throw new Error('حد المساعدين يجب أن يكون صفراً أو أكثر.');
  }

  const basePayload = {
    name,
    description: encodePlanDescriptionWithDiscount(input.description, discount),
    price_egp: Math.round(input.priceEgp * 100) / 100,
    duration_days: Math.round(input.durationDays),
    max_students: Math.round(input.maxStudents),
    max_groups: Math.round(input.maxGroups),
    max_assistants: Math.round(input.maxAssistants),
    is_active: Boolean(input.isActive),
  };

  if (
    input.maxExamsPerMonth !== null &&
    input.maxExamsPerMonth !== undefined &&
    Number.isFinite(Number(input.maxExamsPerMonth)) &&
    Number(input.maxExamsPerMonth) >= 0
  ) {
    return {
      ...basePayload,
      max_exams_per_month: Math.round(Number(input.maxExamsPerMonth)),
    };
  }

  return basePayload;
}

async function ensureActiveAuthenticatedSession() {
  const sb = await client();
  const { data, error } = await sb.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error('انتهت جلسة الدخول، يرجى تسجيل الخروج والدخول مجدداً.');
  }
  return sb;
}

export async function createPlan(input: PlanUpsertInput): Promise<void> {
  const sb = await ensureActiveAuthenticatedSession();
  const payload = validateAndSerializePlanInput(input);
  const { error } = await sb.from('plans').insert(payload);
  if (error) {
    if (error.code === '42703' && 'max_exams_per_month' in payload) {
      const { max_exams_per_month: _ignored, ...basePayload } = payload as typeof payload & {
        max_exams_per_month?: number;
      };
      const { error: retryErr } = await sb.from('plans').insert(basePayload);
      if (retryErr) throw new Error(translateSupabaseError(retryErr));
      return;
    }
    throw new Error(translateSupabaseError(error));
  }
}

export async function updatePlan(planId: string, input: PlanUpsertInput): Promise<void> {
  const sb = await ensureActiveAuthenticatedSession();
  const payload = validateAndSerializePlanInput(input);
  const { error } = await sb.from('plans').update(payload).eq('id', planId);
  if (error) {
    if (error.code === '42703' && 'max_exams_per_month' in payload) {
      const { max_exams_per_month: _ignored, ...basePayload } = payload as typeof payload & {
        max_exams_per_month?: number;
      };
      const { error: retryErr } = await sb.from('plans').update(basePayload).eq('id', planId);
      if (retryErr) throw new Error(translateSupabaseError(retryErr));
      return;
    }
    throw new Error(translateSupabaseError(error));
  }
}

export async function togglePlanActive(planId: string, isActive: boolean): Promise<void> {
  const sb = await ensureActiveAuthenticatedSession();
  const { error } = await sb.from('plans').update({ is_active: isActive }).eq('id', planId);
  if (error) throw new Error(translateSupabaseError(error));
}

export async function deletePlan(planId: string): Promise<void> {
  const sb = await ensureActiveAuthenticatedSession();
  const { error } = await sb.from('plans').delete().eq('id', planId);
  if (error) {
    if (error.code === '23503') {
      throw new Error('لا يمكن حذف الباقة لارتباطها باشتراكات قائمة؛ يمكنك إيقاف نشرها بدلاً من ذلك.');
    }
    throw new Error(translateSupabaseError(error));
  }
}

async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(value);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return value;
}

export async function createPortalInvite(input: {
  role: UserRole;
  teacherId?: string | null;
  studentId?: string | null;
  inviteCode?: string;
}): Promise<{ inviteCode: string }> {
  const sb = await ensureActiveAuthenticatedSession();
  const { data: sessionRes } = await sb.auth.getSession();
  const actorUserId = sessionRes.session?.user?.id || null;

  const code =
    input.inviteCode?.trim() ||
    `FSW-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Date.now().toString().slice(-4)}`;
  const codeHash = await sha256Hex(code);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { error } = await sb.from('portal_invites').insert({
    teacher_id: input.teacherId || null,
    student_id: input.studentId || null,
    invite_code_hash: codeHash,
    expires_at: expiresAt,
    created_by: actorUserId,
  });

  if (error) {
    if (error.code === '42703') {
      const { error: legacyErr } = await sb.from('portal_invites').insert({
        role: input.role,
        teacher_id: input.teacherId || null,
        student_id: input.studentId || null,
        invite_code: code,
      });
      if (legacyErr) throw new Error(translateSupabaseError(legacyErr));
      return { inviteCode: code };
    }
    throw new Error(translateSupabaseError(error));
  }

  return { inviteCode: code };
}

export async function assignSubscription(input: {
  teacherId: string;
  planId: string;
  status: string;
}): Promise<void> {
  return manageTeacherSubscription({
    teacherId: input.teacherId,
    planId: input.planId,
    status: input.status,
  });
}

// ==========================================
// Center (Teacher Admin / Assistant) Data
// ==========================================

export async function fetchCenterWorkspaceData(): Promise<{
  students: StudentRow[];
  groups: GroupRow[];
  schedules: GroupScheduleRow[];
  sessions: GroupSessionRow[];
  attendance: AttendanceRow[];
  qrTokens: StudentQrTokenRow[];
  charges: StudentChargeRow[];
  payments: PaymentRow[];
  expenses: ExpenseRow[];
  dailyClosures: DailyClosureRow[];
  exams: ExamRow[];
  examScores: ExamScoreRow[];
  invites: PortalInviteRow[];
  guardianLinks: GuardianLinkRow[];
  messageTemplates: MessageTemplateRow[];
  notifications: NotificationRow[];
  cardTemplates: CardTemplateRow[];
  subscriptions: SubscriptionRow[];
}> {
  const sb = await client();
  const [
    studentsRes,
    groupsRes,
    schedulesRes,
    sessionsRes,
    attendanceRes,
    qrRes,
    chargesRes,
    paymentsRes,
    expensesRes,
    closuresRes,
    examsRes,
    scoresRes,
    invitesRes,
    linksRes,
    templatesRes,
    notifRes,
    cardTemplatesRes,
    subsRes,
  ] = await Promise.all([
    sb.from('students').select('*'),
    sb.from('groups').select('*').order('created_at', { ascending: false }),
    sb.from('group_schedules').select('*'),
    sb.from('group_sessions').select('*').order('session_date', { ascending: false }).limit(50),
    sb.from('attendance').select('*').limit(100),
    sb.from('student_qr_tokens').select('*'),
    sb.from('student_charges').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('payments').select('*').order('paid_at', { ascending: false }).limit(100),
    sb.from('expenses').select('*').order('created_at', { ascending: false }).limit(80),
    sb.from('daily_closures').select('*').order('closure_date', { ascending: false }).limit(30),
    sb.from('exams').select('*').order('created_at', { ascending: false }),
    sb.from('exam_scores').select('*').limit(150),
    sb.from('portal_invites').select('*').order('created_at', { ascending: false }),
    sb.from('guardian_links').select('*'),
    sb.from('message_templates').select('*'),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(30),
    sb.from('card_templates').select('*'),
    sb.from('subscriptions').select('*, plans(*)').order('starts_at', { ascending: false }).limit(5),
  ]);

  return {
    students: (studentsRes.data || []) as StudentRow[],
    groups: (groupsRes.data || []) as GroupRow[],
    schedules: (schedulesRes.data || []) as GroupScheduleRow[],
    sessions: (sessionsRes.data || []) as GroupSessionRow[],
    attendance: (attendanceRes.data || []) as AttendanceRow[],
    qrTokens: (qrRes.data || []) as StudentQrTokenRow[],
    charges: (chargesRes.data || []) as StudentChargeRow[],
    payments: (paymentsRes.data || []) as PaymentRow[],
    expenses: (expensesRes.data || []) as ExpenseRow[],
    dailyClosures: (closuresRes.data || []) as DailyClosureRow[],
    exams: (examsRes.data || []) as ExamRow[],
    examScores: (scoresRes.data || []) as ExamScoreRow[],
    invites: (invitesRes.data || []) as PortalInviteRow[],
    guardianLinks: (linksRes.data || []) as GuardianLinkRow[],
    messageTemplates: (templatesRes.data || []) as MessageTemplateRow[],
    notifications: (notifRes.data || []) as NotificationRow[],
    cardTemplates: (cardTemplatesRes.data || []) as CardTemplateRow[],
    subscriptions: (subsRes.data || []) as SubscriptionRow[],
  };
}

export async function createGroupSession(input: {
  groupId: string;
  sessionDate: string;
  topic?: string;
}): Promise<void> {
  const sb = await client();
  const { error } = await sb.from('group_sessions').insert({
    group_id: input.groupId,
    session_date: input.sessionDate,
    topic: input.topic?.trim() || null,
  });
  if (error) {
    if (error.code === '42703') {
      const { error: retryErr } = await sb.from('group_sessions').insert({
        group_id: input.groupId,
        session_date: input.sessionDate,
      });
      if (retryErr) throw new Error(translateSupabaseError(retryErr));
      return;
    }
    throw new Error(translateSupabaseError(error));
  }
}

export async function createStudentCharge(input: {
  studentId: string;
  teacherId?: string | null;
  title: string;
  amountEgp: number;
}): Promise<void> {
  const sb = await client();
  const { error } = await sb.from('student_charges').insert({
    student_id: input.studentId,
    teacher_id: input.teacherId || undefined,
    title: input.title.trim(),
    amount: input.amountEgp,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function recordStudentPayment(input: {
  studentId: string;
  teacherId?: string | null;
  amountEgp: number;
  paymentMethod: string;
  notes?: string;
}): Promise<void> {
  const sb = await client();
  const { error } = await sb.from('payments').insert({
    student_id: input.studentId,
    teacher_id: input.teacherId || undefined,
    amount: input.amountEgp,
    payment_method: input.paymentMethod,
    notes: input.notes?.trim() || null,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function createExpense(input: {
  teacherId?: string | null;
  title: string;
  category: string;
  amountEgp: number;
}): Promise<void> {
  const sb = await client();
  const { error } = await sb.from('expenses').insert({
    teacher_id: input.teacherId || undefined,
    title: input.title.trim(),
    category: input.category.trim(),
    amount: input.amountEgp,
  });
  if (error) throw new Error(translateSupabaseError(error));
}

export async function createDailyClosure(input: {
  teacherId?: string | null;
  closureDate: string;
  totalIncomeEgp: number;
  totalExpensesEgp: number;
  notes?: string;
}): Promise<void> {
  const sb = await client();
  const { error } = await sb.from('daily_closures').insert({
    teacher_id: input.teacherId || undefined,
    closure_date: input.closureDate,
    total_income_egp: input.totalIncomeEgp,
    total_expenses_egp: input.totalExpensesEgp,
    net_cash_egp: input.totalIncomeEgp - input.totalExpensesEgp,
    notes: input.notes?.trim() || null,
  });
  if (error) {
    if (error.code === '42703') {
      const summaryNote =
        input.notes?.trim() ||
        `إيراد: ${input.totalIncomeEgp} | مصروف: ${input.totalExpensesEgp} | صافي: ${
          input.totalIncomeEgp - input.totalExpensesEgp
        }`;
      const { error: retryErr } = await sb.from('daily_closures').insert({
        teacher_id: input.teacherId || undefined,
        closure_date: input.closureDate,
        notes: summaryNote,
      });
      if (retryErr) throw new Error(translateSupabaseError(retryErr));
      return;
    }
    throw new Error(translateSupabaseError(error));
  }
}

export async function recordExamScore(input: {
  examId: string;
  studentId: string;
  score: number;
  notes?: string;
}): Promise<void> {
  const sb = await client();
  const { error } = await sb.from('exam_scores').insert({
    exam_id: input.examId,
    student_id: input.studentId,
    score: input.score,
    notes: input.notes?.trim() || null,
  });
  if (error) {
    if (error.code === '42703') {
      const { error: retryErr } = await sb.from('exam_scores').insert({
        exam_id: input.examId,
        student_id: input.studentId,
        score: input.score,
      });
      if (retryErr) throw new Error(translateSupabaseError(retryErr));
      return;
    }
    throw new Error(translateSupabaseError(error));
  }
}

export async function generateStudentQrToken(studentId: string): Promise<void> {
  const sb = await client();
  const token = `QR-${studentId.slice(0, 8)}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const { error } = await sb.from('student_qr_tokens').insert({
    student_id: studentId,
    token,
    is_active: true,
  });
  if (error) {
    if (error.code === '42703') {
      const { error: retryErr } = await sb.from('student_qr_tokens').insert({
        student_id: studentId,
        is_active: true,
      });
      if (retryErr) throw new Error(translateSupabaseError(retryErr));
      return;
    }
    throw new Error(translateSupabaseError(error));
  }
}

// ==========================================
// Student & Guardian Portals
// ==========================================

export async function fetchStudentPortalData(): Promise<{
  student: StudentRow | null;
  groups: GroupRow[];
  attendance: AttendanceRow[];
  charges: StudentChargeRow[];
  payments: PaymentRow[];
  scores: ExamScoreRow[];
  qrTokens: StudentQrTokenRow[];
  notifications: NotificationRow[];
}> {
  const sb = await client();
  const [stuRes, grpRes, attRes, chgRes, payRes, scrRes, qrRes, notRes] = await Promise.all([
    sb.from('students').select('*').limit(1).maybeSingle(),
    sb.from('groups').select('*'),
    sb.from('attendance').select('*').limit(50),
    sb.from('student_charges').select('*').order('created_at', { ascending: false }),
    sb.from('payments').select('*').order('paid_at', { ascending: false }),
    sb.from('exam_scores').select('*'),
    sb.from('student_qr_tokens').select('*').eq('is_active', true).limit(1),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(20),
  ]);

  return {
    student: (stuRes.data as StudentRow | null) ?? null,
    groups: (grpRes.data || []) as GroupRow[],
    attendance: (attRes.data || []) as AttendanceRow[],
    charges: (chgRes.data || []) as StudentChargeRow[],
    payments: (payRes.data || []) as PaymentRow[],
    scores: (scrRes.data || []) as ExamScoreRow[],
    qrTokens: (qrRes.data || []) as StudentQrTokenRow[],
    notifications: (notRes.data || []) as NotificationRow[],
  };
}

export async function fetchGuardianPortalData(): Promise<{
  links: GuardianLinkRow[];
  students: StudentRow[];
  attendance: AttendanceRow[];
  charges: StudentChargeRow[];
  payments: PaymentRow[];
  scores: ExamScoreRow[];
  notifications: NotificationRow[];
}> {
  const sb = await client();
  const [linksRes, studentsRes, attRes, chgRes, payRes, scrRes, notRes] = await Promise.all([
    sb.from('guardian_links').select('*'),
    sb.from('students').select('*'),
    sb.from('attendance').select('*').limit(80),
    sb.from('student_charges').select('*').order('created_at', { ascending: false }),
    sb.from('payments').select('*').order('paid_at', { ascending: false }),
    sb.from('exam_scores').select('*'),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(20),
  ]);

  return {
    links: (linksRes.data || []) as GuardianLinkRow[],
    students: (studentsRes.data || []) as StudentRow[],
    attendance: (attRes.data || []) as AttendanceRow[],
    charges: (chgRes.data || []) as StudentChargeRow[],
    payments: (payRes.data || []) as PaymentRow[],
    scores: (scrRes.data || []) as ExamScoreRow[],
    notifications: (notRes.data || []) as NotificationRow[],
  };
}

export async function runLiveTableDiagnostics(): Promise<
  Array<{ table: string; accessible: boolean; count: number | null; note: string }>
> {
  const sb = await client();
  const results = await Promise.all(
    ALL_29_TABLES.map(async (table) => {
      const { count, error } = await sb
        .from(table)
        .select('*', { count: 'exact', head: true });
      if (error) {
        return {
          table,
          accessible: false,
          count: null,
          note: translateSupabaseError(error),
        };
      }
      return {
        table,
        accessible: true,
        count: count ?? 0,
        note: 'متصل بنجاح (RLS مفعّل)',
      };
    })
  );
  return results;
}

export type { TeacherApprovalStatus };

