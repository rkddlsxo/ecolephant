import { Headphones } from 'lucide-react';
import { Button } from '../../../components/ui';
import {
  airpodsLink,
  airpodsSign,
  airpodsStatusLabel,
  headAngleText,
  helperUrl,
  rememberAirPodsHelper,
  pitchRestartLabel,
  useAirPods,
  type LinkStatus,
} from './airpods-link';

/** Dot colour of the connection state. */
const tone: Record<LinkStatus, 'idle' | 'busy' | 'ok' | 'warn'> = {
  off: 'idle',
  connecting: 'busy',
  authenticating: 'busy',
  syncing: 'busy',
  streaming: 'ok',
  sensor_lost: 'warn',
  error: 'warn',
};

/**
 * The AirPods helper on the dev flag `?airpods=helper` (DEC-003 testing), as a section of the
 * calibration card: connection state, what the helper reports, and connect / disconnect. The
 * pairing code is typed into a browser prompt and kept in memory only.
 */
export function AirPodsDevStatus() {
  const view = useAirPods();
  const live = !['off', 'error'].includes(view.status);
  const connect = () => {
    const code = window.prompt('AirPods 도우미 터미널에 나온 페어링 코드를 붙여 넣어 주세요.');
    if (!code) return;
    // Connecting turns the AirPods path on for this tab (measurement modes, combined baseline).
    rememberAirPodsHelper();
    airpodsLink.connect(helperUrl(), code, airpodsSign());
  };
  const stats: [string, string][] = [];
  if (view.sampleRateHz !== null) stats.push(['수신', `${view.sampleRateHz}Hz`]);
  if (view.rttMs !== null) stats.push(['왕복', `${view.rttMs}ms`]);
  if (view.hasBaseline) {
    const angle = view.pitchChangeDeg === null ? null : headAngleText(view.pitchChangeDeg);
    stats.push(angle ? [angle.label, angle.value] : ['고개 숙임', '기준 저장됨']);
  }
  if (view.gaps > 0) stats.push(['빠진 값', `${view.gaps}개`]);

  return (
    <section className="airpods-panel" aria-label="AirPods 연결" data-testid="airpods-dev-status">
      <div className="airpods-head">
        <span className="airpods-icon" aria-hidden="true">
          <Headphones size={18} />
        </span>
        <span className="airpods-title">
          <strong>AirPods</strong>
          <span className={`airpods-state is-${tone[view.status]}`} role="status">
            <span className="airpods-dot" aria-hidden="true" />
            {airpodsStatusLabel[view.status]}
          </span>
        </span>
      </div>

      {stats.length > 0 && (
        <dl className="airpods-stats">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {view.calibrating && (
        <div className="airpods-progress">
          <progress max={1} value={view.progress} aria-label="AirPods 기준 측정 진행" />
          <span>기준 측정 {Math.round(view.progress * 100)}%</span>
        </div>
      )}

      {(view.lastRestart || view.error) && (
        <p className="airpods-error">
          {view.lastRestart ? pitchRestartLabel[view.lastRestart] : view.error}
        </p>
      )}

      <p className="airpods-note">
        {/* Before connecting, the sign the next connection will use. */}축 부호{' '}
        {(live ? view.sign : airpodsSign()) > 0 ? '+1' : '−1'} · 검증 전 값이에요.
      </p>

      <div className="airpods-actions">
        {live ? (
          <>
            {view.status === 'streaming' && !view.calibrating && (
              <Button variant="secondary" onClick={() => airpodsLink.beginCalibration()}>
                기준만 다시 잡기
              </Button>
            )}
            <Button variant="secondary" onClick={() => airpodsLink.disconnect()}>
              연결 끊기
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={connect}>
            도우미 연결
          </Button>
        )}
      </div>
    </section>
  );
}
