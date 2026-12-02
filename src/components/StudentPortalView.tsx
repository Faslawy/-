import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  CreditCard,
  FileText,
  QrCode,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import { QrTokenModal } from './QrTokenModal';
import { fetchStudentPortalData } from '../lib/supabaseService';
import { EXAM_TYPE_LABELS_AR, formatEgp } from '../lib/faslawyRules';
import type {
  AttendanceRow,
  AuthSessionContext,
  ExamScoreRow,
  GroupRow,
  NotificationRow,
  PaymentRow,
  StudentChargeRow,
  StudentQrTokenRow,
  StudentRow,
} from '../lib/types';

interface StudentPortalViewProps {
  session: AuthSessionContext;
  isOnline: boolean;
  onSignOut: () => Promise<void>;
}

export function StudentPortalView({
  session,
  isOnline,
  onSignOut,
}: StudentPortalViewProps) {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const [student, setStudent] = useState<StudentRow | null>(null);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [charges, setCharges] = useState<StudentChargeRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [scores, setScores] = useState<ExamScoreRow[]>([]);
  const [qrTokens, setQrTokens] = useState<StudentQrTokenRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchStudentPortalData();
      setStudent(data.student);
      setGroups(data.groups);
      setAttendance(data.attendance);
      setCharges(data.charges);
      setPayments(data.payments);
      setScores(data.scores);
      setQrTokens(data.qrTokens);
      setNotifications(data.notifications);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات الطالب.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const navItems: NavItem[] = [
    { id: 'overview', label: 'ملفي', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'attendance', label: 'الحضور', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'finance', label: 'المصروفات', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'exams', label: 'الدرجات', icon: <FileText className="w-4 h-4" /> },
  ];

  const totalCharges = charges.reduce((s, c) => s + Number(c.amount_egp ?? c.amount ?? 0), 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount_egp ?? p.amount ?? 0), 0);
  const studentName = student?.full_name || student?.name || session.teacherDisplayName;
  const studentCode = student?.student_code || student?.code || '—';

  return (
    <AppShell
      role="student"
      displayName={studentName}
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
          <div role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="space-y-5">
            <div className="glass-dark rounded-3xl p-6 text-white flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-emerald-200/80">ملف الطالب</div>
                <h2 className="text-xl font-extrabold mt-1">{studentName}</h2>
                <div className="text-xs text-amber-300 font-mono-num mt-1">
                  الكود: {studentCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQr(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-bold inline-flex items-center gap-2"
              >
                <QrCode className="w-4 h-4" />
                <span>رمز الحضور الرقمي</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">المجموعات المسجل بها</div>
                <div className="text-2xl font-extrabold text-[#042922] tabular-nums mt-1">
                  {groups.length}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">مرات الحضور المسجلة</div>
                <div className="text-2xl font-extrabold text-emerald-800 tabular-nums mt-1">
                  {attendance.length}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="text-xs text-slate-500">الرصيد المتبقي</div>
                <div className="text-2xl font-extrabold text-amber-700 font-mono-num mt-1">
                  {formatEgp(totalCharges - totalPaid)}
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5 space-y-2">
              <h3 className="text-base font-bold text-[#042922]">الإشعارات</h3>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد إشعارات حالياً.</p>
              ) : (
                <ul className="divide-y divide-slate-200 text-sm">
                  {notifications.map((n) => (
                    <li key={n.id} className="py-2">{n.title || n.body}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'attendance' && (
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-extrabold text-[#042922]">سجل الحضور الخاص بي</h2>
            {attendance.length === 0 ? (
              <p className="text-sm text-slate-600">لا توجد سجلات حضور مسجلة حتى الآن.</p>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {attendance.map((a) => (
                  <li key={a.id} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="font-bold">{a.status || 'حاضر'}</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {a.recorded_at || a.created_at
                        ? new Date(a.recorded_at || a.created_at || '').toLocaleString('ar-EG')
                        : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'finance' && (
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-extrabold text-[#042922]">المستحقات والمدفوعات</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">إجمالي الرسوم</div>
                <div className="text-lg font-extrabold font-mono-num mt-1">{formatEgp(totalCharges)}</div>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-xs text-emerald-800">إجمالي المدفوع</div>
                <div className="text-lg font-extrabold font-mono-num text-emerald-900 mt-1">
                  {formatEgp(totalPaid)}
                </div>
              </div>
            </div>
            {payments.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد دفعات مالية مسجلة حتى الآن.</p>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="py-2.5 flex justify-between">
                    <span>{p.is_reversal ? `حركة عكسية (${p.reversal_reason || ''})` : 'دفعة مسددة'}</span>
                    <span className="font-mono-num font-bold">
                      {formatEgp(p.amount_egp ?? p.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'exams' && (
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-extrabold text-[#042922]">
              نتائج الامتحانات ({EXAM_TYPE_LABELS_AR.mcq} / {EXAM_TYPE_LABELS_AR.essay})
            </h2>
            {scores.length === 0 ? (
              <p className="text-sm text-slate-600">لا توجد درجات مرصودة حتى الآن.</p>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {scores.map((s) => (
                  <li key={s.id} className="py-2.5 flex justify-between">
                    <span>{s.notes || 'امتحان'}</span>
                    <span className="font-mono-num font-bold text-emerald-800">{s.score}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {showQr && (
        <QrTokenModal
          studentName={studentName}
          tokenValue={qrTokens[0]?.token ?? null}
          onClose={() => setShowQr(false)}
        />
      )}
    </AppShell>
  );
}
