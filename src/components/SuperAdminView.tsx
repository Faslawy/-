import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  CreditCard,
  LayoutDashboard,
  Package,
  Pencil,
  Percent,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import {
  assignSubscription,
  createPlan,
  createPortalInvite,
  deletePlan,
  fetchSuperAdminDashboardData,
  runLiveTableDiagnostics,
  togglePlanActive,
  updatePlan,
} from '../lib/supabaseService';
import {
  ALLOWED_ROLES,
  ROLE_LABELS_AR,
  calculatePlanPricing,
  formatEgp,
  parsePlanPresentation,
  type UserRole,
} from '../lib/faslawyRules';
import type {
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

export function SuperAdminView({ session, isOnline, onSignOut }: SuperAdminViewProps) {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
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
  const [planIsActive, setPlanIsActive] = useState(true);
  const [planSubmitting, setPlanSubmitting] = useState(false);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  // New Invite Form
  const [inviteRole, setInviteRole] = useState<UserRole>('teacher_admin');
  const [inviteTeacherId, setInviteTeacherId] = useState('');

  // Assign Subscription Form
  const [subTeacherId, setSubTeacherId] = useState('');
  const [subPlanId, setSubPlanId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchSuperAdminDashboardData();
      setPlans(data.plans);
      setTeachers(data.teachers);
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

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { inviteCode } = await createPortalInvite({
        role: inviteRole,
        teacherId: inviteTeacherId || null,
      });
      setSuccessMsg(`تم إنشاء كود الدعوة بنجاح: ${inviteCode}`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء الدعوة.');
    }
  };

  const handleAssignSub = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!subTeacherId || !subPlanId) {
      setErrorMsg('يرجى اختيار المدرس والباقة.');
      return;
    }
    try {
      await assignSubscription({
        teacherId: subTeacherId,
        planId: subPlanId,
        status: 'active',
      });
      setSuccessMsg('تم ربط الاشتراك بالمدرس بنجاح.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر ربط الاشتراك.');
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
    { id: 'plans', label: 'الباقات', icon: <Package className="w-4 h-4" /> },
    { id: 'teachers', label: 'المدرسون والاشتراكات', icon: <Users className="w-4 h-4" /> },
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
                تنبيه الصلاحيات: تأكد من تفعيل صلاحيات الجدول للمستخدم المصادق عليه في Supabase (مثل <span className="font-mono-num font-semibold" dir="ltr">GRANT INSERT, UPDATE, DELETE ON public.plans TO authenticated</span> وسياسة <span className="font-mono-num font-semibold" dir="ltr">super_admin</span> على جدول <span className="font-mono-num font-semibold" dir="ltr">plans</span>).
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
                <div className="text-xs text-slate-500">المدرسون المسجلون</div>
                <div className="text-2xl font-extrabold text-[#041538] tabular-nums">
                  {teachers.length}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">الباقات المتاحة</div>
                <div className="text-2xl font-extrabold text-[#041538] tabular-nums">
                  {plans.length}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">الاشتراكات</div>
                <div className="text-2xl font-extrabold text-[#0240A8] tabular-nums">
                  {subscriptions.length}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5 space-y-1">
                <div className="text-xs text-slate-500">إيرادات المنصة</div>
                <div className="text-2xl font-extrabold text-amber-700 font-mono-num">
                  {formatEgp(totalPlatformRevenue)}
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-[#0240A8] shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                بصفتك مالك المنصة (<span className="font-bold">super_admin</span>)، تقتصر صلاحياتك على إدارة المدرسين والباقات والاشتراكات والدعم وسجل التدقيق دون الاطلاع على طلاب المراكز أو إدارتهم نيابةً عن المدرسين.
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
                      <span className="text-xs text-slate-500 tabular-nums">
                        {n.created_at ? new Date(n.created_at).toLocaleDateString('ar-EG') : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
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
                    أضف الباقات أو عدّلها مع إمكانية تفعيل نسبة خصم تظهر تلقائياً للزوار.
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
                    <div className="sm:col-span-2 lg:col-span-3 space-y-1">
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
                        <span className="font-mono-num">
                          {formatEgp(previewPricing.finalPrice)}
                        </span>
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
                      <div key={p.id} className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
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
                            الطلاب: {p.max_students ?? '—'} · المجموعات: {p.max_groups ?? '—'} · المساعدون: {p.max_assistants ?? '—'}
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

        {activeTab === 'teachers' && (
          <div className="space-y-6">
            {/* Generate Portal Invite */}
            <form
              onSubmit={handleCreateInvite}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="inv-role" className="text-xs font-bold text-slate-700">
                  دور الدعوة الجديدة
                </label>
                <select
                  id="inv-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  {ALLOWED_ROLES.filter((r) => r !== 'super_admin').map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS_AR[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="inv-teacher" className="text-xs font-bold text-slate-700">
                  المدرس المرتبط (اختياري لدعوة المدرس)
                </label>
                <select
                  id="inv-teacher"
                  value={inviteTeacherId}
                  onChange={(e) => setInviteTeacherId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">— بدون تحديد —</option>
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

            {/* Assign Subscription */}
            <form
              onSubmit={handleAssignSub}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="sub-teacher" className="text-xs font-bold text-slate-700">
                  المدرس
                </label>
                <select
                  id="sub-teacher"
                  value={subTeacherId}
                  onChange={(e) => setSubTeacherId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر المدرس...</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.center_name || t.id}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="sub-plan" className="text-xs font-bold text-slate-700">
                  الباقة
                </label>
                <select
                  id="sub-plan"
                  value={subPlanId}
                  onChange={(e) => setSubPlanId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر الباقة...</option>
                  {plans.map((p) => {
                    const pres = parsePlanPresentation(p);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatEgp(pres.finalPrice)})
                      </option>
                    );
                  })}
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold"
              >
                تفعيل اشتراك للمدرس
              </button>
            </form>

            {/* Teachers & Invites Tables */}
            <div className="glass-panel rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h3 className="text-base font-bold text-[#041538]">المدرسون ({teachers.length})</h3>
              {teachers.length === 0 ? (
                <p className="text-xs text-slate-500">لا يوجد مدرسون مسجلون بعد.</p>
              ) : (
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 px-3">اسم المركز</th>
                      <th className="py-2 px-3">التخصص</th>
                      <th className="py-2 px-3">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teachers.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 px-3 font-bold">{t.center_name || t.id}</td>
                        <td className="py-2.5 px-3">{t.subject || '—'}</td>
                        <td className="py-2.5 px-3">{t.status || (t.is_active ? 'نشط' : 'غير نشط')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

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
                        <td className="py-2.5 px-3">{ROLE_LABELS_AR[inv.role] || inv.role}</td>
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
                      <td className="py-2.5 px-3 font-mono-num">{p.reference_no || '—'}</td>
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
                      <th className="py-2 px-3">الكيان</th>
                      <th className="py-2 px-3">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-3 font-bold">{log.action || '—'}</td>
                        <td className="py-2.5 px-3 font-mono-num">{log.entity_type || '—'}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {log.created_at
                            ? new Date(log.created_at).toLocaleString('ar-EG')
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
