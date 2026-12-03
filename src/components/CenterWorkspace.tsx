import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  FileText,
  LayoutDashboard,
  Mail,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import { PrintableStudentCard } from './PrintableStudentCard';
import { QrTokenModal } from './QrTokenModal';
import {
  createDailyClosure,
  createExpense,
  createGroupSession,
  createPortalInvite,
  createStudentCharge,
  fetchCenterWorkspaceData,
  generateStudentQrToken,
  recordExamScore,
  recordStudentPayment,
  rpcCreateExamWithLimit,
  rpcCreateGroupWithLimit,
  rpcCreateStudentWithLimit,
  rpcRecordAttendanceIdempotent,
  rpcReversePaymentAtomic,
} from '../lib/supabaseService';
import {
  ALLOWED_EXAM_TYPES,
  EXAM_TYPE_LABELS_AR,
  checkAssistantPermission,
  evaluateAttendanceEligibility,
  formatEgp,
  resolveEffectiveTeacherQuotas,
  validateExamCreation,
  type ExamType,
  type PermissionKey,
  type UserRole,
} from '../lib/faslawyRules';
import type {
  AttendanceRow,
  AuthSessionContext,
  DailyClosureRow,
  ExamRow,
  ExamScoreRow,
  ExpenseRow,
  GroupRow,
  GroupSessionRow,
  GuardianLinkRow,
  MessageTemplateRow,
  PaymentRow,
  PortalInviteRow,
  StudentChargeRow,
  StudentQrTokenRow,
  StudentRow,
  SubscriptionRow,
} from '../lib/types';

interface CenterWorkspaceProps {
  session: AuthSessionContext;
  role: 'teacher_admin' | 'assistant';
  isOnline: boolean;
  onSignOut: () => Promise<void>;
}

