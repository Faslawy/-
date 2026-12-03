import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock3,
  CreditCard,
  LayoutDashboard,
  Mail,
  Package,
  Pencil,
  Percent,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import {
  createPlan,
  createPortalInvite,
  deletePlan,
  fetchSuperAdminDashboardData,
  manageTeacherSubscription,
  reviewTeacherApplication,
  runLiveTableDiagnostics,
  togglePlanActive,
  updatePlan,
  type TeacherAdminDecision,
} from '../lib/supabaseService';
import {
  ALLOWED_ROLES,
  ROLE_LABELS_AR,
  SUBSCRIPTION_STATUS_LABELS_AR,
  TEACHER_STATUS_LABELS_AR,
  calculatePlanPricing,
  filterTeachersBySearchAndStatus,
  formatEgp,
  parsePlanPresentation,
  type TeacherApprovalStatus,
  type UserRole,
} from '../lib/faslawyRules';
import type {
  AdminTeacherOverviewRow,
  AuditLogRow,
  AuthSessionContext,
  NotificationRow,
  PlanRow,
  PlatformPaymentRow,
  PortalInviteRow,
  SubscriptionRow,
  TeacherRow,
} from '../lib/types';

interface SuperAdminViewProps {
  session: AuthSessionContext;
  isOnline: boolean;
  onSignOut: () => Promise<void>;
}

const TEACHER_STATUS_STYLES: Record<TeacherApprovalStatus, string> = {
  pending: 'bg-amber-100 text-amber-900 border-amber-300',
  approved: 'bg-sky-100 text-[#0240A8] border-sky-300',
  rejected: 'bg-red-100 text-red-800 border-red-300',
  suspended: 'bg-orange-100 text-orange-900 border-orange-300',
  terminated: 'bg-slate-200 text-slate-800 border-slate-300',
};

