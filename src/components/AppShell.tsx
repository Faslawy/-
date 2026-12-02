import type { ReactNode } from 'react';
import { LogOut, RefreshCw, WifiOff } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { ROLE_LABELS_AR, type UserRole } from '../lib/faslawyRules';

export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
}

interface AppShellProps {
  role: UserRole;
  displayName: string;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onRefresh: () => void;
  onSignOut: () => void;
  refreshing?: boolean;
  isOnline: boolean;
  children: ReactNode;
}

export function AppShell({
  role,
  displayName,
  navItems,
  activeTab,
  onSelectTab,
  onRefresh,
  onSignOut,
  refreshing = false,
  isOnline,
  children,
}: AppShellProps) {
  const mobileNavItems = navItems.slice(0, 5);
  const currentTitle = navItems.find((n) => n.id === activeTab)?.label || 'لوحة التحكم';

  return (
    <div className="min-h-screen flex bg-[#F4F7FC] text-[#041538]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 z-30 glass-dark text-white p-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 pb-4 border-b border-white/15">
            <BrandMark size="sm" showText={false} tone="light" />
            <div className="min-w-0">
              <div className="text-base font-extrabold truncate">فصلاوي</div>
              <div className="text-[11px] text-sky-200/80 truncate">
                {ROLE_LABELS_AR[role]}
              </div>
            </div>
          </div>

          <nav aria-label="التنقل الرئيسي" className="space-y-1.5">
            {navItems.map((item) => {
              const active = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors text-right ${
                    active
                      ? 'bg-[#0A66FF] text-white font-bold shadow-sm'
                      : 'text-sky-100/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-white/15 space-y-3">
          <div className="text-xs text-sky-100/90 truncate px-1">{displayName}</div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-white/20 hover:bg-white/10 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pr-64 flex flex-col min-w-0">
        {/* Compact Sticky Top Bar (<= 56px) */}
        <header className="sticky top-0 z-20 h-14 backdrop-blur-md bg-white/85 border-b border-sky-900/10 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <BrandMark size="sm" showText={false} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-[#041538] truncate">
                {currentTitle}
              </h1>
              <div className="text-[11px] text-slate-500 truncate hidden sm:block">
                {displayName} · {ROLE_LABELS_AR[role]}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="تحديث البيانات"
              className="min-h-[40px] min-w-[40px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="تسجيل الخروج"
              className="lg:hidden min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {!isOnline && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex items-center gap-2"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>أنت غير متصل بالإنترنت حالياً. قد لا تتحدث البيانات حتى يعود الاتصال.</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (<= 15% viewport height) */}
      <nav
        aria-label="القائمة السفلية"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-sky-900/10 pb-safe"
      >
        <div
          className="grid items-center h-16"
          style={{ gridTemplateColumns: `repeat(${mobileNavItems.length}, minmax(0, 1fr))` }}
        >
          {mobileNavItems.map((item) => {
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
                  active ? 'text-[#0240A8] font-bold' : 'text-slate-500'
                }`}
              >
                <span>{item.icon}</span>
                <span className="text-[10px] leading-none truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
