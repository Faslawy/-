import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, LogOut } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { rpcRedeemPortalInvite } from '../lib/supabaseService';

interface InviteOnboardingViewProps {
  email: string;
  onRedeemed: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function InviteOnboardingView({
  email,
  onRedeemed,
  onSignOut,
}: InviteOnboardingViewProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      await rpcRedeemPortalInvite(inviteCode);
      setSuccessMsg('تم تفعيل الدعوة وربط الحساب بنجاح.');
      await onRedeemed();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر استرداد كود الدعوة.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="glass-panel rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-6 bg-white/90">
        <div className="flex items-center justify-between">
          <BrandMark size="sm" showText />
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>خروج</span>
          </button>
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-[#041538]">تفعيل دور الحساب في فصلاوي</h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            تم تسجيل الدخول بالحساب{' '}
            <span className="font-mono-num font-semibold text-slate-800">{email}</span> بنجاح، لكنه غير مرتبط بدور مفعّل حتى الآن (مثل حساب مدرس أو مساعد أو طالب أو ولي أمر).
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            لتفعيل الحساب فوراً: أدخل كود الدعوة الخاص بك أدناه، أو اطلب من مالك المنصة تعيين دورك (مثل <span className="font-mono-num font-semibold">teacher_admin</span>) لحسابك.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-[#0240A8] text-xs sm:text-sm flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0A66FF]" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="invite-code" className="block text-xs font-bold text-slate-700">
              كود الدعوة
            </label>
            <input
              id="invite-code"
              type="text"
              dir="ltr"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="FSW-XXXX-0000"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-left focus:outline-none focus:ring-2 focus:ring-[#0A66FF]"
              required
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0240A8] hover:bg-[#0A66FF] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <KeyRound className="w-4 h-4" />
            <span>{busy ? 'جاري التفعيل...' : 'استرداد كود الدعوة'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
