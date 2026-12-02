import { Ban, Clock3, LogOut, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { TEACHER_STATUS_LABELS_AR, type TeacherApprovalStatus } from '../lib/faslawyRules';

interface TeacherStatusGateViewProps {
  status: TeacherApprovalStatus;
  displayName: string;
  centerName?: string | null;
  email: string;
  rejectionReason?: string | null;
  isAssistant?: boolean;
  refreshing?: boolean;
  onRefresh: () => void;
  onSignOut: () => Promise<void>;
}

export function TeacherStatusGateView({
  status,
  displayName,
  centerName,
  email,
  rejectionReason,
  isAssistant = false,
  refreshing = false,
  onRefresh,
  onSignOut,
}: TeacherStatusGateViewProps) {
  const isPending = status === 'pending';
  const isRejected = status === 'rejected';
  const isSuspended = status === 'suspended';

  const title = isAssistant
    ? 'حساب المساعد غير مفعّل حالياً'
    : isPending
    ? 'تم استلام طلبك، انتظر موافقة مالك فصلاوي'
    : isRejected
    ? 'لم يتم اعتماد طلب الانضمام'
    : isSuspended
    ? 'تم إيقاف الحساب مؤقتاً'
    : 'تم إنهاء صلاحية الوصول للحساب';

  const description = isAssistant
    ? 'لا يمكن الدخول إلى لوحة التحكم حالياً لأن حساب المساعد أو حساب المدرس المرتبط به موقوف أو بانتظار المراجعة.'
    : isPending
    ? 'حسابك مسجل بنجاح في قائمة المراجعة. لا يمكن دخول لوحة تحكم المدرس أو إدارة الطلاب والمجموعات إلا بعد موافقة مالك منصة فصلاوي.'
    : isRejected
    ? 'تمت مراجعة طلب انضمام المدرس ولم تتم الموافقة عليه من قِبل مالك المنصة.'
    : isSuspended
    ? 'تم تعليق صلاحية الدخول لهذا المركز مؤقتاً من قِبل مالك المنصة. يمكنك التواصل مع إدارة فصلاوي لمراجعة الحالة.'
    : 'تم إنهاء صلاحية الوصول لهذا الحساب من قِبل مالك المنصة ولا يمكن استخدام لوحة التحكم.';

  const Icon = isPending ? Clock3 : isRejected ? XCircle : isSuspended ? Ban : ShieldAlert;
  const iconWrapClass = isPending
    ? 'bg-sky-500/20 border-sky-300/40 text-sky-200'
    : isSuspended
    ? 'bg-amber-500/20 border-amber-300/40 text-amber-200'
    : 'bg-red-500/20 border-red-300/40 text-red-200';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[#020B1F] text-[#F4F9FF] relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -right-24 w-96 h-96 rounded-full bg-[#0A66FF]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-24 w-96 h-96 rounded-full bg-[#38BDF8]/15 blur-3xl"
      />

      <div className="ios-glass-modal rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-6 relative">
        <div className="flex items-center justify-between gap-3">
          <BrandMark size="sm" showText tone="light" />
          <span className="px-3 py-1 rounded-xl bg-white/10 border border-sky-200/20 text-xs font-bold text-sky-100">
            {TEACHER_STATUS_LABELS_AR[status]}
          </span>
        </div>

        <div className="flex flex-col items-center text-center space-y-4 pt-1">
          <div
            className={`w-16 h-16 rounded-2xl border flex items-center justify-center ${iconWrapClass}`}
          >
            <Icon className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">{title}</h1>
            <p className="text-xs sm:text-sm text-sky-100/80 leading-relaxed">{description}</p>
          </div>
        </div>

        {rejectionReason && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-500/15 border border-red-400/35 text-red-100 text-xs sm:text-sm leading-relaxed"
          >
            <span className="font-bold">ملاحظة مالك المنصة: </span>
            <span>{rejectionReason}</span>
          </div>
        )}

        <div className="rounded-2xl bg-[#06183D]/75 border border-sky-300/20 p-4 space-y-2 text-xs sm:text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sky-200/75">الاسم:</span>
            <span className="font-bold text-white">{displayName}</span>
          </div>
          {centerName && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-sky-200/75">المركز:</span>
              <span className="font-bold text-sky-100">{centerName}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sky-200/75">البريد الإلكتروني:</span>
            <span className="font-mono-num text-sky-100" dir="ltr">
              {email}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl ios-glass-btn-primary text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'جاري التحقق...' : 'تحديث حالة الطلب'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl ios-glass-btn-secondary text-sky-100 hover:text-white text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>
    </div>
  );
}