function formatDateTimeAr(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateAr(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function SuperAdminView({ session, isOnline, onSignOut }: SuperAdminViewProps) {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [teacherOverview, setTeacherOverview] = useState<AdminTeacherOverviewRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [platformPayments, setPlatformPayments] = useState<PlatformPaymentRow[]>([]);
  const [invites, setInvites] = useState<PortalInviteRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [diagnostics, setDiagnostics] = useState<
    Array<{ table: string; accessible: boolean; count: number | null; note: string }>
  >([]);
  const [diagRunning, setDiagRunning] = useState(false);

  // Plan Create / Edit Form
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planPrice, setPlanPrice] = useState('300');
  const [planDiscount, setPlanDiscount] = useState('');
  const [planDays, setPlanDays] = useState('30');
  const [planMaxStudents, setPlanMaxStudents] = useState('100');
  const [planMaxGroups, setPlanMaxGroups] = useState('10');
  const [planMaxAssistants, setPlanMaxAssistants] = useState('2');
  const [planMaxExams, setPlanMaxExams] = useState('30');
  const [planIsActive, setPlanIsActive] = useState(true);
  const [planSubmitting, setPlanSubmitting] = useState(false);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  // Teacher Filtering & Approval Controls
  const [teacherQuery, setTeacherQuery] = useState('');
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<'all' | TeacherApprovalStatus>(
    'all'
  );
  const [actionBusyTeacherId, setActionBusyTeacherId] = useState<string | null>(null);
  const [decisionPrompt, setDecisionPrompt] = useState<{
    teacher: AdminTeacherOverviewRow;
    decision: 'reject' | 'suspend' | 'terminate';
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');

  // Teacher Subscription & Quota Editor Modal
  const [quotaTeacher, setQuotaTeacher] = useState<AdminTeacherOverviewRow | null>(null);
  const [quotaPlanId, setQuotaPlanId] = useState('');
  const [quotaDurationDays, setQuotaDurationDays] = useState('30');
  const [quotaSubStatus, setQuotaSubStatus] = useState('active');
  const [quotaMaxStudents, setQuotaMaxStudents] = useState('');
  const [quotaMaxGroups, setQuotaMaxGroups] = useState('');
  const [quotaMaxAssistants, setQuotaMaxAssistants] = useState('');
  const [quotaMaxExams, setQuotaMaxExams] = useState('');
  const [quotaBusy, setQuotaBusy] = useState(false);

  // New Invite Form
  const [inviteRole, setInviteRole] = useState<UserRole>('assistant');
  const [inviteTeacherId, setInviteTeacherId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchSuperAdminDashboardData();
      setPlans(data.plans);
      setTeachers(data.teachers);
      setTeacherOverview(data.teacherOverview);
      setSubscriptions(data.subscriptions);
      setPlatformPayments(data.platformPayments);
      setInvites(data.invites);
      setAuditLogs(data.auditLogs);
      setNotifications(data.notifications);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات مالك المنصة.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const teacherStats = useMemo(() => {
    const counts: Record<'all' | TeacherApprovalStatus, number> = {
      all: teacherOverview.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
      terminated: 0,
    };
    for (const row of teacherOverview) {
      const s = row.approval_status || 'pending';
      if (s in counts) {
        counts[s as TeacherApprovalStatus] += 1;
      }
    }
    return counts;
  }, [teacherOverview]);

  const filteredTeachers = useMemo(
    () => filterTeachersBySearchAndStatus(teacherOverview, teacherQuery, teacherStatusFilter),
    [teacherOverview, teacherQuery, teacherStatusFilter]
  );

  const resetPlanForm = () => {
    setEditingPlanId(null);
    setPlanName('');
    setPlanDesc('');
    setPlanPrice('300');
    setPlanDiscount('');
    setPlanDays('30');
    setPlanMaxStudents('100');
    setPlanMaxGroups('10');
    setPlanMaxAssistants('2');
    setPlanMaxExams('30');
    setPlanIsActive(true);
  };

  const openCreatePlanForm = () => {
    resetPlanForm();
    setShowPlanForm(true);
  };

  const openEditPlanForm = (plan: PlanRow) => {
    const parsed = parsePlanPresentation(plan);
    setEditingPlanId(plan.id);
    setPlanName(plan.name || '');
    setPlanDesc(parsed.cleanDescription);
    setPlanPrice(String(plan.price_egp ?? 0));
    setPlanDiscount(parsed.discountPercent > 0 ? String(parsed.discountPercent) : '');
    setPlanDays(String(plan.duration_days ?? 30));
    setPlanMaxStudents(String(plan.max_students ?? 50));
    setPlanMaxGroups(String(plan.max_groups ?? 5));
    setPlanMaxAssistants(String(plan.max_assistants ?? 0));
    setPlanMaxExams(
      plan.max_exams_per_month !== null && plan.max_exams_per_month !== undefined
        ? String(plan.max_exams_per_month)
        : ''
    );
    setPlanIsActive(plan.is_active !== false);
    setShowPlanForm(true);
  };

  const handleSavePlan = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const priceNum = Number(planPrice);
    const discountNum = planDiscount.trim() === '' ? 0 : Number(planDiscount);
    const daysNum = Number(planDays);
    const studentsNum = Number(planMaxStudents);
    const groupsNum = Number(planMaxGroups);
    const assistantsNum = Number(planMaxAssistants);
    const examsNum = planMaxExams.trim() === '' ? null : Number(planMaxExams);

    if (!planName.trim() || planName.trim().length < 2) {
      setErrorMsg('يرجى كتابة اسم الباقة (حرفان على الأقل).');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setErrorMsg('يرجى إدخال سعر صحيح أكبر من أو يساوي صفر.');
      return;
    }
    if (!Number.isFinite(discountNum) || discountNum < 0 || discountNum > 100) {
      setErrorMsg('نسبة الخصم يجب أن تكون بين 0% و100%.');
      return;
    }
    if (!Number.isFinite(daysNum) || daysNum < 1) {
      setErrorMsg('مدة الباقة يجب أن تكون يوماً واحداً على الأقل.');
      return;
    }
    if (!Number.isFinite(studentsNum) || studentsNum < 1) {
      setErrorMsg('حد الطلاب يجب أن يكون 1 على الأقل.');
      return;
    }
    if (!Number.isFinite(groupsNum) || groupsNum < 1) {
      setErrorMsg('حد المجموعات يجب أن يكون 1 على الأقل.');
      return;
    }
    if (!Number.isFinite(assistantsNum) || assistantsNum < 0) {
      setErrorMsg('حد المساعدين يجب أن يكون صفراً أو أكثر.');
      return;
    }
    if (examsNum !== null && (!Number.isFinite(examsNum) || examsNum < 0)) {
      setErrorMsg('حد الامتحانات الشهرية يجب أن يكون صفراً أو أكثر.');
      return;
    }

    setPlanSubmitting(true);
    try {
      const payload = {
        name: planName,
        description: planDesc,
        priceEgp: priceNum,
        discountPercent: discountNum,
        durationDays: daysNum,
        maxStudents: studentsNum,
        maxGroups: groupsNum,
        maxAssistants: assistantsNum,
        maxExamsPerMonth: examsNum,
        isActive: planIsActive,
      };

      if (editingPlanId) {
        await updatePlan(editingPlanId, payload);
        setSuccessMsg(`تم تحديث باقة "${planName.trim()}" بنجاح.`);
      } else {
        await createPlan(payload);
        setSuccessMsg('تمت إضافة الباقة بنجاح.');
      }

      resetPlanForm();
      setShowPlanForm(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الباقة.');
    } finally {
      setPlanSubmitting(false);
    }
  };

  const handleTogglePlan = async (plan: PlanRow) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await togglePlanActive(plan.id, !plan.is_active);
      setSuccessMsg(`تم تحديث حالة باقة "${plan.name}".`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تعديل حالة الباقة.');
    }
  };

  const handleDeletePlan = async (plan: PlanRow) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deletePlan(plan.id);
      setConfirmDeletePlanId(null);
      if (editingPlanId === plan.id) {
        resetPlanForm();
        setShowPlanForm(false);
      }
      setSuccessMsg(`تم حذف باقة "${plan.name}" بنجاح.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف الباقة.');
    }
  };

  const handleTeacherDecision = async (
    teacher: AdminTeacherOverviewRow,
    decision: TeacherAdminDecision,
    reason?: string
  ) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setActionBusyTeacherId(teacher.teacher_id);
    try {
      await reviewTeacherApplication({
        teacherId: teacher.teacher_id,
        decision,
        reason,
      });
      setDecisionPrompt(null);
      setDecisionReason('');

      const labelMap: Record<TeacherAdminDecision, string> = {
        approve: `تمت الموافقة على المدرس "${teacher.center_name || teacher.display_name || ''}" وتفعيل حسابه.`,
        reactivate: `تمت إعادة تفعيل حساب المدرس "${teacher.center_name || teacher.display_name || ''}".`,
        reject: `تم رفض طلب "${teacher.center_name || teacher.display_name || ''}".`,
        suspend: `تم إيقاف حساب المدرس "${teacher.center_name || teacher.display_name || ''}" مؤقتاً.`,
        terminate: `تم إنهاء وصول المدرس "${teacher.center_name || teacher.display_name || ''}".`,
      };
      setSuccessMsg(labelMap[decision]);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تنفيذ القرار على حساب المدرس.');
    } finally {
      setActionBusyTeacherId(null);
    }
  };

  const openQuotaEditor = (teacher: AdminTeacherOverviewRow) => {
    const defaultPlan =
      plans.find((p) => p.id === teacher.plan_id) ||
      plans.find((p) => p.is_active) ||
      plans[0] ||
      null;
    setQuotaTeacher(teacher);
    setQuotaPlanId(teacher.plan_id || defaultPlan?.id || '');
    setQuotaDurationDays(String(defaultPlan?.duration_days ?? 30));
    setQuotaSubStatus(teacher.subscription_status || 'active');
    setQuotaMaxStudents(
      teacher.max_students !== null && teacher.max_students !== undefined
        ? String(teacher.max_students)
        : defaultPlan?.max_students !== null && defaultPlan?.max_students !== undefined
        ? String(defaultPlan.max_students)
        : ''
    );
    setQuotaMaxGroups(
      teacher.max_groups !== null && teacher.max_groups !== undefined
        ? String(teacher.max_groups)
        : defaultPlan?.max_groups !== null && defaultPlan?.max_groups !== undefined
        ? String(defaultPlan.max_groups)
        : ''
    );
    setQuotaMaxAssistants(
      teacher.max_assistants !== null && teacher.max_assistants !== undefined
        ? String(teacher.max_assistants)
        : defaultPlan?.max_assistants !== null && defaultPlan?.max_assistants !== undefined
        ? String(defaultPlan.max_assistants)
        : ''
    );
    setQuotaMaxExams(
      teacher.max_exams_per_month !== null && teacher.max_exams_per_month !== undefined
        ? String(teacher.max_exams_per_month)
        : defaultPlan?.max_exams_per_month !== null &&
          defaultPlan?.max_exams_per_month !== undefined
        ? String(defaultPlan.max_exams_per_month)
        : ''
    );
  };

  const handlePlanChangeInQuotaModal = (newPlanId: string) => {
    setQuotaPlanId(newPlanId);
    const picked = plans.find((p) => p.id === newPlanId);
    if (!picked) return;
    setQuotaDurationDays(String(picked.duration_days ?? 30));
    if (picked.max_students !== null && picked.max_students !== undefined) {
      setQuotaMaxStudents(String(picked.max_students));
    }
    if (picked.max_groups !== null && picked.max_groups !== undefined) {
      setQuotaMaxGroups(String(picked.max_groups));
    }
    if (picked.max_assistants !== null && picked.max_assistants !== undefined) {
      setQuotaMaxAssistants(String(picked.max_assistants));
    }
    if (picked.max_exams_per_month !== null && picked.max_exams_per_month !== undefined) {
      setQuotaMaxExams(String(picked.max_exams_per_month));
    }
  };

  const handleSaveQuotaAndSubscription = async (e: FormEvent) => {
    e.preventDefault();
    if (!quotaTeacher) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!quotaPlanId) {
      setErrorMsg('يرجى اختيار الباقة أولاً.');
      return;
    }

    setQuotaBusy(true);
    try {
      await manageTeacherSubscription({
        teacherId: quotaTeacher.teacher_id,
        planId: quotaPlanId,
        durationDays: Number(quotaDurationDays || 30),
        status: quotaSubStatus,
        maxStudents: quotaMaxStudents.trim() === '' ? null : Number(quotaMaxStudents),
        maxGroups: quotaMaxGroups.trim() === '' ? null : Number(quotaMaxGroups),
        maxAssistants: quotaMaxAssistants.trim() === '' ? null : Number(quotaMaxAssistants),
        maxExamsPerMonth: quotaMaxExams.trim() === '' ? null : Number(quotaMaxExams),
      });
      setSuccessMsg(
        `تم تحديث باقة وحدود الاستخدام للمدرس "${quotaTeacher.center_name || quotaTeacher.display_name || ''}" بنجاح.`
      );
      setQuotaTeacher(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث الاشتراك والحدود.');
    } finally {
      setQuotaBusy(false);
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!inviteTeacherId) {
      setErrorMsg('اختر المركز أولاً.');
      return;
    }
    // portal_invites rows must point at one specific student, so guardian invites are issued from the teacher panel.
    setErrorMsg('دعوات أولياء الأمور ترتبط بطالب محدد، لذلك تُصدر من لوحة المدرس (تبويب الدعوات والتواصل).');
    return;
    // eslint-disable-next-line no-unreachable
    try {
      const { inviteCode } = await createPortalInvite({
        role: inviteRole,
        teacherId: inviteTeacherId,
      });
      setSuccessMsg(`تم إنشاء كود الدعوة بنجاح: ${inviteCode}`);
      await loadData();
    } catch (err) {
      const message = String(err);
      setErrorMsg(message || 'تعذر إنشاء الدعوة.');
    }
  };

  const handleRunDiagnostics = async () => {
    setDiagRunning(true);
    try {
      const res = await runLiveTableDiagnostics();
      setDiagnostics(res);
    } finally {
      setDiagRunning(false);
    }
  };

  const navItems: NavItem[] = [
    { id: 'overview', label: 'نظرة عامة', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'teachers',
      label:
        teacherStats.pending > 0
          ? `المدرسون والطلبات (${teacherStats.pending})`
          : 'المدرسون والاشتراكات',
      icon: <Users className="w-4 h-4" />,
    },
    { id: 'plans', label: 'الباقات والخصومات', icon: <Package className="w-4 h-4" /> },
    { id: 'payments', label: 'مدفوعات المنصة', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'audit', label: 'التدقيق والفحص', icon: <Activity className="w-4 h-4" /> },
  ];

  const totalPlatformRevenue = platformPayments.reduce(
    (sum, p) => sum + Number(p.amount_egp ?? p.amount ?? 0),
    0
  );

  return (
    <AppShell
      role="super_admin"
      displayName={session.teacherDisplayName}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onRefresh={() => void loadData()}
      onSignOut={onSignOut}
      refreshing={loading}
      isOnline={isOnline}
    >
      <div className="space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm space-y-1.5"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {(errorMsg.includes('غير مصرح') ||
              errorMsg.includes('سياسة الأمان') ||
              errorMsg.toLowerCase().includes('permission denied') ||
              errorMsg.toLowerCase().includes('row-level security')) && (
              <p className="text-xs text-red-700/90 pr-7 leading-relaxed">
                تنبيه الصلاحيات: تأكد من تشغيل ملف الترحيل{' '}
                <span className="font-mono-num font-semibold" dir="ltr">
                  010_teacher_approval_and_admin_controls.sql
                </span>{' '}
                في Supabase SQL Editor لتفعيل سياسات ودوال مالك المنصة.
              </p>
            )}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-[#0240A8] text-sm flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#0A66FF]" />
            <span>{successMsg}</span>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">طلبات المدرسين الجديدة</div>
                <div className="text-2xl font-extrabold text-amber-700 tabular-nums">
                  {teacherStats.pending}
                </div>
                <div className="text-[11px] text-slate-500">
                  بانتظار موافقة المالك ({teacherStats.approved} نشط)
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">إجمالي المدرسين</div>
                <div className="text-2xl font-extrabold text-[#041538] tabular-nums">
                  {teacherOverview.length || teachers.length}
                </div>
                <div className="text-[11px] text-slate-500">
                  موقوف: {teacherStats.suspended} · مرفوض: {teacherStats.rejected}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">الباقات والاشتراكات</div>
                <div className="text-2xl font-extrabold text-[#0240A8] tabular-nums">
                  {plans.length} / {subscriptions.length}
                </div>
                <div className="text-[11px] text-slate-500">باقة متاحة / اشتراك مسجل</div>
              </div>
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">إيرادات المنصة</div>
                <div className="text-2xl font-extrabold text-amber-700 font-mono-num">
                  {formatEgp(totalPlatformRevenue)}
                </div>
              </div>
            </div>

            {teacherStats.pending > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Clock3 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm text-amber-950">
                    يوجد <span className="font-extrabold">{teacherStats.pending}</span> طلب انضمام
                    مدرس جديد بانتظار المراجعة والاعتماد من المالك.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTeacherStatusFilter('pending');
                    setActiveTab('teachers');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-xs font-bold transition-colors"
                >
                  مراجعة الطلبات الجديدة
                </button>
              </div>
            )}

            <div className="glass-panel rounded-2xl p-5 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[#0240A8] shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                بصفتك مالك المنصة (<span className="font-bold">super_admin</span>)، تملك الصلاحية
                الحصرية لاعتماد المدرسين أو رفضهم أو إيقافهم، وإدارة باقاتهم وحدود الطلاب والمجموعات
                والمساعدين والامتحانات، مع فصل تام عن بيانات الطلاب الداخلية للمراكز.
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-[#041538]">أحدث الإشعارات</h2>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد إشعارات مسجلة حتى الآن.</p>
              ) : (
                <ul className="divide-y divide-slate-200 text-sm">
                  {notifications.map((n) => (
                    <li key={n.id} className="py-2.5 flex justify-between gap-4">
                      <span className="font-medium text-slate-800">{n.title || n.body}</span>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {formatDateAr(n.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'teachers' && (
          <div className="space-y-6">
            {/* Search & Status Filters */}
            <div className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-[#041538]">
                    التحكم الكامل في المدرسين والاشتراكات
                  </h2>
                  <p className="text-xs text-slate-600">
                    راجع طلبات الانضمام الجديدة وفعّل أو أوقف الحسابات واضبط الباقات وحدود الاستخدام.
                  </p>
                </div>
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={teacherQuery}
                    onChange={(e) => setTeacherQuery(e.target.value)}
                    placeholder="ابحث بالاسم، السنتر، البريد، أو الهاتف..."
                    className="w-full min-h-[44px] pr-9 pl-3 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-[#0A66FF]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: 'all', label: 'الكل' },
                    { key: 'pending', label: 'طلبات جديدة' },
                    { key: 'approved', label: 'نشط ومفعّل' },
                    { key: 'suspended', label: 'موقوف مؤقتاً' },
                    { key: 'rejected', label: 'مرفوض' },
                    { key: 'terminated', label: 'منتهي الوصول' },
                  ] as const
                ).map((tab) => {
                  const active = teacherStatusFilter === tab.key;
                  const count = teacherStats[tab.key];
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setTeacherStatusFilter(tab.key)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-2 ${
                        active
                          ? 'bg-[#0240A8] border-[#0240A8] text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono-num ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Teachers List */}
            {filteredTeachers.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-600">
                لا توجد حسابات مدرسين مطابقة لمعايير البحث أو التصفية الحالية.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredTeachers.map((t) => {
                  const status = t.approval_status || 'pending';
                  const isBusy = actionBusyTeacherId === t.teacher_id;
                  const subStatusLabel = t.subscription_status
                    ? SUBSCRIPTION_STATUS_LABELS_AR[t.subscription_status] || t.subscription_status
                    : 'بدون اشتراك';

                  return (
                    <div
                      key={t.teacher_id}
                      className="glass-panel rounded-2xl p-5 space-y-4 border border-slate-200/80 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <h3 className="text-base font-extrabold text-[#041538] truncate">
                              {t.center_name || t.display_name || 'مركز بدون اسم'}
                            </h3>
                            <p className="text-xs text-slate-600">
                              المدرس: <span className="font-bold">{t.display_name || '—'}</span>
                              {t.subject ? ` · التخصص: ${t.subject}` : ''}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 px-2.5 py-1 rounded-xl border text-[11px] font-extrabold ${
                              TEACHER_STATUS_STYLES[status]
                            }`}
                          >
                            {TEACHER_STATUS_LABELS_AR[status]}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 bg-slate-50/90 rounded-xl p-3 border border-slate-200/70">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Mail className="w-3.5 h-3.5 text-[#0240A8] shrink-0" />
                            <span className="truncate font-mono-num" dir="ltr">
                              {t.email || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-[#0240A8] shrink-0" />
                            <span className="font-mono-num" dir="ltr">
                              {t.teacher_phone || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>التسجيل: {formatDateAr(t.registered_at)}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>آخر نشاط: {formatDateTimeAr(t.last_active_at)}</span>
                          </div>
                        </div>

                        {t.rejection_reason && (
                          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                            <span className="font-bold">سبب القرار: </span>
                            <span>{t.rejection_reason}</span>
                          </div>
                        )}

                        <div className="rounded-xl bg-sky-50/80 border border-sky-200/80 p-3 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-extrabold text-[#041538]">
                              الباقة: {t.plan_name || 'غير محددة'} ({subStatusLabel})
                            </span>
                            <span className="text-slate-600 tabular-nums">
                              ينتهي: {formatDateAr(t.subscription_ends_at)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-bold text-[#0240A8] tabular-nums">
                            <div className="bg-white/80 rounded-lg px-2 py-1 border border-sky-200/60">
                              الطلاب: {t.max_students ?? 'غير محدد'}
                            </div>
                            <div className="bg-white/80 rounded-lg px-2 py-1 border border-sky-200/60">
                              المجموعات: {t.max_groups ?? 'غير محدد'}
                            </div>
                            <div className="bg-white/80 rounded-lg px-2 py-1 border border-sky-200/60">
                              المساعدون: {t.max_assistants ?? 'غير محدد'}
                            </div>
                            <div className="bg-white/80 rounded-lg px-2 py-1 border border-sky-200/60">
                              الامتحانات/شهر: {t.max_exams_per_month ?? 'غير محدد'}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                        {(status === 'pending' || status === 'rejected') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTeacherDecision(t, 'approve')}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'جاري التنفيذ...' : 'قبول وتفعيل'}</span>
                          </button>
                        )}

                        {status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDecisionReason('');
                              setDecisionPrompt({ teacher: t, decision: 'reject' });
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>رفض الطلب</span>
                          </button>
                        )}

                        {status === 'approved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDecisionReason('');
                              setDecisionPrompt({ teacher: t, decision: 'suspend' });
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-orange-300 text-orange-800 hover:bg-orange-50 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>إيقاف مؤقت</span>
                          </button>
                        )}

                        {(status === 'suspended' || status === 'terminated') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTeacherDecision(t, 'reactivate')}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>إعادة تفعيل</span>
                          </button>
                        )}

                        {status !== 'terminated' && status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setDecisionReason('');
                              setDecisionPrompt({ teacher: t, decision: 'terminate' });
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <ShieldX className="w-3.5 h-3.5" />
                            <span>إنهاء الوصول</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openQuotaEditor(t)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-[#0240A8] text-xs font-bold inline-flex items-center gap-1.5 mr-auto"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                          <span>الباقة والحدود</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Portal Invites Management */}
            <form
              onSubmit={handleCreateInvite}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="inv-role" className="text-xs font-bold text-slate-700">
                  إصدار كود دعوة (مساعد / طالب / ولي أمر)
                </label>
                <select
                  id="inv-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  {ALLOWED_ROLES.filter((r) => r !== 'super_admin' && r !== 'teacher_admin').map(
                    (r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS_AR[r]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="inv-teacher" className="text-xs font-bold text-slate-700">
                  المركز / المدرس المرتبط
                </label>
                <select
                  id="inv-teacher"
                  value={inviteTeacherId}
                  onChange={(e) => setInviteTeacherId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">— اختر المدرس —</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.center_name || t.id}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold transition-colors"
              >
                إصدار كود دعوة
              </button>
            </form>

            <div className="glass-panel rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h3 className="text-base font-bold text-[#041538]">أكواد الدعوات ({invites.length})</h3>
              {invites.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد دعوات مصدرة بعد.</p>
              ) : (
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 px-3">كود الدعوة</th>
                      <th className="py-2 px-3">الدور</th>
                      <th className="py-2 px-3">حالة الاسترداد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invites.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 px-3 font-mono-num font-bold">
                          {inv.invite_code || inv.token || inv.id}
                        </td>
                        <td className="py-2.5 px-3">
                          {inv.role ? ROLE_LABELS_AR[inv.role] || inv.role : 'مدعو'}
                        </td>
                        <td className="py-2.5 px-3">
                          {inv.redeemed_at ? 'تم الاستخدام' : 'متاح للاستخدام'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeTab === 'plans' && (() => {
          const previewPricing = calculatePlanPricing(
            Number(planPrice || 0),
            planDiscount.trim() === '' ? 0 : Number(planDiscount)
          );

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-[#041538]">إدارة الباقات والخصومات</h2>
                  <p className="text-xs text-slate-600">
                    أضف الباقات أو عدّلها مع إمكانية تفعيل نسبة خصم (حتى 100%) وحدود الاستخدام.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (showPlanForm) {
                      resetPlanForm();
                      setShowPlanForm(false);
                    } else {
                      openCreatePlanForm();
                    }
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>{showPlanForm ? 'إغلاق النموذج' : 'إضافة باقة جديدة'}</span>
                </button>
              </div>

              {showPlanForm && (
                <form
                  onSubmit={handleSavePlan}
                  className="glass-panel rounded-2xl p-5 space-y-4 border border-sky-200/80"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                    <h3 className="text-sm font-extrabold text-[#041538]">
                      {editingPlanId ? 'تعديل الباقة والخصم' : 'إنشاء باقة جديدة'}
                    </h3>
                    {previewPricing.hasDiscount && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-100 text-[#0240A8] text-xs font-extrabold">
                        <Percent className="w-3.5 h-3.5" />
                        <span>خصم {previewPricing.discountPercent}%</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1 sm:col-span-2">
                      <label htmlFor="plan-name" className="text-xs font-bold text-slate-700">
                        اسم الباقة
                      </label>
                      <input
                        id="plan-name"
                        type="text"
                        value={planName}
                        onChange={(e) => setPlanName(e.target.value)}
                        placeholder="مثال: الباقة الاحترافية"
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-price" className="text-xs font-bold text-slate-700">
                        السعر الأصلي (ج.م)
                      </label>
                      <input
                        id="plan-price"
                        type="number"
                        min="0"
                        step="any"
                        value={planPrice}
                        onChange={(e) => setPlanPrice(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-discount" className="text-xs font-bold text-slate-700">
                        نسبة الخصم % (اختياري)
                      </label>
                      <input
                        id="plan-discount"
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        value={planDiscount}
                        onChange={(e) => setPlanDiscount(e.target.value)}
                        placeholder="0"
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-days" className="text-xs font-bold text-slate-700">
                        المدة (بالأيام)
                      </label>
                      <input
                        id="plan-days"
                        type="number"
                        min="1"
                        value={planDays}
                        onChange={(e) => setPlanDays(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-students" className="text-xs font-bold text-slate-700">
                        حد الطلاب
                      </label>
                      <input
                        id="plan-students"
                        type="number"
                        min="1"
                        value={planMaxStudents}
                        onChange={(e) => setPlanMaxStudents(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-groups" className="text-xs font-bold text-slate-700">
                        حد المجموعات
                      </label>
                      <input
                        id="plan-groups"
                        type="number"
                        min="1"
                        value={planMaxGroups}
                        onChange={(e) => setPlanMaxGroups(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-assistants" className="text-xs font-bold text-slate-700">
                        حد المساعدين
                      </label>
                      <input
                        id="plan-assistants"
                        type="number"
                        min="0"
                        value={planMaxAssistants}
                        onChange={(e) => setPlanMaxAssistants(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="plan-exams" className="text-xs font-bold text-slate-700">
                        حد الامتحانات/شهر
                      </label>
                      <input
                        id="plan-exams"
                        type="number"
                        min="0"
                        value={planMaxExams}
                        onChange={(e) => setPlanMaxExams(e.target.value)}
                        placeholder="غير محدود"
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label htmlFor="plan-desc" className="text-xs font-bold text-slate-700">
                        وصف الباقة (اختياري)
                      </label>
                      <input
                        id="plan-desc"
                        type="text"
                        value={planDesc}
                        onChange={(e) => setPlanDesc(e.target.value)}
                        placeholder="وصف مختصر يوضح مميزات الباقة..."
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={planIsActive}
                          onChange={(e) => setPlanIsActive(e.target.checked)}
                          className="w-4 h-4 accent-[#0240A8]"
                        />
                        <span>مفعّلة ومنشورة للزوار</span>
                      </label>
                    </div>
                  </div>

                  {/* Live Pricing Preview */}
                  <div className="rounded-xl bg-sky-50/80 border border-sky-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <div>
                        <span className="text-slate-500">السعر قبل الخصم: </span>
                        <span
                          className={`font-mono-num font-bold ${
                            previewPricing.hasDiscount
                              ? 'line-through text-slate-400'
                              : 'text-[#041538]'
                          }`}
                        >
                          {formatEgp(previewPricing.originalPrice)}
                        </span>
                      </div>
                      {previewPricing.hasDiscount && (
                        <div>
                          <span className="text-slate-500">قيمة التوفير: </span>
                          <span className="font-mono-num font-bold text-[#0240A8]">
                            {formatEgp(previewPricing.discountAmount)} ({previewPricing.discountPercent}%)
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="text-sm font-extrabold text-[#0240A8]">
                      السعر النهائي:{' '}
                      {previewPricing.hasDiscount && previewPricing.finalPrice === 0 ? (
                        <span>
                          مجاناً{' '}
                          <span className="font-mono-num text-xs text-slate-600">
                            ({formatEgp(0)})
                          </span>
                        </span>
                      ) : (
                        <span className="font-mono-num">{formatEgp(previewPricing.finalPrice)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        resetPlanForm();
                        setShowPlanForm(false);
                      }}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={planSubmitting}
                      className="min-h-[44px] px-5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] disabled:opacity-60 text-white text-sm font-bold transition-colors"
                    >
                      {planSubmitting
                        ? 'جاري الحفظ...'
                        : editingPlanId
                        ? 'حفظ التعديلات'
                        : 'حفظ الباقة'}
                    </button>
                  </div>
                </form>
              )}

              {plans.length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-600">
                  لا توجد باقات مضافة حالياً. أضف أول باقة للبدء.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {plans.map((p) => {
                    const presentation = parsePlanPresentation(p);
                    const isDeleting = confirmDeletePlanId === p.id;
                    return (
                      <div
                        key={p.id}
                        className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-extrabold text-[#041538]">{p.name}</h3>
                                {presentation.hasDiscount && (
                                  <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-[#0240A8] text-[11px] font-extrabold">
                                    خصم {presentation.discountPercent}%
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500">
                                {p.is_active ? 'مفعّلة ومنشورة' : 'موقوفة'} · {p.duration_days ?? 30} يوم
                              </div>
                            </div>

                            <div className="text-left shrink-0">
                              {presentation.hasDiscount && (
                                <div className="text-xs text-slate-400 line-through font-mono-num">
                                  {formatEgp(presentation.originalPrice)}
                                </div>
                              )}
                              <div className="text-base font-extrabold text-[#0240A8]">
                                {presentation.hasDiscount && presentation.finalPrice === 0 ? (
                                  <span>مجاناً</span>
                                ) : (
                                  <span className="font-mono-num">
                                    {formatEgp(presentation.finalPrice)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {presentation.cleanDescription && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {presentation.cleanDescription}
                            </p>
                          )}

                          <div className="text-xs text-slate-700 pt-2 border-t border-slate-200 tabular-nums">
                            الطلاب: {p.max_students ?? '—'} · المجموعات: {p.max_groups ?? '—'} ·
                            المساعدون: {p.max_assistants ?? '—'}
                            {p.max_exams_per_month !== null && p.max_exams_per_month !== undefined
                              ? ` · الامتحانات/شهر: ${p.max_exams_per_month}`
                              : ''}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => openEditPlanForm(p)}
                              className="min-h-[40px] px-3 rounded-xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100 text-xs font-bold text-[#0240A8] inline-flex items-center justify-center gap-1.5"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>تعديل / خصم</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePlan(p)}
                              className="min-h-[40px] px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-800"
                            >
                              {p.is_active ? 'إيقاف الباقة' : 'تفعيل ونشر'}
                            </button>
                          </div>

                          {isDeleting ? (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleDeletePlan(p)}
                                className="flex-1 min-h-[38px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePlanId(null)}
                                className="flex-1 min-h-[38px] rounded-xl border border-slate-300 text-slate-700 text-xs font-bold"
                              >
                                تراجع
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlanId(p.id)}
                              className="w-full min-h-[38px] rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف الباقة</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'payments' && (
          <div className="glass-panel rounded-2xl p-5 space-y-4 overflow-x-auto">
            <h2 className="text-lg font-extrabold text-[#041538]">سجل مدفوعات المنصة</h2>
            {platformPayments.length === 0 ? (
              <p className="text-sm text-slate-600">لا توجد مدفوعات منصة مسجلة حتى الآن.</p>
            ) : (
              <table className="w-full text-sm text-right">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 px-3">المبلغ</th>
                    <th className="py-2 px-3">الوسيلة</th>
                    <th className="py-2 px-3">المرجع</th>
                    <th className="py-2 px-3">التاريخ</th>
                    <th className="py-2 px-3">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {platformPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-3 font-mono-num font-bold">
                        {formatEgp(p.amount_egp ?? p.amount)}
                      </td>
                      <td className="py-2.5 px-3">{p.payment_method || '—'}</td>
                      <td className="py-2.5 px-3 font-mono-num">
                        {p.reference || p.reference_no || '—'}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        {formatDateTimeAr(p.paid_at || p.created_at)}
                      </td>
                      <td className="py-2.5 px-3">{p.status || 'مكتمل'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="space-y-6">
            <div className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-[#041538]">
                    فحص الجداول الـ 29 وصلاحيات الوصول
                  </h2>
                  <p className="text-xs text-slate-600">
                    يتحقق الفحص من حالة الوصول الفعلية للجداول عبر جلستك الحالية.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={diagRunning}
                  onClick={handleRunDiagnostics}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] disabled:opacity-60 text-white text-xs font-bold transition-colors"
                >
                  {diagRunning ? 'جاري الفحص...' : 'تشغيل الفحص الشامل'}
                </button>
              </div>

              {diagnostics.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                  {diagnostics.map((d) => (
                    <div
                      key={d.table}
                      className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                    >
                      <span className="font-mono-num font-bold text-slate-800">{d.table}</span>
                      <span className={d.accessible ? 'text-[#0240A8] font-bold' : 'text-amber-700'}>
                        {d.accessible ? `${d.count ?? 0} صف` : 'محمي بالصلاحيات'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-panel rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h3 className="text-base font-bold text-[#041538]">سجل التدقيق (Audit Logs)</h3>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد سجلات تدقيق مسجلة بعد.</p>
              ) : (
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 px-3">الإجراء</th>
                      <th className="py-2 px-3">الدور</th>
                      <th className="py-2 px-3">الكيان</th>
                      <th className="py-2 px-3">التفاصيل</th>
                      <th className="py-2 px-3">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => {
                      const meta = log.metadata || log.details;
                      const metaSummary = meta
                        ? Object.entries(meta)
                            .slice(0, 3)
                            .map(([k, v]) => `${k}: ${String(v ?? '—')}`)
                            .join(' · ')
                        : '—';
                      return (
                        <tr key={log.id}>
                          <td className="py-2.5 px-3 font-bold">{log.action || '—'}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-600">
                            {log.actor_role || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num">
                            {log.entity || log.entity_type || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600 max-w-xs truncate">
                            {metaSummary}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            {formatDateTimeAr(log.created_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reject / Suspend / Terminate Reason Modal */}
      {decisionPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010614]/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-extrabold text-[#041538]">
                {decisionPrompt.decision === 'reject'
                  ? 'رفض طلب انضمام المدرس'
                  : decisionPrompt.decision === 'suspend'
                  ? 'إيقاف حساب المدرس مؤقتاً'
                  : 'إنهاء صلاحية الوصول للحساب'}
              </h3>
              <button
                type="button"
                onClick={() => setDecisionPrompt(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              المدرس:{' '}
              <span className="font-bold text-[#041538]">
                {decisionPrompt.teacher.center_name || decisionPrompt.teacher.display_name}
              </span>
            </p>
            <div className="space-y-1.5">
              <label htmlFor="decision-reason" className="text-xs font-bold text-slate-700">
                {decisionPrompt.decision === 'reject'
                  ? 'سبب الرفض (إلزامي)'
                  : 'سبب الإجراء (اختياري ويظهر للمدرس)'}
              </label>
              <textarea
                id="decision-reason"
                rows={3}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="اكتب ملاحظة واضحة توضح سبب القرار..."
                className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0A66FF]"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionPrompt(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={actionBusyTeacherId === decisionPrompt.teacher.teacher_id}
                onClick={() =>
                  void handleTeacherDecision(
                    decisionPrompt.teacher,
                    decisionPrompt.decision,
                    decisionReason
                  )
                }
                className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold"
              >
                {actionBusyTeacherId === decisionPrompt.teacher.teacher_id
                  ? 'جاري التنفيذ...'
                  : 'تأكيد القرار'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Teacher Subscription & Custom Quotas Modal */}
      {quotaTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010614]/65 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveQuotaAndSubscription}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 my-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#0240A8]" />
                <h3 className="text-base font-extrabold text-[#041538]">
                  إدارة الباقة والحدود للمدرس
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuotaTeacher(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600">
              المركز:{' '}
              <span className="font-bold text-[#041538]">
                {quotaTeacher.center_name || quotaTeacher.display_name}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="q-plan" className="text-xs font-bold text-slate-700">
                  الباقة المعتمدة
                </label>
                <select
                  id="q-plan"
                  value={quotaPlanId}
                  onChange={(e) => handlePlanChangeInQuotaModal(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  required
                >
                  <option value="">اختر الباقة...</option>
                  {plans.map((p) => {
                    const pres = parsePlanPresentation(p);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name} ({pres.finalPrice === 0 ? 'مجاناً' : formatEgp(pres.finalPrice)})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="q-days" className="text-xs font-bold text-slate-700">
                  مدة التفعيل / التجديد (يوم)
                </label>
                <input
                  id="q-days"
                  type="number"
                  min="1"
                  value={quotaDurationDays}
                  onChange={(e) => setQuotaDurationDays(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                  required
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="q-status" className="text-xs font-bold text-slate-700">
                  حالة الاشتراك
                </label>
                <select
                  id="q-status"
                  value={quotaSubStatus}
                  onChange={(e) => setQuotaSubStatus(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="active">نشط (active)</option>
                  <option value="expiring_soon">قارب على الانتهاء (expiring_soon)</option>
                  <option value="expired">منتهي (expired)</option>
                  <option value="suspended">موقوف (suspended)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="q-students" className="text-xs font-bold text-slate-700">
                  حد الطلاب الأقصى
                </label>
                <input
                  id="q-students"
                  type="number"
                  min="0"
                  value={quotaMaxStudents}
                  onChange={(e) => setQuotaMaxStudents(e.target.value)}
                  placeholder="افتراضي الباقة"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="q-groups" className="text-xs font-bold text-slate-700">
                  حد المجموعات الأقصى
                </label>
                <input
                  id="q-groups"
                  type="number"
                  min="0"
                  value={quotaMaxGroups}
                  onChange={(e) => setQuotaMaxGroups(e.target.value)}
                  placeholder="افتراضي الباقة"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="q-assistants" className="text-xs font-bold text-slate-700">
                  حد المساعدين الأقصى
                </label>
                <input
                  id="q-assistants"
                  type="number"
                  min="0"
                  value={quotaMaxAssistants}
                  onChange={(e) => setQuotaMaxAssistants(e.target.value)}
                  placeholder="افتراضي الباقة"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="q-exams" className="text-xs font-bold text-slate-700">
                  حد الامتحانات شهرياً
                </label>
                <input
                  id="q-exams"
                  type="number"
                  min="0"
                  value={quotaMaxExams}
                  onChange={(e) => setQuotaMaxExams(e.target.value)}
                  placeholder="افتراضي الباقة"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setQuotaTeacher(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={quotaBusy}
                className="min-h-[44px] px-5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] disabled:opacity-60 text-white text-xs font-bold"
              >
                {quotaBusy ? 'جاري الحفظ...' : 'حفظ الباقة والحدود'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
