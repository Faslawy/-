import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  Phone,
  Send,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import {
  resendSignupConfirmation,
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
} from '../lib/supabaseService';
import { validateStrongPassword } from '../lib/faslawyRules';

export type AuthModalMode = 'login' | 'signup';
type SignupAccountKind = 'teacher' | 'invite';

interface GlassAuthModalProps {
  open: boolean;
  mode: AuthModalMode;
  onChangeMode: (mode: AuthModalMode) => void;
  onClose: () => void;
  onAuthenticated: (session?: Session | null) => Promise<void>;
}

export function GlassAuthModal({
  open,
  mode,
  onChangeMode,
  onClose,
  onAuthenticated,
}: GlassAuthModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [signupKind, setSignupKind] = useState<SignupAccountKind>('teacher');
  const [centerName, setCenterName] = useState('');
  const [subject, setSubject] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const preserveNoticeOnModeChangeRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setSuccessMsg(null);
      setPendingConfirmEmail(null);
    }
  }, [open]);

  useEffect(() => {
    if (preserveNoticeOnModeChangeRef.current) {
      preserveNoticeOnModeChangeRef.current = false;
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [mode]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setErrorMsg('يرجى إدخال الاسم الظاهر.');
        return;
      }
      if (signupKind === 'teacher' && !centerName.trim()) {
        setErrorMsg('يرجى إدخال اسم المركز التعليمي أو السنتر.');
        return;
      }
      const pwCheck = validateStrongPassword(password);
      if (!pwCheck.valid) {
        setErrorMsg(pwCheck.errors.join(' '));
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const session = await signInWithEmail(email, password);
        setPendingConfirmEmail(null);
        await onAuthenticated(session);
        onClose();
      } else {
        const res = await signUpWithEmail(email, password, displayName, {
          registrationType: signupKind,
          centerName: signupKind === 'teacher' ? centerName : undefined,
          subject: signupKind === 'teacher' ? subject : undefined,
          phone: signupKind === 'teacher' ? phone : undefined,
        });

        if (res.needsEmailConfirmation) {
          preserveNoticeOnModeChangeRef.current = true;
          setPendingConfirmEmail(email.trim());
          setSuccessMsg(
            signupKind === 'teacher'
              ? 'تم استلام طلبك، انتظر موافقة مالك فصلاوي. ملاحظة: إعداد تأكيد البريد الإلكتروني ما زال مفعّلاً في خادم المصادقة حالياً، لذا يلزم تأكيد الرسالة المرسلة إلى بريدك قبل تسجيل الدخول ثم انتظار موافقة المالك.'
              : 'تم إنشاء الحساب بنجاح. راجع بريدك الإلكتروني واضغط رابط التفعيل ثم سجّل الدخول لإدخال كود الدعوة.'
          );
          onChangeMode('login');
        } else {
          setPendingConfirmEmail(null);
          await onAuthenticated(res.session);
          onClose();
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر إتمام تسجيل الدخول.';
      setErrorMsg(msg);
      if (msg.includes('تأكيد البريد')) {
        setPendingConfirmEmail(email.trim());
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = (pendingConfirmEmail || email).trim();
    if (!targetEmail) {
      setErrorMsg('اكتب بريدك الإلكتروني أولاً لإعادة إرسال رابط التفعيل.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setResendBusy(true);
    try {
      await resendSignupConfirmation(targetEmail);
      setSuccessMsg(`تمت إعادة إرسال رابط تفعيل الحساب إلى ${targetEmail}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إعادة إرسال رابط التفعيل.');
    } finally {
      setResendBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim()) {
      setErrorMsg('اكتب بريدك الإلكتروني أولاً ثم اضغط على استعادة كلمة المرور.');
      return;
    }
    setResetBusy(true);
    try {
      await sendPasswordReset(email);
      setSuccessMsg('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال رابط الاستعادة.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="glass-auth-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010614]/75 backdrop-blur-md overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="glass-auth-title"
        >
          <motion.div
            key="glass-auth-dialog"
            initial={{ opacity: 0, scale: 0.92, y: 12, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.95, y: 8, filter: 'blur(6px)' }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="ios-glass-modal rounded-3xl max-w-md w-full p-6 sm:p-8 text-[#F4F9FF] relative overflow-hidden my-auto max-h-[92vh] overflow-y-auto"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 inset-x-10 h-32 rounded-full bg-sky-400/20 blur-3xl"
            />

            <div className="relative space-y-5">
              <div className="flex items-center justify-between gap-3">
                <BrandMark size="sm" showText tone="light" />
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق نافذة الدخول"
                  className="min-h-[44px] min-w-[44px] rounded-2xl ios-glass-btn-secondary flex items-center justify-center text-sky-100 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <h2
                  id="glass-auth-title"
                  className="text-xl font-extrabold text-white whitespace-nowrap"
                >
                  {mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
                </h2>

                <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/5 border border-sky-200/15">
                  <button
                    type="button"
                    aria-pressed={mode === 'login'}
                    onClick={() => onChangeMode('login')}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors duration-100 whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-[#0A66FF] text-white shadow-md shadow-blue-600/30'
                        : 'text-sky-200/80 hover:text-white'
                    }`}
                  >
                    دخول
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'signup'}
                    onClick={() => onChangeMode('signup')}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors duration-100 whitespace-nowrap ${
                      mode === 'signup'
                        ? 'bg-[#0A66FF] text-white shadow-md shadow-blue-600/30'
                        : 'text-sky-200/80 hover:text-white'
                    }`}
                  >
                    حساب جديد
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl bg-red-500/20 border border-red-400/45 text-red-100 text-xs sm:text-sm space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                    <span>{errorMsg}</span>
                  </div>
                  {pendingConfirmEmail && (
                    <button
                      type="button"
                      disabled={resendBusy}
                      onClick={handleResendConfirmation}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{resendBusy ? 'جاري الإرسال...' : 'إعادة إرسال رابط التفعيل'}</span>
                    </button>
                  )}
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="p-3.5 rounded-2xl bg-sky-500/20 border border-sky-300/45 text-sky-100 text-xs sm:text-sm space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-sky-300" />
                    <span className="leading-relaxed">{successMsg}</span>
                  </div>
                  {pendingConfirmEmail && (
                    <button
                      type="button"
                      disabled={resendBusy}
                      onClick={handleResendConfirmation}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/35 text-sky-100 text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{resendBusy ? 'جاري الإرسال...' : 'إعادة إرسال رابط التفعيل'}</span>
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <>
                    <div className="space-y-1.5">
                      <span className="block text-xs font-bold text-sky-100">نوع التسجيل</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSignupKind('teacher')}
                          className={`min-h-[42px] px-3 py-2 rounded-2xl text-xs font-bold border transition-colors ${
                            signupKind === 'teacher'
                              ? 'bg-[#0A66FF] border-sky-300/50 text-white shadow-md shadow-blue-600/30'
                              : 'bg-white/5 border-sky-300/20 text-sky-200/80 hover:text-white'
                          }`}
                        >
                          حساب مدرس / مركز
                        </button>
                        <button
                          type="button"
                          onClick={() => setSignupKind('invite')}
                          className={`min-h-[42px] px-3 py-2 rounded-2xl text-xs font-bold border transition-colors ${
                            signupKind === 'invite'
                              ? 'bg-[#0A66FF] border-sky-300/50 text-white shadow-md shadow-blue-600/30'
                              : 'bg-white/5 border-sky-300/20 text-sky-200/80 hover:text-white'
                          }`}
                        >
                          لديّ كود دعوة
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="modal-display-name"
                        className="block text-xs font-bold text-sky-100"
                      >
                        الاسم الظاهر
                      </label>
                      <input
                        id="modal-display-name"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثال: أ. محمود حسن"
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-sky-300/30 bg-[#06183D]/80 text-sm text-white placeholder:text-sky-200/45 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                        required
                      />
                    </div>

                    {signupKind === 'teacher' && (
                      <>
                        <div className="space-y-1.5">
                          <label
                            htmlFor="modal-center-name"
                            className="flex items-center gap-1.5 text-xs font-bold text-sky-100"
                          >
                            <Building2 className="w-3.5 h-3.5 text-sky-300" />
                            <span>اسم المركز / السنتر</span>
                          </label>
                          <input
                            id="modal-center-name"
                            type="text"
                            value={centerName}
                            onChange={(e) => setCenterName(e.target.value)}
                            placeholder="مثال: سنتر التفوق للرياضيات"
                            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-sky-300/30 bg-[#06183D]/80 text-sm text-white placeholder:text-sky-200/45 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                            required
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="modal-subject"
                              className="flex items-center gap-1.5 text-xs font-bold text-sky-100"
                            >
                              <BookOpen className="w-3.5 h-3.5 text-sky-300" />
                              <span>المادة / التخصص</span>
                            </label>
                            <input
                              id="modal-subject"
                              type="text"
                              value={subject}
                              onChange={(e) => setSubject(e.target.value)}
                              placeholder="الرياضيات / الفيزياء"
                              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl border border-sky-300/30 bg-[#06183D]/80 text-sm text-white placeholder:text-sky-200/45 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="modal-phone"
                              className="flex items-center gap-1.5 text-xs font-bold text-sky-100"
                            >
                              <Phone className="w-3.5 h-3.5 text-sky-300" />
                              <span>رقم الهاتف</span>
                            </label>
                            <input
                              id="modal-phone"
                              type="tel"
                              dir="ltr"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="01012345678"
                              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl border border-sky-300/30 bg-[#06183D]/80 text-sm text-white text-left placeholder:text-sky-200/45 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40 font-mono-num"
                            />
                          </div>
                        </div>

                        <div className="p-3 rounded-2xl bg-sky-500/15 border border-sky-300/30 text-[11px] text-sky-100 leading-relaxed flex items-start gap-2">
                          <ShieldCheck className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                          <span>
                            تبدأ جميع حسابات المدرسين الجدد بحالة انتظار مراجعة المالك، ولا يفتح النظام إلا بعد موافقة مالك فصلاوي.
                          </span>
                        </div>
                      </>
                    )}
                  </>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="modal-email"
                    className="block text-xs font-bold text-sky-100"
                  >
                    البريد الإلكتروني
                  </label>
                  <input
                    id="modal-email"
                    type="email"
                    dir="ltr"
                    autoFocus
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-sky-300/30 bg-[#06183D]/80 text-sm text-white text-left placeholder:text-sky-200/45 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="modal-password"
                      className="block text-xs font-bold text-sky-100"
                    >
                      كلمة المرور
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={handleForgotPassword}
                        className="text-[11px] font-medium text-sky-300 hover:text-white transition-colors inline-flex items-center gap-1"
                      >
                        <Mail className="w-3 h-3" />
                        <span>{resetBusy ? 'جاري الإرسال...' : 'نسيت كلمة المرور؟'}</span>
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      id="modal-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete={
                        mode === 'login' ? 'current-password' : 'new-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[46px] pl-12 pr-4 py-2.5 rounded-2xl border border-sky-300/30 bg-[#06183D]/80 text-sm text-white text-left placeholder:text-sky-200/45 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-sky-200/80 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {mode === 'signup' && (
                    <p className="text-[11px] text-sky-200/75 leading-relaxed">
                      8 أحرف على الأقل تشمل حرفاً كبيراً وصغيراً ورقماً ورمزاً خاصاً.
                    </p>
                  )}
                </div>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl ios-glass-btn-primary text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                >
                  {mode === 'login' ? (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>{submitting ? 'جاري التحقق...' : 'دخول إلى الحساب'}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'جاري إرسال الطلب...'
                          : signupKind === 'teacher'
                          ? 'إرسال طلب انضمام المدرس'
                          : 'إنشاء حساب للانضمام بدعوة'}
                      </span>
                    </>
                  )}
                </motion.button>
              </form>

              <div className="pt-4 border-t border-sky-200/15 text-xs text-sky-100/75 flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  لديك كود دعوة (مساعد / طالب / ولي أمر)؟ أنشئ حساباً باختيار «لديّ كود دعوة» أو سجّل الدخول مباشرة لاسترداد الكود.
                </span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

