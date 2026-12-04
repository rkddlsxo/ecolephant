import { Link } from '@tanstack/react-router';
import { LiveCamera, PreviewCamera } from '../features/measurement/LiveCamera';
import { useMeasurement } from '../state/measurement';

const RUNNING = ['starting', 'active', 'paused', 'recalibrating', 'ending'];

/**
 * "자세 확인": before measuring, sit inside the guide with this page's own camera; during a
 * camera measurement, the same layout shows the measuring camera and the live judgement.
 */
export function PreparePage() {
  const measuring = useMeasurement(
    (state) => state.input === 'camera' && RUNNING.includes(state.phase),
  );

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>자세 확인</h1>
          <p className="page-description">
            {measuring
              ? '지금 자세 판정과 표준 자세에서 벗어난 정도를 실시간으로 보여줘요. 상체가 점선 가이드 안에 있어야 제대로 판정할 수 있어요.'
              : '측정 중인 내 모습과 자세 판정을 실시간으로 보는 화면이에요. 측정을 시작하면 카메라가 자동으로 켜져요.'}
          </p>
        </div>
        {measuring && (
          <Link to="/measure" className="button button-secondary">
            측정 화면으로
          </Link>
        )}
      </div>
      <section className="panel" aria-label={measuring ? '측정 중인 카메라' : '카메라 미리보기'}>
        {measuring ? <LiveCamera /> : <PreviewCamera />}
      </section>
    </div>
  );
}
