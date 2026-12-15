import { Buddy } from '../components/Buddy';
import { AirPodsHeadCard } from '../features/measurement/airpods/AirPodsHeadCard';
import { useCameraPipeline } from '../features/measurement/camera-pipeline';
import { LiveCamera, PreviewCamera } from '../features/measurement/LiveCamera';
import { useMeasurement } from '../state/measurement';

const RUNNING = ['starting', 'active', 'paused', 'recalibrating', 'ending'];

/**
 * "자세 확인": before measuring, sit inside the guide with this page's own camera; during a
 * camera measurement, the same layout shows the measuring camera and the live judgement.
 * A view only: no buttons.
 */
export function PreparePage() {
  const measuring = useMeasurement(
    (state) => state.input === 'camera' && RUNNING.includes(state.phase),
  );
  const hasBaseline = useCameraPipeline().hasBaseline;

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>자세 확인</h1>
        </div>
      </div>
      {/* 보기 전용 화면이라 말풍선에도 버튼·링크를 두지 않음 */}
      <Buddy>
        {measuring ? (
          <>
            <p>지금 자세를 같이 보고 있어요.</p>
            <p className="buddy-sub">
              상체가 점선 가이드 안에 있어야 제대로 판정할 수 있어요. 막대는 표준 자세에서 벗어난
              정도예요.
            </p>
          </>
        ) : hasBaseline ? (
          <>
            <p>표준 자세가 등록돼 있어요.</p>
            <p className="buddy-sub">
              사용자 측정에서 시작을 누르면 여기서 내 모습과 판정을 실시간으로 볼 수 있어요.
            </p>
          </>
        ) : (
          <>
            <p>아직 측정 전이에요.</p>
            <p className="buddy-sub">
              표준 자세 등록에서 편한 자세를 먼저 알려 주세요. 측정할 때 여기서 내 모습과 판정을
              같이 볼 수 있어요.
            </p>
          </>
        )}
      </Buddy>
      <section className="panel" aria-label={measuring ? '측정 중인 카메라' : '카메라 미리보기'}>
        {measuring ? <LiveCamera /> : <PreviewCamera />}
      </section>
      <AirPodsHeadCard />
    </div>
  );
}
