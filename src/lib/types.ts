import type { AssistantPermissionSet, ExamType, UserRole } from './faslawyRules';

export type TeacherAccountStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended'
  | 'terminated';

export interface ProfileRow {
  id?: string;
  user_id?: string;
  role: UserRole;
  display_name?: string | null;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  status?: string | null;
  approval_status?: TeacherAccountStatus | string | null;
  rejection_reason?: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  last_active_at?: string | null;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TeacherRow {
  id: string;
  owner_user_id?: string;
  user_id?: string;
  profile_id?: string;
  center_name?: string | null;
  subject?: string | null;
  phone?: string | null;
  status?: string | null;
  approval_status?: TeacherAccountStatus | string | null;
  rejection_reason?: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  suspended_at?: string | null;
  terminated_at?: string | null;
  last_active_at?: string | null;
  max_exams_per_month?: number | null;
  is_active?: boolean;
  created_at?: string;
}

export interface PlanRow {
  id: string;
  name: string;
  description?: string | null;
  price_egp?: number | null;
  discount_percent?: number | null;
  duration_days?: number | null;
  max_students?: number | null;
  max_groups?: number | null;
  max_assistants?: number | null;
  max_exams_per_month?: number | null;
  /** Live DB column name for the monthly exam limit. */
  max_monthly_exams?: number | null;
  is_public?: boolean;
  is_active?: boolean;
  created_at?: string;
}

export interface SubscriptionRow {
  id: string;
  teacher_id: string;
  plan_id: string;
  status?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  updated_at?: string | null;
  max_students?: number | null;
  max_groups?: number | null;
  max_assistants?: number | null;
  max_monthly_exams?: number | null;
  custom_max_students?: number | null;
  custom_max_groups?: number | null;
  custom_max_assistants?: number | null;
  custom_max_exams?: number | null;
  created_at?: string;
  plans?: PlanRow | null;
  teachers?: TeacherRow | null;
}

export interface AdminTeacherOverviewRow {
  teacher_id: string;
  owner_user_id: string;
  center_name?: string | null;
  subject?: string | null;
  teacher_phone?: string | null;
  display_name?: string | null;
  email?: string | null;
  status?: string | null;
  approval_status: TeacherAccountStatus;
  rejection_reason?: string | null;
  registered_at?: string | null;
  approved_at?: string | null;
  last_active_at?: string | null;
  subscription_id?: string | null;
  plan_id?: string | null;
  plan_name?: string | null;
  subscription_status?: string | null;
  subscription_starts_at?: string | null;
  subscription_ends_at?: string | null;
  max_students?: number | null;
  max_groups?: number | null;
  max_assistants?: number | null;
  max_exams_per_month?: number | null;
}

export interface PlatformPaymentRow {
  id: string;
  teacher_id?: string;
  subscription_id?: string | null;
  amount_egp?: number | null;
  amount?: number | null;
  payment_method?: string | null;
  reference?: string | null;
  reference_no?: string | null;
  status?: string | null;
  paid_at?: string | null;
  created_at?: string;
}

export interface StudentRow {
  id: string;
  teacher_id?: string;
  user_id?: string | null;
  profile_id?: string | null;
  student_code?: string | null;
  code?: string | null;
  full_name?: string | null;
  name?: string | null;
  phone?: string | null;
  guardian_phone?: string | null;
  grade?: string | null;
  status?: string | null;
  notes?: string | null;
  is_active?: boolean;
  created_at?: string;
}

export interface GroupRow {
  id: string;
  teacher_id?: string;
  name: string;
  subject?: string | null;
  grade?: string | null;
  capacity?: number | null;
  monthly_fee_egp?: number | null;
  session_fee_egp?: number | null;
  max_capacity?: number | null;
  status?: string | null;
  is_active?: boolean;
  created_at?: string;
}

export interface GroupScheduleRow {
  id: string;
  group_id: string;
  day_of_week?: number | string | null;
  start_time?: string | null;
  end_time?: string | null;
  room_name?: string | null;
}

export interface GroupSessionRow {
  id: string;
  group_id: string;
  teacher_id?: string | null;
  session_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  topic?: string | null;
  status?: string | null;
  created_at?: string;
}

export interface AttendanceRow {
  id: string;
  student_id: string;
  teacher_id?: string | null;
  group_id?: string | null;
  session_id?: string | null;
  status?: string | null;
  recorded_at?: string | null;
  created_at?: string;
  note?: string | null;
}

export interface StudentQrTokenRow {
  id: string;
  student_id: string;
  teacher_id?: string | null;
  token?: string;
  expires_at?: string | null;
  is_active?: boolean;
  revoked_at?: string | null;
  created_at?: string;
}

export interface StudentChargeRow {
  id: string;
  student_id: string;
  teacher_id?: string;
  group_id?: string | null;
  title?: string | null;
  charge_type?: string | null;
  description?: string | null;
  amount_egp?: number | null;
  amount?: number | null;
  due_date?: string | null;
  status?: string | null;
  created_at?: string;
}

export interface PaymentRow {
  id: string;
  student_id: string;
  teacher_id?: string;
  amount_egp?: number | null;
  amount?: number | null;
  payment_method?: string | null;
  is_reversal?: boolean;
  reversed_payment_id?: string | null;
  reversal_reason?: string | null;
  notes?: string | null;
  paid_at?: string | null;
  created_at?: string;
}

export interface ExpenseRow {
  id: string;
  teacher_id?: string;
  title?: string | null;
  category?: string | null;
  amount_egp?: number | null;
  amount?: number | null;
  expense_date?: string | null;
  notes?: string | null;
  created_at?: string;
}

export interface DailyClosureRow {
  id: string;
  teacher_id?: string;
  closure_date?: string | null;
  total_income_egp?: number | null;
  total_expenses_egp?: number | null;
  net_cash_egp?: number | null;
  notes?: string | null;
  closed_by?: string | null;
  created_at?: string;
}

export interface ExamRow {
  id: string;
  teacher_id?: string;
  group_id?: string | null;
  title: string;
  exam_type: ExamType;
  max_score?: number | null;
  exam_date?: string | null;
  created_at?: string;
}

export interface ExamScoreRow {
  id: string;
  exam_id: string;
  student_id: string;
  score: number;
  notes?: string | null;
  created_at?: string;
}

export interface PortalInviteRow {
  id: string;
  teacher_id?: string | null;
  role?: UserRole;
  invite_code?: string | null;
  invite_code_hash?: string | null;
  token?: string | null;
  student_id?: string | null;
  expires_at?: string | null;
  redeemed_at?: string | null;
  redeemed_by?: string | null;
  revoked_at?: string | null;
  created_by?: string | null;
  created_at?: string;
}

export interface GuardianLinkRow {
  id: string;
  guardian_id?: string;
  guardian_profile_id?: string;
  student_id: string;
  relationship?: string | null;
  created_at?: string;
  students?: StudentRow | null;
}

export interface MessageTemplateRow {
  id: string;
  teacher_id?: string;
  name?: string | null;
  title?: string | null;
  channel?: string | null;
  body?: string | null;
  created_at?: string;
}

export interface NotificationRow {
  id: string;
  user_id?: string;
  title?: string | null;
  body?: string | null;
  is_read?: boolean;
  created_at?: string;
}

export interface AuditLogRow {
  id: string;
  actor_id?: string | null;
  actor_role?: string | null;
  action?: string | null;
  entity?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown> | null;
  details?: Record<string, unknown> | null;
  created_at?: string;
}

export interface CardTemplateRow {
  id: string;
  teacher_id?: string;
  name?: string | null;
  storage_path?: string | null;
  is_active?: boolean;
  created_at?: string;
}

export interface AuthSessionContext {
  userId: string;
  email: string;
  profile: ProfileRow | null;
  teacher: TeacherRow | null;
  teacherId: string | null;
  teacherDisplayName: string;
  assistantPermissions: AssistantPermissionSet | null;
  accountApprovalStatus: TeacherAccountStatus;
  rejectionReason: string | null;
  canAccessWorkspace: boolean;
  pendingTeacherDraft?: {
    centerName?: string | null;
    subject?: string | null;
    phone?: string | null;
  } | null;
}

export interface PublicConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
  projectRef: string;
  source: 'env' | 'public_handoff';
}
