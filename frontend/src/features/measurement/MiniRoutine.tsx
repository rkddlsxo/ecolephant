import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useLiveCamera } from '../camera/background-camera';
import { StretchSilhouette } from '../stretching/StretchSilhouette';
import { create } from 'zustand';
import { useMeasurement } from '../../state/measurement';
import { planFromRoutine, type GuidePlan } from '../stretching/plan';
import { durationLabel } from '../stretching/StretchGuide';
import { StretchFigure } from '../stretching/StretchFigure';
import { routineAttempts, routineTimer, stepMs, useStretchHistory } from '../stretching/timer';
import { measurement } from './controller';
import { chooseRoutine, routineEveryLabel, stretchTiming } from './demo-timing';

const { restSeconds, changeSeconds } = stretchTiming;

/**
 * 미니 창 안의 스트레칭 루틴. 큰 화면으로 돌아가지 않고 작은 창에서 그림을 보며 따라 한다.
 * - 루틴 차례가 오면 코끼리가 묻고(시작 · 나중에), 시작하면 측정을 잠시 멈춘다.
 * - 끝나거나 그만두면 한 동작들을 기록(이 탭 메모리만)하고 측정을 다시 이어 간다.
 * 루틴을 시작하면 routineDue가 바로 꺼지므로, 진행 상태는 이 작은 저장소에 따로 둔다.
 */
export const useMiniRoutine = create<{
  plan: GuidePlan | null;
  startedAt: number | null;
  paused: boolean;
}>(() => ({ plan: null, startedAt: null, paused: false }));

function begin() {
  const attempts = useStretchHistory.getState().attempts;
  const plan = planFromRoutine(chooseRoutine(measurement.takeHourWindows(), attempts));
  const paused = useMeasurement.getState().phase === 'active';
  if (paused) measurement.pause();
  useMiniRoutine.setState({ plan, startedAt: performance.now(), paused });
}

function finish(elapsed: number) {
  const { plan, paused } = useMiniRoutine.getState();
  if (plan)
    routineAttempts(elapsed, plan.steps, restSeconds, changeSeconds).forEach(
      useStretchHistory.getState().add,
    );
  if (paused && useMeasurement.getState().phase === 'paused') measurement.pause();
  useMiniRoutine.setState({ plan: null, startedAt: null, paused: false });
}

/** 루틴 차례: 코끼리 말풍선 + 시작/나중에 */
export function MiniRoutineAsk({ mascotUrl }: { mascotUrl: string }) {
  const attempts = useStretchHistory((value) => value.attempts);
  const routine = useMemo(
    () => chooseRoutine(measurement.hourWindowsSoFar(), attempts),
    [attempts],
  );
  return (
    <div className="mini-window-alert mini-window-routine">
      <img src={mascotUrl} alt="" width={40} height={40} />
      <div className="mini-window-routine-card">
        <strong>{routineEveryLabel} 동안 측정했어요 · 스트레칭할 시간이에요</strong>
        <span className="mini-window-routine-meta">
          약 {durationLabel(routine.totalSeconds)} · 동작 {routine.steps.length}개
        </span>
        <span className="mini-window-routine-actions">
          <button type="button" className="mini-window-routine-go" onClick={begin}>
            여기서 시작
          </button>
          <button
            type="button"
            className="mini-window-routine-later"
            onClick={() => measurement.takeHourWindows()}
          >
            나중에
          </button>
        </span>
      </div>
    </div>
  );
}

/**
 * 루틴 진행: 스트레칭 탭의 카메라 화면과 똑같이 내 모습(좌우 반전) 위에 지금 동작 점선 +
 * 오른쪽 아래 작은 동작 그림 카드. 글자는 빼고 아래 초가 흘러가는 바만 둔다.
 */
export function MiniRoutinePlayer() {
  const { plan, startedAt } = useMiniRoutine();
  const live = useLiveCamera((value) => value.stream);
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const element = video.current;
    if (!element || !live) return;
    element.srcObject = live;
    void element.play().catch(() => undefined);
    // 측정용 카메라라 끄지 않고 떼기만 함
    return () => {
      element.srcObject = null;
    };
  }, [live]);
  const elapsed = startedAt === null ? 0 : now - startedAt;
  const timer = plan ? routineTimer(elapsed, plan.steps, restSeconds, changeSeconds) : null;
  const done = timer?.phase === 'done';
  // 끝나면 잠깐 뒤 측정으로 돌아감
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => finish(elapsed), 2000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  if (!plan || !timer) return null;

  const steps = plan.steps;
  const index = timer.phase === 'done' ? steps.length - 1 : timer.index;
  const step = steps[index];
  const fullMs =
    steps.reduce((sum, item) => sum + stepMs(item, restSeconds), 0) +
    changeSeconds * 1000 * (steps.length - 1);
  const progress = Math.min(1, elapsed / fullMs);
  const side: 'right' | 'left' =
    timer.phase === 'step' && timer.timer.phase !== 'done' && timer.timer.rep >= 2
      ? 'left'
      : 'right';
  const left = Math.max(0, Math.ceil((fullMs - elapsed) / 1000));

  return (
    <div className={`mini-routine is-${timer.phase}`}>
      <video ref={video} className="mini-routine-camera" muted playsInline aria-hidden="true" />
      {live && <StretchSilhouette videoRef={video} id={step.stretch.id} side={side} />}
      <div className="stretch-figure-card mini-routine-card">
        <StretchFigure id={step.stretch.id} />
      </div>
      <button
        type="button"
        className="mini-routine-stop"
        aria-label="스트레칭 그만하기"
        onClick={() => finish(elapsed)}
      >
        <X size={14} aria-hidden="true" />
      </button>
      <div className="mini-routine-bar">
        <div
          className="mini-routine-track"
          role="progressbar"
          aria-label="스트레칭 루틴 진행"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="mini-routine-left">{left}초</span>
      </div>
    </div>
  );
}
