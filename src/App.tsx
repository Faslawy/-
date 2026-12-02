import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/AuthScreen';
import { CenterWorkspace } from './components/CenterWorkspace';
import { GuardianPortalView } from './components/GuardianPortalView';
import { InviteOnboardingView } from './components/InviteOnboardingView';
import { StudentPortalView } from './components/StudentPortalView';
import { SuperAdminView } from './components/SuperAdminView';
import { TeacherStatusGateView } from './components/TeacherStatusGateView';
import { BrandMark } from './components/BrandMark';
import { getSupabaseRuntime } from './lib/supabaseClient';
import { loadAuthSessionContext, signOutUser } from './lib/supabaseService';
import type { AuthSessionContext } from './lib/types';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [gateRefreshing, setGateRefreshing] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [sessionCtx, setSessionCtx] = useState<AuthSessionContext | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const authReqSeqRef = useRef(0);

  const applySession = useCallback(async (providedSession?: Session | null) => {
    const seq = ++authReqSeqRef.current;
    setBootError(null);
    const ctx = await loadAuthSessionContext(providedSession);
    if (seq !== authReqSeqRef.current) return;
    setSessionCtx(ctx);
    setBooting(false);
  }, []);

  const refreshSession = useCallback(
    async (providedSession?: Session | null) => {
      const seqSnapshot = authReqSeqRef.current + 1;
      try {
        await applySession(providedSession);
      } catch (err) {
        if (authReqSeqRef.current > seqSnapshot) return;
        setBootError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الحساب.');
        setSessionCtx(null);
        setBooting(false);
      }
    },
    [applySession]
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let unsubscribe: (() => void) | undefined;
    let mounted = true;

    (async () => {
      try {
        const { client } = await getSupabaseRuntime();
        if (!mounted) return;

        await refreshSession();

        const { data } = client.auth.onAuthStateChange((event, session) => {
          if (event === 'INITIAL_SESSION') return;
          // Defer outside auth lock to avoid deadlock on signIn/signOut
          setTimeout(() => {
            if (!mounted) return;
            void refreshSession(session ?? null);
          }, 0);
        });
        unsubscribe = () => data.subscription.unsubscribe();
      } catch (err) {
        if (!mounted) return;
        setBootError(err instanceof Error ? err.message : 'تعذر تهيئة التطبيق.');
        setBooting(false);
      }
    })();

    return () => {
      mounted = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (unsubscribe) unsubscribe();
    };
  }, [refreshSession]);

  const handleSignOut = async () => {
    authReqSeqRef.current += 1;
    try {
      await signOutUser();
    } finally {
      setSessionCtx(null);
      setBootError(null);
    }
  };

  const handleGateRefresh = async () => {
    setGateRefreshing(true);
    try {
      await refreshSession();
    } finally {
      setGateRefreshing(false);
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#020B1F] text-[#F4F9FF]">
        <div className="ios-glass-card rounded-3xl px-7 py-5 flex items-center gap-4 text-sm font-bold text-white">
          <BrandMark size="sm" showText={false} tone="light" />
          <span>جاري تجهيز فصلاوي...</span>
        </div>
      </div>
    );
  }

  if (bootError && !sessionCtx) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#020B1F] text-[#F4F9FF]">
        <div className="ios-glass-modal rounded-3xl max-w-md w-full p-7 space-y-4 text-center">
          <h1 className="text-lg font-extrabold text-white">تعذر فتح الجلسة</h1>
          <p className="text-sm text-sky-100/80 leading-relaxed">{bootError}</p>
          <button
            type="button"
            onClick={() => {
              setBooting(true);
              void refreshSession();
            }}
            className="min-h-[44px] px-6 rounded-2xl ios-glass-btn-primary text-white text-sm font-bold"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!sessionCtx) {
    return <AuthScreen onAuthenticated={applySession} />;
  }

  if (sessionCtx.pendingTeacherDraft) {
    return (
      <TeacherStatusGateView
        status="pending"
        displayName={sessionCtx.teacherDisplayName}
        centerName={sessionCtx.pendingTeacherDraft.centerName}
        email={sessionCtx.email}
        refreshing={gateRefreshing}
        onRefresh={() => void handleGateRefresh()}
        onSignOut={handleSignOut}
      />
    );
  }

  const role = sessionCtx.profile?.role ?? null;

  if (!role) {
    return (
      <InviteOnboardingView
        email={sessionCtx.email}
        onRedeemed={() => refreshSession()}
        onSignOut={handleSignOut}
      />
    );
  }

  if (role === 'super_admin') {
    return (
      <SuperAdminView
        session={sessionCtx}
        isOnline={isOnline}
        onSignOut={handleSignOut}
      />
    );
  }

  if (role === 'teacher_admin' || role === 'assistant') {
    if (!sessionCtx.canAccessWorkspace) {
      return (
        <TeacherStatusGateView
          status={sessionCtx.accountApprovalStatus}
          displayName={sessionCtx.teacherDisplayName}
          centerName={sessionCtx.teacher?.center_name}
          email={sessionCtx.email}
          rejectionReason={sessionCtx.rejectionReason}
          isAssistant={role === 'assistant'}
          refreshing={gateRefreshing}
          onRefresh={() => void handleGateRefresh()}
          onSignOut={handleSignOut}
        />
      );
    }

    return (
      <CenterWorkspace
        session={sessionCtx}
        role={role}
        isOnline={isOnline}
        onSignOut={handleSignOut}
      />
    );
  }

  if (role === 'student') {
    return (
      <StudentPortalView
        session={sessionCtx}
        isOnline={isOnline}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <GuardianPortalView
      session={sessionCtx}
      isOnline={isOnline}
      onSignOut={handleSignOut}
    />
  );
}
