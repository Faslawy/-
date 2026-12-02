import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CalendarCheck, CreditCard, FileText, Users } from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import { fetchGuardianPortalData } from '../lib/supabaseService';
import { formatEgp } from '../lib/faslawyRules';
import type {
  AttendanceRow,
  AuthSessionContext,
  ExamScoreRow,
  NotificationRow,
  PaymentRow,
  StudentChargeRow,
  StudentRow,
} from '../lib/types';

interface GuardianPortalViewProps {
  session: AuthSessionContext;
  isOnline: boolean;
  onSignOut: () => Promise<void>;
}

export function GuardianPortalView({
  session,
  isOnline,
  onSignOut,
}: GuardianPortalViewProps) {
  const [activeTab, setActiveTab] = useState('students');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [charges, setCharges] = useState<StudentChargeRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [scores, setScores] = useState<ExamScoreRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchGuardianPortalData();
      setStudents(data.students);
      setAttendance(data.attendance);
      setCharges(data.charges);
      setPayments(data.payments);
      setScores(data.scores);
      setNotifications(data.notifications);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات ولي الأمر.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const navItems: NavItem[] = [
    { id: 'students', label: 'الأبناء', icon: <Users className="w-4 h-4" /> },
    { id: 'attendance', label: 'الحضور', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'finance', label: 'المالية', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'exams', label: 'الدرجات', icon: <FileText className="w-4 h-4" /> },
  ];

  const totalCharges = charges.reduce((s, c) => s + Number(c.amount_egp ?? c.amount ?? 0), 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount_egp ?? p.amount ?? 0), 0);

  return (
    <AppShell
      role="guardian"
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
          <div role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {activeTab === 'students' && (
          <div className="space-y-5">
            <h2 className="text-lg font-extrabold text-[#042922]">
              الطلاب المرتبطون بحساب ولي الأمر ({students.length})
            </h2>
            {students.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-600">
                لا يوجد طلاب مرتبطون بهذا الحساب حتى الآن.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {students.map((st) => (
                  <div key={st.id} className="glass-panel rounded-2xl p-5 space-y-2">
                    <div className="text-base font-extrabold text-[#042922]">
                      {st.full_name || st.name}
                    </div>
                    <div className="text-xs text-slate-600 font-mono-num">
                      الكود: {st.student_code || st.code || '—'} · الصف: {st.grade || '—'}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="glass-panel rounded-2xl p-5 space-y-2">
              <h3 className="text-base font-bold text-[#042922]">الإشعارات</h3>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد إشعارات جديدة.</p>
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
            <h2 className="text-base font-extrabold text-[#042922]">متابعة الحضور</h2>
            {attendance.length === 0 ? (
              <p className="text-sm text-slate-600">لا توجد سجلات حضور مسجلة بعد.</p>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {attendance.map((a) => (
                  <li key={a.id} className="py-2.5 flex justify-between">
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
            <h2 className="text-base font-extrabold text-[#042922]">الملخص المالي للأبناء</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">المستحقات</div>
                <div className="text-lg font-extrabold font-mono-num">{formatEgp(totalCharges)}</div>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-xs text-emerald-800">المدفوع</div>
                <div className="text-lg font-extrabold font-mono-num text-emerald-900">
                  {formatEgp(totalPaid)}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-xs text-amber-800">المتبقي</div>
                <div className="text-lg font-extrabold font-mono-num text-amber-900">
                  {formatEgp(totalCharges - totalPaid)}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'exams' && (
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-extrabold text-[#042922]">درجات الامتحانات</h2>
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
    </AppShell>
  );
}
