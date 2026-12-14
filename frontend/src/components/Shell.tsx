import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bell,
  Camera,
  ChartLine,
  Cpu,
  Crosshair,
  Dumbbell,
  History,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api } from '../api/client';
import { useMeasurement } from '../state/measurement';
import { useAppLayout } from '../features/app/useAppLayout';
import { useAuth } from '../features/auth/AuthContext';
import { stopBackgroundCamera, useBackgroundCamera } from '../features/camera/background-camera';
import { AppShell } from './AppShell';
import { ProfileMenu } from './ProfileMenu';
import { HeaderMascot } from './Mascot';
import { Button } from './ui';

export function Shell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const phase = useMeasurement((state) => state.phase);
  const routineDue = useMeasurement((state) => state.routineDue);
  const auth = useAuth();
  const mutations = useIsMutating();
  const health = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    refetchInterval: 15000,
    enabled: auth.kind !== 'preview',
  });
  const running = ['starting', 'active', 'paused', 'recalibrating', 'ending'].includes(phase);
  const backgroundCamera = useBackgroundCamera((state) => state.on);
  const appLayout = useAppLayout();
  // 휴대폰 앱 화면. 이 브라우저에서 카메라 측정이 돌고 있으면(창을 좁힌 컴퓨터) 측정 화면을 지키려고 그대로 둔다.
  if (appLayout && !running && !backgroundCamera) return <AppShell />;

  const navigation = [
    {
      title: '측정하기',
      items: [
        { to: '/', label: '자세 확인', Icon: Camera },
        { to: '/calibration', label: '표준 자세 등록', Icon: Crosshair },
        { to: '/measure', label: '사용자 측정', Icon: Activity },
        { to: '/stretching', label: '스트레칭', Icon: Dumbbell },
      ],
    },
    {
      title: '돌아보기',
      items: [
        { to: '/history', label: '세션 기록', Icon: History },
        { to: '/statistics', label: '통계·추이', Icon: ChartLine },
      ],
    },
    {
      title: '설정',
      items: [
        { to: '/settings/notifications', label: '알림', Icon: Bell },
        { to: '/settings/devices', label: '장치·센서', Icon: Cpu },
        { to: '/settings/account', label: '개인정보·계정', Icon: UserRound },
      ],
    },
  ] as const;
  return (
    <div className="service-shell">
      <header className="service-header">
        <Link to="/" className="service-brand">
          <span className="service-brand-mark" aria-hidden="true">
            <HeaderMascot size={38} />
          </span>
          <span className="service-brand-text">
            <span className="service-brand-name">
              모끼리 <span className="brand-latin">MOKKIRI</span>
            </span>
          </span>
        </Link>
        {/* 연결이 잘 될 땐 아무것도 띄우지 않고, 끊겼을 때만 알림 */}
        {auth.kind !== 'preview' && health.isError && (
          <span className="service-connection error" role="status">
            <span className="service-connection-dot" aria-hidden="true" />
            서버 연결 안 됨
          </span>
        )}
        <ProfileMenu signOutDisabled={running || mutations > 0} />
      </header>
      <div className="service-body">
        <aside className="service-sidebar">
          <div className="service-sidebar-inner">
            <nav className="service-sidebar-navigation" aria-label="주요 메뉴">
              {navigation.map(({ title, items }) => (
                <section key={title} className="service-nav-group" aria-label={title}>
                  <h2 className="service-nav-group-title">{title}</h2>
                  {items.map((item) => {
                    const { to, label, Icon } = item;
                    if ('disabled' in item && item.disabled) {
                      return (
                        <span
                          key={to}
                          className="service-nav-link is-disabled"
                          aria-disabled="true"
                        >
                          <Icon size={18} aria-hidden="true" />
                          {label}
                          <span className="service-nav-soon">준비 중</span>
                        </span>
                      );
                    }
                    return (
                      <Link
                        key={to}
                        to={to}
                        className={`service-nav-link ${to === '/' ? (pathname === '/' ? 'selected' : '') : pathname.startsWith(to) ? 'selected' : ''}`}
                      >
                        <Icon size={18} aria-hidden="true" />
                        {label}
                        {to === '/measure' && running && (
                          <span className="service-nav-live">측정 중</span>
                        )}
                        {to === '/stretching' && running && routineDue && (
                          <span className="service-nav-live">루틴</span>
                        )}
                      </Link>
                    );
                  })}
                </section>
              ))}
            </nav>
            <p className="service-sidebar-note">
              <ShieldCheck size={16} aria-hidden="true" />
              카메라 영상은 서버로 보내지 않아요.
            </p>
          </div>
        </aside>
        <main id="main-content" className="service-main">
          {/* 측정 화면은 자체 안내 자리에 카메라 상태와 끄기 버튼을 보여 준다.
              측정 중에는 사이드바 '측정 중' 표시로 충분해서 띠를 띄우지 않는다 */}
          {backgroundCamera && !running && pathname !== '/measure' && (
            <div className="background-camera-bar" role="status">
              <span className="background-camera-dot" aria-hidden="true" />
              <span className="background-camera-text">
                카메라 켜짐 · 표준 자세 등록됨
                <small>
                  측정 화면에서 시작을 누르면 이 카메라로 바로 측정해요. 영상은 밖으로 보내지
                  않아요.
                </small>
              </span>
              <span className="button-row">
                <Link to="/measure" className="button button-secondary">
                  측정 화면으로
                </Link>
                <Button variant="secondary" onClick={stopBackgroundCamera}>
                  카메라 끄기
                </Button>
              </span>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
