import { useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  BookOpen,
  CalendarCheck,
  CreditCard,
  FileCheck2,
  Layers,
  LogIn,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AmbientOceanBackdrop } from './AmbientOceanBackdrop';
import { BrandMark } from './BrandMark';
import { GlassAuthModal, type AuthModalMode } from './GlassAuthModal';
import { fetchPublicPlans } from '../lib/supabaseService';
import { parsePlanPresentation } from '../lib/faslawyRules';
import type { PlanRow } from '../lib/types';

interface AuthScreenProps {
  onAuthenticated: (session?: Session | null) => Promise<void>;
}

interface FeatureSpec {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  spanClass: string;
}

const FEATURES: FeatureSpec[] = [
  {
    id: 'students',
    title: 'إدارة الطلاب',
    description: 'تنظيم بيانات الطلاب وأكوادهم وبطاقاتهم.',
    icon: <Users className="w-5 h-5 text-sky-300" />,
    spanClass: 'md:col-span-2 lg:col-span-6',
  },
  {
    id: 'groups',
    title: 'إدارة المجموعات',
    description: 'تنظيم المجموعات والحصص والجداول.',
    icon: <BookOpen className="w-5 h-5 text-sky-300" />,
    spanClass: 'md:col-span-2 lg:col-span-6',
  },
  {
    id: 'attendance',
    title: 'الحضور الذكي',
    description: 'تسجيل الحضور بسهولة باستخدام الوسائل المتاحة داخل النظام.',
    icon: <CalendarCheck className="w-5 h-5 text-cyan-300" />,
    spanClass: 'md:col-span-1 lg:col-span-4',
  },
  {
    id: 'finance',
    title: 'الإدارة المالية',
    description: 'متابعة المدفوعات والمصروفات والحسابات.',
    icon: <CreditCard className="w-5 h-5 text-sky-300" />,
    spanClass: 'md:col-span-1 lg:col-span-4',
  },
  {
    id: 'exams',
    title: 'الامتحانات والنتائج',
    description: 'إنشاء امتحانات ومتابعة أداء الطلاب.',
    icon: <FileCheck2 className="w-5 h-5 text-cyan-300" />,
    spanClass: 'md:col-span-2 lg:col-span-4',
  },
  {
    id: 'assistants',
    title: 'المساعدون والصلاحيات',
    description: 'إدارة فريق العمل وتحديد الصلاحيات.',
    icon: <UserCheck className="w-5 h-5 text-sky-300" />,
    spanClass: 'md:col-span-1 lg:col-span-6',
  },
  {
    id: 'portals',
    title: 'بوابة الطالب وولي الأمر',
    description: 'الوصول إلى المعلومات والنتائج المرتبطة بالحساب.',
    icon: <ShieldCheck className="w-5 h-5 text-cyan-300" />,
    spanClass: 'md:col-span-1 lg:col-span-6',
  },
];

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<AuthModalMode>('login');

  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setPlansLoading(true);
      const { plans: rows, error } = await fetchPublicPlans();
      if (!active) return;
      setPlans(rows);
      setPlansError(error);
      setPlansLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const openAuth = (mode: AuthModalMode) => {
    setModalMode(mode);
    setModalOpen(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col text-[#F4F9FF] relative selection:bg-[#0A66FF] selection:text-white">
        <AmbientOceanBackdrop />

        {/* Dynamic Island / VisionOS Floating Top Glass Bar */}
        <header className="sticky top-0 z-30 pt-3 px-4 sm:px-6">
          <div className="max-w-6xl mx-auto ios-glass-pill-bar rounded-2xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
            <a href="#top" className="whitespace-nowrap shrink-0">
              <BrandMark size="sm" showText tone="light" />
            </a>

            <nav
              aria-label="التنقل الرئيسي"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-sky-100/85"
            >
              <a
                href="#features"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                المميزات
              </a>
              <a
                href="#plans"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                الباقات
              </a>
              <a
                href="#workspaces"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                تجربة السنتر
              </a>
            </nav>

            <div className="shrink-0">
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => openAuth('login')}
                className="min-h-[40px] px-4 py-2 rounded-xl ios-glass-btn-primary text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span>تسجيل الدخول</span>
              </motion.button>
            </div>
          </div>
        </header>

        <main
          id="top"
          className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-16 space-y-20 sm:space-y-28"
        >
          {/* Cinematic Hero Section */}
          <section className="flex flex-col items-center text-center space-y-8">
            {/* Logo inside Luxury Frosted Glass Pedestal Frame */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 24, delay: 0.08 }}
              className="relative"
            >
              <div
                aria-hidden="true"
                className="absolute -inset-6 rounded-full bg-sky-400/25 blur-2xl"
              />
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                className="relative ios-glass-card rounded-[28px] p-3.5 sm:p-4 ring-1 ring-sky-200/35"
              >
                <BrandMark size="xl" showText={false} tone="light" />
              </motion.div>
            </motion.div>

            {/* Staggered Hero Typography */}
            <div className="space-y-4 max-w-3xl mx-auto">
              <motion.p
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.18 }}
                className="text-xs sm:text-sm font-bold tracking-wide text-sky-300"
              >
                فصلاوي | إدارة تعليمية أذكى
              </motion.p>

              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.28 }}
                className="text-3xl sm:text-5xl lg:text-[56px] font-extrabold leading-[1.22] text-balance text-white"
              >
                كل تفاصيل مركزك التعليمي،{' '}
                <span className="bg-gradient-to-l from-sky-300 via-cyan-300 to-[#3B82F6] bg-clip-text text-transparent">
                  في مكان واحد.
                </span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.38 }}
                className="text-sm sm:text-lg text-sky-100/80 leading-relaxed max-w-2xl mx-auto"
              >
                نظّم طلابك، تابع حصصك، أدر حساباتك، وراقب أداء مركزك بسهولة.
              </motion.p>
            </div>

            {/* Spring Glass Action Buttons */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 240, damping: 24, delay: 0.48 }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5 w-full sm:w-auto"
            >
              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => openAuth('login')}
                className="min-h-[48px] px-7 py-3 rounded-2xl ios-glass-btn-primary text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 transition-all whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                <span>تسجيل الدخول</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => openAuth('signup')}
                className="min-h-[48px] px-7 py-3 rounded-2xl ios-glass-btn-secondary text-sky-50 text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 transition-all whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>إنشاء حساب</span>
              </motion.button>

              <motion.a
                href="#features"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="min-h-[48px] px-6 py-3 rounded-2xl text-sky-200 hover:text-white hover:bg-white/5 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <span>اكتشف مميزات فصلاوي</span>
                <ArrowDown className="w-4 h-4" />
              </motion.a>
            </motion.div>

            {/* VisionOS Spatial Summary Strip (Clean Product Messaging) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.58 }}
              className="w-full max-w-4xl pt-4"
            >
              <div className="ios-glass-card rounded-3xl p-5 sm:p-7 grid grid-cols-1 md:grid-cols-3 gap-5 text-right">
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-sky-300">خصوصية كل سنتر</div>
                  <div className="text-sm font-bold text-white">
                    مساحة عمل مستقلة لكل مدرس وفريقه
                  </div>
                </div>
                <div className="space-y-1.5 md:border-r md:border-sky-200/15 md:pr-5">
                  <div className="text-xs font-bold text-cyan-300">حضور مرن ومستمر</div>
                  <div className="text-sm font-bold text-white">
                    تسجيل الحضور بسرعة دون تعطيل الحصة
                  </div>
                </div>
                <div className="space-y-1.5 md:border-r md:border-sky-200/15 md:pr-5">
                  <div className="text-xs font-bold text-sky-300">حسابات دقيقة</div>
                  <div className="text-sm font-bold text-white">
                    متابعة المدفوعات والمصروفات والإقفال اليومي
                  </div>
                </div>
              </div>
            </motion.div>
          </section>

          {/* Features Bento Grid */}
          <section id="features" className="space-y-8 scroll-mt-24">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.45 }}
              className="space-y-2 text-center max-w-2xl mx-auto"
            >
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white text-balance">
                قدرات متكاملة لإدارة المركز التعليمي
              </h2>
              <p className="text-sm sm:text-base text-sky-100/75">
                أدوات مصممة لسرعة العمل اليومي ووضوح المتابعة عبر جميع الأدوار.
              </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5">
              {FEATURES.map((feat, idx) => (
                <motion.button
                  key={feat.id}
                  type="button"
                  onClick={() => openAuth('login')}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{
                    type: 'spring',
                    stiffness: 220,
                    damping: 24,
                    delay: idx * 0.05,
                  }}
                  whileHover={{ y: -4, scale: 1.01 }}
                  whileTap={{ scale: 0.985 }}
                  className={`${feat.spanClass} group text-right ios-glass-card rounded-3xl p-6 transition-all hover:border-sky-300/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 flex flex-col justify-between gap-4`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="w-11 h-11 rounded-2xl bg-sky-400/15 border border-sky-300/30 flex items-center justify-center shrink-0 group-hover:bg-sky-400/25 group-hover:border-sky-300/50 transition-colors">
                      {feat.icon}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base sm:text-lg font-extrabold text-white">
                      {feat.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-sky-100/75 leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </motion.button>
              ))}
            </div>
          </section>

          {/* Plans Section */}
          <section id="plans" className="space-y-8 scroll-mt-24">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.45 }}
              className="space-y-2 text-center max-w-2xl mx-auto"
            >
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                باقات الاشتراك
              </h2>
              <p className="text-sm sm:text-base text-sky-100/75">
                اختر الباقة المناسبة لحجم مركزك وعدد طلابك.
              </p>
            </motion.div>

            {plansLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="ios-glass-card rounded-3xl p-6 h-44 animate-pulse opacity-60"
                  />
                ))}
              </div>
            ) : plansError ? (
              <div className="ios-glass-card rounded-3xl p-6 text-sm text-red-200 flex items-center gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-red-300" />
                <span>{plansError}</span>
              </div>
            ) : plans.length === 0 ? (
              <div className="ios-glass-card rounded-3xl p-8 text-center space-y-2 max-w-2xl mx-auto">
                <p className="text-sm sm:text-base font-bold text-white">
                  لا توجد باقات منشورة للعرض حالياً
                </p>
                <p className="text-xs sm:text-sm text-sky-100/70">
                  تظهر الباقات المتاحة هنا فور نشرها من إدارة المنصة.
                </p>
              </div>
            ) : (
              <div
                className={`grid gap-5 ${
                  plans.length === 1
                    ? 'grid-cols-1 max-w-md mx-auto'
                    : plans.length === 2
                    ? 'grid-cols-1 md:grid-cols-2 max-w-3xl mx-auto'
                    : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {plans.map((plan, idx) => {
                  const presentation = parsePlanPresentation(plan);
                  const formatNum = (val: number) =>
                    val.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    });
                  return (
                    <motion.div
                      key={plan.id}
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ delay: idx * 0.06 }}
                      className={`ios-glass-card rounded-3xl p-6 text-right flex flex-col justify-between gap-5 ${
                        presentation.hasDiscount
                          ? 'border-sky-300/45 shadow-[0_20px_55px_-18px_rgba(56,189,248,0.32)]'
                          : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-lg font-extrabold text-white">{plan.name}</h3>
                          {presentation.hasDiscount && (
                            <span className="px-2.5 py-1 rounded-xl bg-sky-400/20 border border-sky-300/45 text-cyan-200 text-xs font-extrabold whitespace-nowrap shrink-0">
                              خصم {presentation.discountPercent}%
                            </span>
                          )}
                        </div>
                        {presentation.cleanDescription && (
                          <p className="text-xs sm:text-sm text-sky-100/75 leading-relaxed">
                            {presentation.cleanDescription}
                          </p>
                        )}
                      </div>

                      <div className="mt-auto space-y-5">
                        <div className="space-y-2">
                          {presentation.hasDiscount && (
                            <div className="text-sm text-sky-200/55 line-through inline-flex items-baseline gap-1">
                              <span className="font-mono-num">{formatNum(presentation.originalPrice)}</span>
                              <span>ج.م</span>
                            </div>
                          )}
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            {presentation.hasDiscount && presentation.finalPrice === 0 ? (
                              <span className="text-3xl leading-tight font-extrabold text-cyan-200">
                                مجاناً
                              </span>
                            ) : (
                              <>
                                <span className="text-3xl font-extrabold text-white font-mono-num">
                                  {formatNum(presentation.finalPrice)}
                                </span>
                                <span className="text-sm font-bold text-sky-200">ج.م</span>
                              </>
                            )}
                            <span className="text-xs text-sky-200/70">
                              / {plan.duration_days ?? 30} يوم
                            </span>
                          </div>
                          {presentation.hasDiscount && (
                            <div className="text-xs font-bold text-cyan-300">
                              توفّر{' '}
                              <span className="font-mono-num">{formatNum(presentation.discountAmount)}</span>{' '}
                              ج.م
                            </div>
                          )}
                        </div>

                        <div className="text-xs sm:text-sm text-sky-100/80 space-y-1.5 pt-4 border-t border-sky-200/15 tabular-nums">
                          <div>الحد الأقصى للطلاب: {plan.max_students ?? 'غير محدد'}</div>
                          <div>الحد الأقصى للمجموعات: {plan.max_groups ?? 'غير محدد'}</div>
                          <div>الحد الأقصى للمساعدين: {plan.max_assistants ?? 'غير محدد'}</div>
                          <div>المدة: {plan.duration_days ?? 30} يوماً</div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openAuth('signup')}
                          className={`w-full min-h-[44px] rounded-2xl text-sm font-bold text-white transition-all ${
                            presentation.hasDiscount
                              ? 'ios-glass-btn-primary'
                              : 'ios-glass-btn-secondary'
                          }`}
                        >
                          ابدأ بهذه الباقة
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Workspaces Callout (Pure Product Focus) */}
          <section id="workspaces" className="scroll-mt-24">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.45 }}
              className="ios-glass-card rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-sky-400/15 border border-sky-300/30 flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5 text-sky-300" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base sm:text-lg font-extrabold text-white">
                    تجربة متكاملة للمدرس والمساعد والطالب وولي الأمر
                  </h2>
                  <p className="text-xs sm:text-sm text-sky-100/75 leading-relaxed max-w-2xl">
                    بمجرد تسجيل الدخول، يفتح النظام المساحة المخصصة لدورك مباشرة لإدارة الحصص والطلاب والحسابات أو متابعة النتائج والحضور بكل سلاسة.
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => openAuth('login')}
                className="min-h-[44px] px-6 py-2.5 rounded-2xl ios-glass-btn-primary text-white text-sm font-bold whitespace-nowrap shrink-0"
              >
                الدخول إلى البوابة
              </motion.button>
            </motion.div>
          </section>
        </main>

        <footer className="border-t border-sky-200/10 py-6 px-4 text-center text-xs text-sky-200/65">
          فصلاوي · نظام إدارة المراكز التعليمية
        </footer>

        <GlassAuthModal
          open={modalOpen}
          mode={modalMode}
          onChangeMode={setModalMode}
          onClose={() => setModalOpen(false)}
          onAuthenticated={onAuthenticated}
        />
      </div>
    </MotionConfig>
  );
}