export function CenterWorkspace({
  session,
  role,
  isOnline,
  onSignOut,
}: CenterWorkspaceProps) {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [sessions, setSessions] = useState<GroupSessionRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [qrTokens, setQrTokens] = useState<StudentQrTokenRow[]>([]);
  const [charges, setCharges] = useState<StudentChargeRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [dailyClosures, setDailyClosures] = useState<DailyClosureRow[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [examScores, setExamScores] = useState<ExamScoreRow[]>([]);
  const [invites, setInvites] = useState<PortalInviteRow[]>([]);
  const [guardianLinks, setGuardianLinks] = useState<GuardianLinkRow[]>([]);
  const [messageTemplates, setMessageTemplates] = useState<MessageTemplateRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);

  // Search & Modals
  const [studentQuery, setStudentQuery] = useState('');
  const [printStudent, setPrintStudent] = useState<StudentRow | null>(null);
  const [qrStudent, setQrStudent] = useState<StudentRow | null>(null);
  const [reverseTarget, setReverseTarget] = useState<PaymentRow | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Add Student Form
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [stuName, setStuName] = useState('');
  const [stuCode, setStuCode] = useState('');
  const [stuPhone, setStuPhone] = useState('');
  const [stuGuardianPhone, setStuGuardianPhone] = useState('');
  const [stuGrade, setStuGrade] = useState('');

  // Add Group Form
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [grpName, setGrpName] = useState('');
  const [grpSubject, setGrpSubject] = useState('');
  const [grpGrade, setGrpGrade] = useState('');
  const [sessionGroupId, setSessionGroupId] = useState('');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessionStart, setSessionStart] = useState('16:00');
  const [sessionEnd, setSessionEnd] = useState('18:00');

  // Attendance Form
  const [attStudentId, setAttStudentId] = useState('');
  const [attGroupId, setAttGroupId] = useState('');
  const [attSessionId, setAttSessionId] = useState('');
  const [attStatus, setAttStatus] = useState<'present' | 'late' | 'absent'>('present');

  // Finance Forms
  const [finStudentId, setFinStudentId] = useState('');
  const [chargeTitle, setChargeTitle] = useState('');
  const [chargeAmount, setChargeAmount] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState('تشغيل');
  const [expAmount, setExpAmount] = useState('');

  // Exams Forms (Strictly mcq | essay)
  const [examTitle, setExamTitle] = useState('');
  const [examType, setExamType] = useState<ExamType>('mcq');
  const [examMaxScore, setExamMaxScore] = useState('50');
  const [examGroupId, setExamGroupId] = useState('');
  const [scoreExamId, setScoreExamId] = useState('');
  const [scoreStudentId, setScoreStudentId] = useState('');
  const [scoreValue, setScoreValue] = useState('');

  // Invite Form
  const [inviteTargetRole, setInviteTargetRole] = useState<UserRole>('guardian');
  const [inviteStudentId, setInviteStudentId] = useState('');

  const can = useCallback(
    (perm: PermissionKey) =>
      checkAssistantPermission(role, session.assistantPermissions, perm),
    [role, session.assistantPermissions]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchCenterWorkspaceData();
      setStudents(data.students);
      setGroups(data.groups);
      setSessions(data.sessions);
      setAttendance(data.attendance);
      setQrTokens(data.qrTokens);
      setCharges(data.charges);
      setPayments(data.payments);
      setExpenses(data.expenses);
      setDailyClosures(data.dailyClosures);
      setExams(data.exams);
      setExamScores(data.examScores);
      setInvites(data.invites);
      setGuardianLinks(data.guardianLinks);
      setMessageTemplates(data.messageTemplates);
      setSubscriptions(data.subscriptions);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات المركز.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session.canAccessWorkspace) {
      setLoading(false);
      return;
    }
    void loadData();
  }, [loadData, session.canAccessWorkspace]);

  const studentDebtMap = new Map<string, number>();
  for (const ch of charges) {
    const cur = studentDebtMap.get(ch.student_id) || 0;
    studentDebtMap.set(ch.student_id, cur + Number(ch.amount_egp ?? ch.amount ?? 0));
  }
  for (const py of payments) {
    const cur = studentDebtMap.get(py.student_id) || 0;
    studentDebtMap.set(py.student_id, cur - Number(py.amount_egp ?? py.amount ?? 0));
  }

  const handleCreateStudent = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await rpcCreateStudentWithLimit({
        teacherId: session.teacherId,
        fullName: stuName,
        studentCode: stuCode,
        phone: stuPhone,
        guardianPhone: stuGuardianPhone,
        grade: stuGrade,
      });
      setSuccessMsg('تم تسجيل الطالب والتحقق من حد الباقة بنجاح.');
      setStuName('');
      setStuCode('');
      setStuPhone('');
      setStuGuardianPhone('');
      setStuGrade('');
      setShowStudentForm(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة الطالب.');
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await rpcCreateGroupWithLimit({
        teacherId: session.teacherId,
        name: grpName,
        subject: grpSubject,
        grade: grpGrade,
      });
      setSuccessMsg('تم إنشاء المجموعة بنجاح.');
      setGrpName('');
      setGrpSubject('');
      setGrpGrade('');
      setShowGroupForm(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء المجموعة.');
    }
  };

  const handleCreateSession = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!sessionGroupId) {
      setErrorMsg('يرجى اختيار المجموعة لإنشاء الحصة.');
      return;
    }
    try {
      await createGroupSession({
        teacherId: session.teacherId,
        groupId: sessionGroupId,
        sessionDate,
        startTime: sessionStart,
        endTime: sessionEnd,
      });
      setSuccessMsg('تمت إضافة الحصة بنجاح.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة الحصة.');
    }
  };

  const handleRecordAttendance = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!attStudentId) {
      setErrorMsg('يرجى اختيار الطالب أولاً.');
      return;
    }
    if (!attSessionId) {
      setErrorMsg('يرجى اختيار الحصة لتسجيل الحضور.');
      return;
    }
    const debt = studentDebtMap.get(attStudentId) || 0;
    const elig = evaluateAttendanceEligibility({
      studentId: attStudentId,
      outstandingDebtEgp: debt,
      isActiveStudent: true,
    });
    if (!elig.allowed) {
      setErrorMsg(elig.debtNotice || 'تعذر تسجيل الحضور.');
      return;
    }
    try {
      await rpcRecordAttendanceIdempotent({
        teacherId: session.teacherId,
        studentId: attStudentId,
        groupId: attGroupId || null,
        sessionId: attSessionId || null,
        status: attStatus,
      });
      setSuccessMsg(
        elig.debtNotice
          ? `تم تسجيل الحضور بنجاح. (${elig.debtNotice})`
          : 'تم تسجيل الحضور بنجاح.'
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الحضور.');
    }
  };

  const handleAddCharge = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!finStudentId) {
      setErrorMsg('يرجى اختيار الطالب.');
      return;
    }
    try {
      await createStudentCharge({
        studentId: finStudentId,
        teacherId: session.teacherId,
        title: chargeTitle,
        amountEgp: Number(chargeAmount) || 0,
      });
      setSuccessMsg('تم قيد الرسوم المستحقة بنجاح.');
      setChargeTitle('');
      setChargeAmount('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر قيد الرسوم.');
    }
  };

  const handleAddPayment = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!finStudentId) {
      setErrorMsg('يرجى اختيار الطالب.');
      return;
    }
    try {
      await recordStudentPayment({
        studentId: finStudentId,
        teacherId: session.teacherId,
        amountEgp: Number(payAmount) || 0,
        paymentMethod: payMethod,
      });
      setSuccessMsg('تم تسجيل الدفعة المالية بنجاح.');
      setPayAmount('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة.');
    }
  };

  const handleReversePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await rpcReversePaymentAtomic({
        teacherId: session.teacherId,
        paymentId: reverseTarget.id,
        reason: reverseReason,
      });
      setSuccessMsg('تم تنفيذ الحركة العكسية وتوثيق السبب دون حذف السجل التاريخي.');
      setReverseTarget(null);
      setReverseReason('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تنفيذ الحركة العكسية.');
    }
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createExpense({
        teacherId: session.teacherId,
        title: expTitle,
        category: expCat,
        amountEgp: Number(expAmount) || 0,
      });
      setSuccessMsg('تم تسجيل المصروف بنجاح.');
      setExpTitle('');
      setExpAmount('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل المصروف.');
    }
  };

  const handleDailyClosure = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createDailyClosure({
        teacherId: session.teacherId,
        closureDate: new Date().toISOString().slice(0, 10),
        totalIncomeEgp: totalIncome,
        totalExpensesEgp: totalExpenses,
        notes: 'تسوية يومية من لوحة المركز',
      });
      setSuccessMsg('تم حفظ التسوية اليومية بنجاح.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ التسوية اليومية.');
    }
  };

  const handleCreateExam = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const check = validateExamCreation({
      title: examTitle,
      examType,
      maxScore: Number(examMaxScore) || 0,
    });
    if (check.valid === false) {
      setErrorMsg(check.reason);
      return;
    }
    if (!examGroupId) {
      setErrorMsg('يرجى اختيار المجموعة التي سيُعقد لها الامتحان.');
      return;
    }
    try {
      await rpcCreateExamWithLimit({
        teacherId: session.teacherId,
        groupId: examGroupId || null,
        title: examTitle,
        examType,
        maxScore: Number(examMaxScore),
      });
      setSuccessMsg('تم إنشاء الامتحان بنجاح.');
      setExamTitle('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء الامتحان.');
    }
  };

  const handleRecordScore = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!scoreExamId || !scoreStudentId) {
      setErrorMsg('يرجى اختيار الامتحان والطالب.');
      return;
    }
    try {
      await recordExamScore({
        teacherId: session.teacherId,
        examId: scoreExamId,
        studentId: scoreStudentId,
        score: Number(scoreValue) || 0,
      });
      setSuccessMsg('تم رصد الدرجة بنجاح.');
      setScoreValue('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر رصد الدرجة.');
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!inviteStudentId) {
      setErrorMsg('يرجى اختيار الطالب الذي ستُربط به دعوة ولي الأمر.');
      return;
    }
    try {
      const { inviteCode } = await createPortalInvite({
        role: inviteTargetRole,
        teacherId: session.teacherId,
        studentId: inviteStudentId || null,
      });
      setSuccessMsg(`تم إصدار كود الدعوة بنجاح: ${inviteCode}`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إصدار الدعوة.');
    }
  };

  const allNavItems: Array<NavItem & { perm?: PermissionKey }> = [
    { id: 'overview', label: 'نظرة عامة', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: 'الطلاب', icon: <Users className="w-4 h-4" />, perm: 'can_manage_students' },
    { id: 'groups', label: 'المجموعات', icon: <BookOpen className="w-4 h-4" />, perm: 'can_manage_groups' },
    { id: 'attendance', label: 'الحضور', icon: <CalendarCheck className="w-4 h-4" />, perm: 'can_record_attendance' },
    { id: 'finance', label: 'المالية', icon: <CreditCard className="w-4 h-4" />, perm: 'can_manage_finance' },
    { id: 'exams', label: 'الامتحانات', icon: <FileText className="w-4 h-4" />, perm: 'can_manage_exams' },
    { id: 'portal', label: 'الدعوات والتواصل', icon: <Mail className="w-4 h-4" />, perm: 'can_manage_comms' },
  ];

  const navItems = allNavItems.filter((item) => !item.perm || can(item.perm));

  const totalIncome = payments.reduce((s, p) => s + Number(p.amount_egp ?? p.amount ?? 0), 0);
  const totalExpenses = expenses.reduce((s, x) => s + Number(x.amount_egp ?? x.amount ?? 0), 0);
  const activeSub = subscriptions[0] ?? null;
  const activePlan = activeSub?.plans ?? null;
  const effectiveQuotas = resolveEffectiveTeacherQuotas({
    plan: activePlan,
    subscription: activeSub,
    teacher: session.teacher,
  });

  if (!session.canAccessWorkspace) {
    return null;
  }

  const filteredStudents = students.filter((st) => {
    if (!studentQuery.trim()) return true;
    const q = studentQuery.trim().toLowerCase();
    return (
      (st.full_name || st.name || '').toLowerCase().includes(q) ||
      (st.student_code || st.code || '').toLowerCase().includes(q)
    );
  });

  const qrStudentToken = qrStudent
    ? qrTokens.find((t) => t.student_id === qrStudent.id && t.is_active !== false)?.token ?? null
    : null;

  return (
    <AppShell
      role={role}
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
            className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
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

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">إجمالي الطلاب</div>
                <div className="text-2xl font-extrabold text-[#041538] tabular-nums mt-1">
                  {students.length}
                  {effectiveQuotas.maxStudents ? ` / ${effectiveQuotas.maxStudents}` : ''}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">المجموعات</div>
                <div className="text-2xl font-extrabold text-[#041538] tabular-nums mt-1">
                  {groups.length}
                  {effectiveQuotas.maxGroups ? ` / ${effectiveQuotas.maxGroups}` : ''}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">صافي المتحصلات</div>
                <div className="text-2xl font-extrabold text-[#0240A8] font-mono-num mt-1">
                  {formatEgp(totalIncome - totalExpenses)}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">الامتحانات المسجلة</div>
                <div className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">
                  {exams.length}
                  {effectiveQuotas.maxExamsPerMonth
                    ? ` / ${effectiveQuotas.maxExamsPerMonth} شهرياً`
                    : ''}
                </div>
              </div>
            </div>

            {role === 'assistant' && (
              <div className="glass-panel rounded-2xl p-5 text-xs sm:text-sm text-slate-700">
                أنت مسجل بصفة <span className="font-bold">مساعد مدرس</span>. تظهر لك الأقسام المصرح بها فقط من جدول صلاحيات المساعدين (<span className="font-mono-num">assistant_permissions</span>).
              </div>
            )}
          </div>
        )}

        {/* STUDENTS */}
        {activeTab === 'students' && can('can_manage_students') && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="ابحث بالاسم أو كود الطالب..."
                aria-label="بحث عن طالب"
                className="min-h-[44px] w-full sm:w-72 px-3.5 rounded-xl border border-slate-300 bg-white text-sm"
              />
              <button
                type="button"
                onClick={() => setShowStudentForm((v) => !v)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{showStudentForm ? 'إلغاء' : 'إضافة طالب'}</span>
              </button>
            </div>

            {showStudentForm && (
              <form
                onSubmit={handleCreateStudent}
                className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                <div className="space-y-1">
                  <label htmlFor="stu-name" className="text-xs font-bold text-slate-700">
                    اسم الطالب
                  </label>
                  <input
                    id="stu-name"
                    type="text"
                    value={stuName}
                    onChange={(e) => setStuName(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="stu-code" className="text-xs font-bold text-slate-700">
                    كود الطالب
                  </label>
                  <input
                    id="stu-code"
                    type="text"
                    dir="ltr"
                    value={stuCode}
                    onChange={(e) => setStuCode(e.target.value)}
                    required
                    placeholder="STD-1001"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-left"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="stu-grade" className="text-xs font-bold text-slate-700">
                    الصف الدراسي
                  </label>
                  <input
                    id="stu-grade"
                    type="text"
                    value={stuGrade}
                    onChange={(e) => setStuGrade(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="stu-phone" className="text-xs font-bold text-slate-700">
                    هاتف الطالب
                  </label>
                  <input
                    id="stu-phone"
                    type="tel"
                    dir="ltr"
                    value={stuPhone}
                    onChange={(e) => setStuPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-left"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="stu-gphone" className="text-xs font-bold text-slate-700">
                    هاتف ولي الأمر
                  </label>
                  <input
                    id="stu-gphone"
                    type="tel"
                    dir="ltr"
                    value={stuGuardianPhone}
                    onChange={(e) => setStuGuardianPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-left"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold transition-colors"
                  >
                    حفظ الطالب
                  </button>
                </div>
              </form>
            )}

            <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
              {filteredStudents.length === 0 ? (
                <p className="text-sm text-slate-600 text-center py-6">
                  لا يوجد طلاب مطابقون للعرض حالياً.
                </p>
              ) : (
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">الكود</th>
                      <th className="py-2.5 px-3">الاسم</th>
                      <th className="py-2.5 px-3">الصف</th>
                      <th className="py-2.5 px-3">الرصيد</th>
                      <th className="py-2.5 px-3">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((st) => {
                      const debt = studentDebtMap.get(st.id) || 0;
                      return (
                        <tr key={st.id}>
                          <td className="py-2.5 px-3 font-mono-num font-bold">
                            {st.student_code || st.code || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-bold">
                            {st.full_name || st.name}
                          </td>
                          <td className="py-2.5 px-3">{st.grade || '—'}</td>
                          <td className="py-2.5 px-3 font-mono-num">{formatEgp(debt)}</td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPrintStudent(st)}
                                className="min-h-[38px] px-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>البطاقة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setQrStudent(st)}
                                className="min-h-[38px] px-3 rounded-lg border border-sky-300 hover:bg-sky-50 text-xs font-bold text-[#0240A8] inline-flex items-center gap-1.5"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>QR الحضور</span>
                              </button>
                            </div>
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

        {/* GROUPS */}
        {activeTab === 'groups' && can('can_manage_groups') && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-[#041538]">المجموعات والحصص</h2>
              <button
                type="button"
                onClick={() => setShowGroupForm((v) => !v)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{showGroupForm ? 'إلغاء' : 'إضافة مجموعة'}</span>
              </button>
            </div>

            {showGroupForm && (
              <form
                onSubmit={handleCreateGroup}
                className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end"
              >
                <div className="space-y-1">
                  <label htmlFor="grp-name" className="text-xs font-bold text-slate-700">
                    اسم المجموعة
                  </label>
                  <input
                    id="grp-name"
                    type="text"
                    value={grpName}
                    onChange={(e) => setGrpName(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="grp-subj" className="text-xs font-bold text-slate-700">
                    المادة
                  </label>
                  <input
                    id="grp-subj"
                    type="text"
                    value={grpSubject}
                    onChange={(e) => setGrpSubject(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold transition-colors"
                >
                  حفظ المجموعة
                </button>
              </form>
            )}

            <form
              onSubmit={handleCreateSession}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="ses-grp" className="text-xs font-bold text-slate-700">
                  المجموعة
                </label>
                <select
                  id="ses-grp"
                  value={sessionGroupId}
                  onChange={(e) => setSessionGroupId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر المجموعة...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="ses-date" className="text-xs font-bold text-slate-700">
                  تاريخ الحصة
                </label>
                <input
                  id="ses-date"
                  type="date"
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ses-start" className="text-xs font-bold text-slate-700">
                  من الساعة
                </label>
                <input
                  id="ses-start"
                  type="time"
                  required
                  value={sessionStart}
                  onChange={(e) => setSessionStart(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ses-end" className="text-xs font-bold text-slate-700">
                  إلى الساعة
                </label>
                <input
                  id="ses-end"
                  type="time"
                  required
                  value={sessionEnd}
                  onChange={(e) => setSessionEnd(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold"
              >
                فتح حصة جديدة
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="glass-panel rounded-2xl p-5 space-y-3">
                <h3 className="text-base font-bold text-[#041538]">قائمة المجموعات ({groups.length})</h3>
                {groups.length === 0 ? (
                  <p className="text-xs text-slate-500">لا توجد مجموعات مضافة بعد.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 text-sm">
                    {groups.map((g) => (
                      <li key={g.id} className="py-2.5 flex justify-between">
                        <span className="font-bold">{g.name}</span>
                        <span className="font-mono-num text-[#0240A8]">
                          {g.grade || g.subject || '—'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="glass-panel rounded-2xl p-5 space-y-3">
                <h3 className="text-base font-bold text-[#041538]">أحدث الحصص ({sessions.length})</h3>
                {sessions.length === 0 ? (
                  <p className="text-xs text-slate-500">لا توجد حصص مسجلة بعد.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 text-sm">
                    {sessions.map((s) => (
                      <li key={s.id} className="py-2.5 flex justify-between">
                        <span>{(s.start_time || '').slice(0, 5) || 'حصة دراسية'}</span>
                        <span className="text-xs text-slate-500 font-mono-num">
                          {s.session_date || '—'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ATTENDANCE */}
        {activeTab === 'attendance' && can('can_record_attendance') && (
          <div className="space-y-5">
            <div className="glass-panel rounded-2xl p-4 text-xs sm:text-sm text-[#041538] bg-sky-50/80 border border-sky-200">
              قاعدة الحضور المعتمدة: تسجيل حضور الطالب متاح دائماً ولا يُمنع بسبب أي مديونية مالية مستحقة.
            </div>

            <form
              onSubmit={handleRecordAttendance}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="att-stu" className="text-xs font-bold text-slate-700">
                  الطالب
                </label>
                <select
                  id="att-stu"
                  value={attStudentId}
                  onChange={(e) => setAttStudentId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر الطالب...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.name} ({s.student_code || s.code || ''})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="att-grp" className="text-xs font-bold text-slate-700">
                  المجموعة
                </label>
                <select
                  id="att-grp"
                  value={attGroupId}
                  onChange={(e) => setAttGroupId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختياري...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="att-ses" className="text-xs font-bold text-slate-700">
                  الحصة
                </label>
                <select
                  id="att-ses"
                  value={attSessionId}
                  onChange={(e) => setAttSessionId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر الحصة...</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.session_date} — {(s.start_time || '').slice(0, 5) || 'حصة'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="att-st" className="text-xs font-bold text-slate-700">
                  الحالة
                </label>
                <select
                  id="att-st"
                  value={attStatus}
                  onChange={(e) =>
                    setAttStatus(e.target.value as 'present' | 'late' | 'absent')
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="present">حاضر</option>
                  <option value="late">متأخر</option>
                  <option value="absent">غائب</option>
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold transition-colors"
              >
                تسجيل الحضور
              </button>
            </form>

            <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
              <h3 className="text-base font-bold text-[#041538] mb-3">
                سجل الحضور الأخير ({attendance.length})
              </h3>
              {attendance.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد قيود حضور مسجلة حتى الآن.</p>
              ) : (
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 px-3">معرف الطالب</th>
                      <th className="py-2 px-3">الحالة</th>
                      <th className="py-2 px-3">التوقيت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendance.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 px-3 font-mono-num">{a.student_id.slice(0, 8)}</td>
                        <td className="py-2.5 px-3 font-bold">{a.status || 'present'}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {a.recorded_at || a.created_at
                            ? new Date(a.recorded_at || a.created_at || '').toLocaleString('ar-EG')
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

        {/* FINANCE */}
        {activeTab === 'finance' && can('can_manage_finance') && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">إجمالي المقبوضات</div>
                <div className="text-xl font-extrabold text-[#0240A8] font-mono-num mt-1">
                  {formatEgp(totalIncome)}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">إجمالي المصروفات</div>
                <div className="text-xl font-extrabold text-red-700 font-mono-num mt-1">
                  {formatEgp(totalExpenses)}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">صافي الخزينة</div>
                  <div className="text-xl font-extrabold text-[#041538] font-mono-num mt-1">
                    {formatEgp(totalIncome - totalExpenses)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDailyClosure}
                  className="min-h-[42px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0"
                >
                  إقفال اليومية
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Student Charge & Payment */}
              <div className="glass-panel rounded-2xl p-5 space-y-5">
                <h3 className="text-base font-bold text-[#041538]">حسابات الطلاب</h3>
                <div className="space-y-1">
                  <label htmlFor="fin-stu" className="text-xs font-bold text-slate-700">
                    اختر الطالب
                  </label>
                  <select
                    id="fin-stu"
                    value={finStudentId}
                    onChange={(e) => setFinStudentId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="">اختر الطالب...</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name || s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <form onSubmit={handleAddCharge} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={chargeTitle}
                    onChange={(e) => setChargeTitle(e.target.value)}
                    placeholder="بند الرسوم (مثل: شهر أكتوبر)"
                    required
                    className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                  <input
                    type="number"
                    min="1"
                    value={chargeAmount}
                    onChange={(e) => setChargeAmount(e.target.value)}
                    placeholder="المبلغ"
                    required
                    className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl border border-[#0240A8] text-[#0240A8] hover:bg-sky-50 text-xs font-bold transition-colors"
                  >
                    إضافة رسوم مستحقة
                  </button>
                </form>

                <form onSubmit={handleAddPayment} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="number"
                    min="1"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="المبلغ المدفوع"
                    required
                    className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="cash">نقدي</option>
                    <option value="vodafone_cash">فودافون كاش</option>
                    <option value="instapay">إنستاباي</option>
                    <option value="bank_transfer">تحويل بنكي</option>
                  </select>
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-xs font-bold transition-colors"
                  >
                    تحصيل دفعة
                  </button>
                </form>
              </div>

              {/* Expenses */}
              <div className="glass-panel rounded-2xl p-5 space-y-4">
                <h3 className="text-base font-bold text-[#041538]">مصروفات السنتر</h3>
                <form onSubmit={handleAddExpense} className="space-y-3">
                  <input
                    type="text"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="بيان المصروف"
                    required
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={expCat}
                      onChange={(e) => setExpCat(e.target.value)}
                      placeholder="التصنيف"
                      required
                      className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                    <input
                      type="number"
                      min="1"
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="المبلغ"
                      required
                      className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-bold"
                  >
                    تسجيل المصروف
                  </button>
                </form>

                <div className="pt-2 border-t border-slate-200 text-xs text-slate-600">
                  التسويات اليومية المسجلة: {dailyClosures.length}
                </div>
              </div>
            </div>

            {/* Payments Ledger with Atomic Reversal ONLY (no delete) */}
            <div className="glass-panel rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h3 className="text-base font-bold text-[#041538]">
                سجل المدفوعات التاريخي (التصحيح بالحركة العكسية فقط)
              </h3>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد مدفوعات مسجلة حتى الآن.</p>
              ) : (
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 px-3">المبلغ</th>
                      <th className="py-2 px-3">الوسيلة</th>
                      <th className="py-2 px-3">الحالة</th>
                      <th className="py-2 px-3">تصحيح</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-3 font-mono-num font-bold">
                          {formatEgp(p.amount_egp ?? p.amount)}
                        </td>
                        <td className="py-2.5 px-3">{p.payment_method || 'cash'}</td>
                        <td className="py-2.5 px-3">
                          {p.is_reversal ? `حركة عكسية: ${p.reversal_reason || ''}` : 'دفعة أصلية'}
                        </td>
                        <td className="py-2.5 px-3">
                          {!p.is_reversal && (
                            <button
                              type="button"
                              onClick={() => setReverseTarget(p)}
                              className="min-h-[38px] px-3 rounded-lg border border-amber-400 text-amber-800 hover:bg-amber-50 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>حركة عكسية</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* EXAMS: STRICTLY mcq & essay ONLY */}
        {activeTab === 'exams' && can('can_manage_exams') && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateExam}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="ex-title" className="text-xs font-bold text-slate-700">
                  عنوان الامتحان
                </label>
                <input
                  id="ex-title"
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ex-type" className="text-xs font-bold text-slate-700">
                  نوع الامتحان (حصراً mcq أو essay)
                </label>
                <select
                  id="ex-type"
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as ExamType)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  {ALLOWED_EXAM_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {EXAM_TYPE_LABELS_AR[t]} ({t})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="ex-max" className="text-xs font-bold text-slate-700">
                  الدرجة النهائية
                </label>
                <input
                  id="ex-max"
                  type="number"
                  min="1"
                  value={examMaxScore}
                  onChange={(e) => setExamMaxScore(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ex-grp" className="text-xs font-bold text-slate-700">
                  المجموعة
                </label>
                <select
                  id="ex-grp"
                  value={examGroupId}
                  onChange={(e) => setExamGroupId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر المجموعة...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold transition-colors"
              >
                إنشاء امتحان
              </button>
            </form>

            <form
              onSubmit={handleRecordScore}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
            >
              <select
                aria-label="اختر الامتحان"
                value={scoreExamId}
                onChange={(e) => setScoreExamId(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
              >
                <option value="">اختر الامتحان...</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({EXAM_TYPE_LABELS_AR[ex.exam_type] || ex.exam_type})
                  </option>
                ))}
              </select>
              <select
                aria-label="اختر الطالب لرصد الدرجة"
                value={scoreStudentId}
                onChange={(e) => setScoreStudentId(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
              >
                <option value="">اختر الطالب...</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name || st.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                step="0.5"
                value={scoreValue}
                onChange={(e) => setScoreValue(e.target.value)}
                placeholder="الدرجة"
                required
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold"
              >
                رصد الدرجة
              </button>
            </form>

            <div className="glass-panel rounded-2xl p-5 space-y-3">
              <h3 className="text-base font-bold text-[#041538]">
                الامتحانات ({exams.length}) · الدرجات المرصودة ({examScores.length})
              </h3>
              {exams.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد امتحانات مسجلة بعد.</p>
              ) : (
                <ul className="divide-y divide-slate-200 text-sm">
                  {exams.map((ex) => (
                    <li key={ex.id} className="py-2.5 flex justify-between">
                      <span className="font-bold">{ex.title}</span>
                      <span className="text-xs text-slate-600">
                        {EXAM_TYPE_LABELS_AR[ex.exam_type] || ex.exam_type} · من {ex.max_score ?? '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* PORTAL INVITES & COMMS */}
        {activeTab === 'portal' && can('can_manage_comms') && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateInvite}
              className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <div className="space-y-1">
                <label htmlFor="c-inv-role" className="text-xs font-bold text-slate-700">
                  نوع الدعوة
                </label>
                <select
                  id="c-inv-role"
                  value={inviteTargetRole}
                  onChange={(e) => setInviteTargetRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="guardian">ولي أمر</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="c-inv-stu" className="text-xs font-bold text-slate-700">
                  الطالب المرتبط بولي الأمر
                </label>
                <select
                  id="c-inv-stu"
                  value={inviteStudentId}
                  onChange={(e) => setInviteStudentId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">اختر الطالب...</option>
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name || st.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] text-white text-sm font-bold transition-colors"
              >
                إصدار كود دعوة
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="glass-panel rounded-2xl p-5 space-y-2">
                <h3 className="text-base font-bold text-[#041538]">الدعوات ({invites.length})</h3>
                {invites.length === 0 ? (
                  <p className="text-xs text-slate-500">لا توجد دعوات صادرة.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 text-xs">
                    {invites.map((inv) => (
                      <li key={inv.id} className="py-2 flex justify-between">
                        <span className="font-mono-num font-bold">
                          {inv.invite_code || inv.token}
                        </span>
                        <span>{inv.redeemed_at ? 'مستخدم' : 'نشط'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="glass-panel rounded-2xl p-5 space-y-2">
                <h3 className="text-base font-bold text-[#041538]">
                  روابط أولياء الأمور ({guardianLinks.length}) · قوالب الرسائل ({messageTemplates.length})
                </h3>
                <p className="text-xs text-slate-600">
                  يتم ربط أولياء الأمور بالطلاب عبر دعوات البوابة وسياسات الموافقة المسبقة.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Printable Student Card Modal (Strictly 3 Fields) */}
      {printStudent && (
        <PrintableStudentCard
          studentName={printStudent.full_name || printStudent.name || '—'}
          studentCode={printStudent.student_code || printStudent.code || '—'}
          teacherDisplayName={session.teacherDisplayName}
          onClose={() => setPrintStudent(null)}
        />
      )}

      {/* In-App Student QR Attendance Token Modal */}
      {qrStudent && (
        <QrTokenModal
          studentName={qrStudent.full_name || qrStudent.name || '—'}
          tokenValue={qrStudentToken}
          onRegenerate={async () => {
            await generateStudentQrToken(qrStudent.id, session.teacherId);
            await loadData();
          }}
          onClose={() => setQrStudent(null)}
        />
      )}

      {/* Atomic Payment Reversal Dialog */}
      {reverseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rev-title"
        >
          <form
            onSubmit={handleReversePayment}
            className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4 bg-white"
          >
            <h2 id="rev-title" className="text-base font-extrabold text-[#041538]">
              تنفيذ حركة عكسية موثقة
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              تُحفظ الدفعة الأصلية بقيمة{' '}
              <span className="font-mono-num font-bold">
                {formatEgp(reverseTarget.amount_egp ?? reverseTarget.amount)}
              </span>{' '}
              في السجل التاريخي ويُنشأ قيد عكسي موثق بالسبب.
            </p>
            <div className="space-y-1">
              <label htmlFor="rev-reason" className="text-xs font-bold text-slate-700">
                سبب الحركة العكسية (إلزامي)
              </label>
              <input
                id="rev-reason"
                type="text"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                required
                placeholder="مثال: تكرار قيد الدفعة بالخطأ"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setReverseTarget(null);
                  setReverseReason('');
                }}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold"
              >
                تأكيد الحركة العكسية
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
