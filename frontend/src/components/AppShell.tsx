import { useEffect } from 'react';
import { Link, Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { Bell, ChartLine, Dumbbell, UserRound, X } from 'lucide-react';
import { api } from '../api/client';
import { REMINDER_TEXT, useReminder, useStretchReminder } from '../features/app/reminder';
import { DESKTOP_ONLY_PATHS } from '../features/app/useAppLayout';
import { useAuth } from '../features/auth/AuthContext';
import { HeaderMascot } from './Mascot';
import { ProfileMenu } from './ProfileMenu';

const tabs = [
  { to: '/statistics', label: '통계', Icon: ChartLine, match: ['/statistics', '/history'] },
  { to: '/stretching', label: '스트레칭', Icon: Dumbbell, match: ['/stretching'] },
  { to: '/settings/notifications', label: '알림', Icon: Bell, match: ['/settings/notifications'] },
  { to: '/settings/account', label: '내 정보', Icon: UserRound, match: ['/settings/account'] },
] as const;

/**
 * 휴대폰 앱 화면: 위쪽 앱 바 + 아래쪽 탭. 자세를 재는 화면(카메라)은 없고
 * 통계·스트레칭(그림만 보고 따라 하기)·알림·내 정보만 있다.
 */
export function AppShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const auth = useAuth();
  const mutations = useIsMutating();
  const health = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    refetchInterval: 15000,
    enabled: auth.kind !== 'preview',
  });
  const showBanner = useReminder((state) => state.showBanner);
  const dismissBanner = useReminder((state) => state.dismissBanner);
  useStretchReminder();

  // 페이지를 옮기면 맨 위부터 보이게
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (DESKTOP_ONLY_PATHS.includes(pathname)) return <Navigate to="/statistics" replace />;

  const current = tabs.find((tab) => tab.match.some((path) => pathname.startsWith(path)));

  return (
    <div className="app-shell">
      <header className="app-bar">
        <span className="app-bar-brand">
          <HeaderMascot size={30} />
          <span>
            모끼리 <span className="brand-latin">MOKKIRI</span>
          </span>
        </span>
        {auth.kind !== 'preview' && health.isError && (
          <span className="app-bar-connection error" role="status" aria-label="서버 연결 안 됨" />
        )}
        <ProfileMenu signOutDisabled={mutations > 0} />
      </header>

      {showBanner && pathname !== '/stretching' && (
        <div className="app-reminder" role="status">
          <Link to="/stretching" className="app-reminder-text" onClick={dismissBanner}>
            <strong>{REMINDER_TEXT.title}</strong>
            <span>{REMINDER_TEXT.body}</span>
          </Link>
          <button
            type="button"
            className="app-reminder-close"
            aria-label="알림 닫기"
            onClick={dismissBanner}
          >
            <X size={18} />
          </button>
        </div>
      )}

      <main id="main-content" className="app-main">
        <Outlet />
      </main>

      <nav className="app-tabs" aria-label="주요 메뉴">
        {tabs.map(({ to, label, Icon }) => {
          const selected = current?.to === to;
          return (
            <Link
              key={to}
              to={to}
              className={`app-tab ${selected ? 'selected' : ''}`}
              aria-current={selected ? 'page' : undefined}
            >
              <Icon size={22} strokeWidth={selected ? 2.4 : 2} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
