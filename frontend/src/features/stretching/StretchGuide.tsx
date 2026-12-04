import { useEffect, useRef, useState } from 'react';
import type { StretchAttempt, StretchRecommendation } from '@ecolephant/ai';
import { Info } from 'lucide-react';
import { Button } from '../../components/ui';
import { heldCameraStream } from '../camera/background-camera';
import { StretchFigure } from './StretchFigure';
import { attemptFrom, stretchTimer } from './timer';

/**
 * Guided stretch shown from a posture alert (stage 1 of the stretching feature).
 * The user's own camera image (mirrored, never recorded) sits next to the drawing to follow.
 * The timer only counts time: it does not judge whether the movement is right.
 */
export function StretchGuide({
  recommendation,
  onClose,
}: {
  recommendation: StretchRecommendation;
  /** `attempt` is null when the user closed the guide before starting. */
  onClose: (attempt: StretchAttempt | null) => void;
}) {
  const { stretch, holdSeconds, eased, tip, caution } = recommendation;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const video = useRef<HTMLVideoElement>(null);
  const [cameraShown, setCameraShown] = useState(false);

  useEffect(() => {
    const stream = heldCameraStream();
    const element = video.current;
    if (!stream || !element) return;
    element.srcObject = stream;
    void element.play().catch(() => undefined);
    setCameraShown(true);
    // Only detach: the stream belongs to the background camera and keeps being analysed.
    return () => {
      element.srcObject = null;
    };
  }, []);

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, [startedAt]);

  const elapsed = startedAt === null ? 0 : now - startedAt;
  const timer = stretchTimer(elapsed, holdSeconds, stretch.reps);
  const finished = startedAt !== null && timer.phase === 'done';
  const stop = () =>
    onClose(
      startedAt === null ? null : attemptFrom(stretch.id, elapsed, holdSeconds, stretch.reps),
    );

  return (
    <section className="panel stretch-guide" aria-labelledby="stretch-guide-title">
      <div className="stretch-stage">
        <video
          ref={video}
          className={`stretch-camera ${cameraShown ? '' : 'is-off'}`}
          muted
          playsInline
          aria-hidden="true"
        />
        {!cameraShown && (
          <p className="stretch-camera-off">카메라가 꺼져 있어도 그림을 보고 따라 할 수 있어요</p>
        )}
        <div className="stretch-figure-card">
          <StretchFigure id={stretch.id} />
          <span>이 자세를 따라 해 보세요</span>
        </div>
      </div>

      <div className="stretch-body">
        <h2 id="stretch-guide-title">스트레칭 · {stretch.name}</h2>
        <p className="stretch-plan">
          {holdSeconds}초 유지 × {stretch.reps}회
          {eased && ` · 지난번에 끝까지 못 해서 ${holdSeconds}초로 줄였어요`}
        </p>
        <ol className="stretch-steps">
          {stretch.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>

        <div className="stretch-timer" role="timer" aria-live="polite">
          {startedAt === null ? (
            <span>준비되면 시작을 눌러 주세요. 측정은 잠시 멈춰 있어요.</span>
          ) : timer.phase === 'hold' ? (
            <>
              <strong>{timer.remaining}초</strong>
              <span>
                유지 중 · {timer.rep}/{timer.reps}회
              </span>
            </>
          ) : timer.phase === 'rest' ? (
            <>
              <strong>{timer.remaining}초</strong>
              <span>
                쉬는 중 · 다음 {timer.rep + 1}/{timer.reps}회
              </span>
            </>
          ) : (
            <span>다 했어요. 측정을 이어 갈게요.</span>
          )}
        </div>

        {tip && <p className="stretch-tip">{tip}</p>}
        <p className="stretch-caution">
          <Info size={16} aria-hidden="true" />
          {caution}
        </p>

        <div className="button-row">
          {startedAt === null && (
            <Button onClick={() => setStartedAt(performance.now())}>시작</Button>
          )}
          {finished ? (
            <Button
              onClick={() => onClose(attemptFrom(stretch.id, elapsed, holdSeconds, stretch.reps))}
            >
              측정 이어 가기
            </Button>
          ) : (
            <Button variant="secondary" onClick={stop}>
              {startedAt === null ? '나중에 할게요' : '그만하기'}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
