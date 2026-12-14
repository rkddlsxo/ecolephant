import { useEffect, useRef, useState } from 'react';
import { guideLabel, type StretchAttempt } from '@ecolephant/ai';
import { stretchTiming } from '../measurement/demo-timing';
import { Camera, CameraOff, Check, Clock, Info, Monitor } from 'lucide-react';
import { Button } from '../../components/ui';
import { useLiveCamera } from '../camera/background-camera';
import { cameraPipeline, useCameraPipeline } from '../measurement/camera-pipeline';
import { GuideSilhouette } from '../measurement/GuideSilhouette';
import type { GuidePlan } from './plan';
import { StretchFigure } from './StretchFigure';
import { StretchSilhouette } from './StretchSilhouette';
import { Mascot } from '../../components/Mascot';
import { routineAttempts, routineTimer, stepMs } from './timer';

const { restSeconds, changeSeconds } = stretchTiming;

/**
 * Guided stretching: one stretch from a posture alert, or the hourly routine.
 * The drawing to follow sits as a layer over the user's own camera image (mirrored, never
 * recorded). The timer only counts time: it does not judge whether the movement is right.
 *
 * Camera: while measuring, the stream already analysed is shown (hiding it does not stop the
 * measurement). Otherwise the guide can turn on a preview of its own, off until asked so the
 * page never asks for camera permission by itself; it stops when turned off or left.
 *
 * With the camera on, before starting the picture carries the same person-shaped guide as the
 * standard posture page and its framing check (is the upper body inside the outline). Once
 * started the outline takes the shape of the current stretch, as a guide to copy only: nothing
 * checks whether the stretch is done right. The movement drawing sits in a small card.
 */
export function StretchGuide({
  plan,
  onStart,
  onClose,
  closeLabel = '나중에 할게요',
  camera = true,
  titleOutside = false,
}: {
  plan: GuidePlan;
  /** Pressed start: the measurement pauses from here. */
  onStart?: () => void;
  /** Stretches reached, oldest first; empty when the user closed the guide before starting. */
  onClose: (attempts: StretchAttempt[]) => void;
  /** Close button before starting; null hides it (a guide that is always on the page). */
  closeLabel?: string | null;
  /** false: no camera button, the drawing alone (the phone app). */
  camera?: boolean;
  /** true: the page shows the routine's name, line and length (the elephant says them), so the
   *  guide keeps only the order of the stretches. */
  titleOutside?: boolean;
}) {
  const { routine, steps, tip, caution } = plan;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const video = useRef<HTMLVideoElement>(null);
  const live = useLiveCamera((value) => value.stream);
  const [cameraWanted, setCameraWanted] = useState(() => useLiveCamera.getState().stream !== null);
  const [own, setOwn] = useState<MediaStream | null>(null);
  const [cameraProblem, setCameraProblem] = useState<string | null>(null);

  // A preview of the guide's own, only when asked for and no analysed stream is there.
  useEffect(() => {
    if (!cameraWanted || live) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setCameraProblem('이 브라우저에서는 카메라를 켤 수 없어요.');
      setCameraWanted(false);
      return;
    }
    media
      .getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then((value) => {
        if (cancelled) value.getTracks().forEach((track) => track.stop());
        else {
          stream = value;
          setOwn(value);
          setCameraProblem(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCameraProblem('카메라를 켜지 못했어요. 주소창에서 카메라 권한을 확인해 주세요.');
        setCameraWanted(false);
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      setOwn(null);
    };
  }, [cameraWanted, live]);

  const shown = cameraWanted ? (live ?? own) : null;
  const cameraShown = shown !== null;
  const pipeline = useCameraPipeline();
  const guideHint = !cameraShown
    ? null
    : pipeline.status === 'loading'
      ? 'AI 모델을 불러오는 중이에요'
      : pipeline.guide === null
        ? '점선 안에 상체가 들어오게 앉아 주세요'
        : pipeline.guide === 'ok'
          ? '점선 안에 잘 들어왔어요'
          : guideLabel[pipeline.guide];

  // The guide's own preview is analysed for the framing check, like the posture check page.
  // An analysed (measuring) stream already is, wherever it plays.
  useEffect(() => {
    const element = video.current;
    if (!own || !element) return;
    cameraPipeline.attach(element);
    return () => cameraPipeline.detach(element);
  }, [own]);
  useEffect(() => {
    const element = video.current;
    if (!element || !shown) return;
    element.srcObject = shown;
    void element.play().catch(() => undefined);
    // Only detach: an analysed stream keeps being used by the measurement.
    return () => {
      element.srcObject = null;
    };
  }, [shown]);

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, [startedAt]);

  const elapsed = startedAt === null ? null : now - startedAt;
  const timer = routineTimer(elapsed ?? 0, steps, restSeconds, changeSeconds);
  const finished = elapsed !== null && timer.phase === 'done';
  const index = timer.phase === 'done' ? steps.length - 1 : timer.index;
  const { stretch, holdSeconds } = steps[index];
  const close = () => onClose(routineAttempts(elapsed, steps, restSeconds, changeSeconds));

  /** 동작마다 걸리는 시간: 그 구간 안에서 얼마나 찼는지 계산용 (구간 길이는 모두 같음) */
  const spans = steps.map((step) => stepMs(step, restSeconds));
  const bounds = steps.map((_, at) => at / steps.length);
  // Neck side stretch: right first, then left (its steps say so).
  const side: 'right' | 'left' =
    timer.phase === 'step' && timer.timer.phase !== 'done' && timer.timer.rep >= 2
      ? 'left'
      : 'right';
  const ring = ringProgress(timer, steps, restSeconds, changeSeconds);
  const progress = routineProgress(spans, index, timer, finished);
  const mode =
    elapsed === null
      ? 'ready'
      : timer.phase === 'done'
        ? 'done'
        : timer.phase === 'change' || (timer.phase === 'step' && timer.timer.phase === 'rest')
          ? 'rest'
          : 'hold';
  const start = () => {
    setStartedAt(performance.now());
    onStart?.();
  };

  return (
    <section
      className={`panel stretch-guide ${routine ? 'has-routine' : ''}`}
      aria-labelledby="stretch-guide-title"
    >
      {routine && (
        <header className={`stretch-head ${titleOutside ? 'is-order-only' : ''}`}>
          {!titleOutside && (
            <>
              <div>
                <p className="stretch-eyebrow">{routine.title}</p>
                <p className="stretch-message">{routine.message}</p>
              </div>
              <span className="stretch-duration">
                <Clock size={15} aria-hidden="true" />약 {durationLabel(routine.totalSeconds)}
              </span>
            </>
          )}
          {/* 루틴 전체가 한 줄 길: 지나온 만큼 파랗게 차오르고, 동작 사이에는 작은 점 */}
          <div className="stretch-track" aria-hidden="true">
            <span className="stretch-track-fill" style={{ width: `${progress * 100}%` }} />
            {bounds.slice(1).map((at) => (
              <i key={at} className="stretch-track-tick" style={{ left: `${at * 100}%` }} />
            ))}
            <span className="stretch-track-knob" style={{ left: `${progress * 100}%` }} />
          </div>
          <ol
            className="stretch-stepper"
            aria-label="루틴 순서"
            style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
          >
            {steps.map((step, position) => (
              <li
                key={`${step.stretch.id}-${position}`}
                aria-current={position === index && !finished ? 'step' : undefined}
                className={
                  position < index || finished ? 'is-done' : position === index ? 'is-current' : ''
                }
              >
                <span className="stretch-stepper-name">
                  {(position < index || finished) && (
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  )}
                  {step.stretch.name}
                </span>
                <span className="stretch-stepper-meta">
                  {step.holdSeconds}초 × {step.reps}번
                </span>
              </li>
            ))}
          </ol>
        </header>
      )}

      <div className="stretch-visual">
        <div className="stretch-stage">
          <video
            ref={video}
            className={`stretch-camera ${cameraShown ? '' : 'is-off'}`}
            muted
            playsInline
            aria-hidden="true"
          />
          {cameraShown ? (
            <>
              {elapsed === null ? (
                <GuideSilhouette videoRef={video} mirrored fit={pipeline.guide === 'ok'} />
              ) : (
                <StretchSilhouette videoRef={video} id={stretch.id} side={side} />
              )}
              {elapsed === null && guideHint && (
                <span
                  className={`stretch-fit-hint ${pipeline.guide === 'ok' ? 'is-fit' : ''}`}
                  role="status"
                >
                  {guideHint}
                </span>
              )}
              <div className="stretch-figure-card">
                <StretchFigure id={stretch.id} />
                <span>이 자세를 따라 해 보세요</span>
              </div>
            </>
          ) : (
            <div className="stretch-figure-layer">
              <StretchFigure id={stretch.id} />
              <span className="stretch-buddy">
                <span>이 자세를 따라 해 보세요</span>
              </span>
            </div>
          )}
          {camera && (
            <button
              type="button"
              className="stretch-camera-toggle"
              aria-pressed={cameraWanted}
              title={
                live ? '측정용 카메라는 그대로 켜져 있고, 이 화면에서만 보였다 숨겨요' : undefined
              }
              onClick={() => setCameraWanted((value) => !value)}
            >
              {cameraWanted ? (
                <CameraOff size={15} aria-hidden="true" />
              ) : (
                <Camera size={15} aria-hidden="true" />
              )}
              {cameraWanted ? '카메라 끄기' : '카메라 켜기'}
            </button>
          )}
        </div>
      </div>

      <div className="stretch-body">
        {/* Every stretch of the routine sits in the same cell and only the current one shows,
            so the block keeps the height of the longest and nothing jumps between stretches. */}
        <div className="stretch-detail">
          {steps.map((step, position) => {
            const current = position === index;
            const Title = current ? 'h2' : 'p';
            return (
              <div
                key={`${step.stretch.id}-${position}`}
                className={`stretch-detail-item ${current ? 'is-current' : ''}`}
                aria-hidden={current ? undefined : true}
              >
                <div className="stretch-detail-head">
                  <Title
                    id={current ? 'stretch-guide-title' : undefined}
                    className="stretch-detail-title"
                  >
                    {step.stretch.name}
                  </Title>
                  <p className="stretch-plan">
                    {step.reps === 1
                      ? `${step.holdSeconds}초 동안 해요`
                      : `${step.holdSeconds}초씩 ${step.reps}번 해요`}
                  </p>
                </div>
                {step.eased && (
                  <p className="stretch-eased">
                    지난번에 끝까지 못 해서 {step.holdSeconds}초로 줄였어요
                  </p>
                )}
                <ol className="stretch-steps">
                  {step.stretch.steps.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>

        {mode === 'done' && (
          <div className="stretch-done" role="status">
            <Mascot size={64} mood="happy" spray={1} />
            <div className="stretch-done-text">
              <strong>
                {durationLabel(steps.reduce((sum, step) => sum + step.holdSeconds * step.reps, 0))}{' '}
                동안 풀었어요
              </strong>
              <span>{[...new Set(steps.map((step) => step.stretch.name))].join(', ')}</span>
            </div>
          </div>
        )}
        <div className={`stretch-timer is-${mode}`}>
          <div className="stretch-timer-readout" role="timer" aria-live="polite">
            <span className="stretch-ring">
              <svg viewBox="0 0 64 64" aria-hidden="true">
                <circle className="stretch-ring-track" cx="32" cy="32" r="28" />
                <circle
                  className="stretch-ring-fill"
                  cx="32"
                  cy="32"
                  r="28"
                  pathLength="100"
                  strokeDasharray="100"
                  strokeDashoffset={100 - ring * 100}
                />
              </svg>
              {mode === 'done' ? (
                <Check size={26} strokeWidth={2.6} aria-hidden="true" />
              ) : (
                <strong>
                  {elapsed === null
                    ? holdSeconds
                    : timer.phase === 'change'
                      ? timer.remaining
                      : timer.phase === 'step' && timer.timer.phase !== 'done'
                        ? timer.timer.remaining
                        : 0}
                  <small>초</small>
                </strong>
              )}
            </span>
            <span className="stretch-timer-text">
              {elapsed === null ? (
                <>
                  <strong>준비되면 시작해요</strong>
                  <span>하는 동안 측정은 잠시 멈춰요</span>
                </>
              ) : timer.phase === 'change' ? (
                <>
                  <strong>다음 동작 준비</strong>
                  <span>다음 · {stretch.name}</span>
                </>
              ) : timer.phase === 'step' && timer.timer.phase === 'hold' ? (
                <>
                  <strong>
                    유지 중 · {timer.timer.rep}/{timer.timer.reps}회
                  </strong>
                  <span>숨은 편하게 쉬어요</span>
                </>
              ) : timer.phase === 'step' && timer.timer.phase === 'rest' ? (
                <>
                  <strong>
                    쉬는 중 · 다음 {timer.timer.rep + 1}/{timer.timer.reps}회
                  </strong>
                  <span>힘을 빼고 잠깐 쉬어요</span>
                </>
              ) : (
                <>
                  <strong>다 했어요</strong>
                  <span>수고했어요. 측정 중이었다면 다시 이어 가요</span>
                </>
              )}
            </span>
          </div>
          <div className="stretch-timer-actions">
            {startedAt === null && <Button onClick={start}>시작</Button>}
            {finished ? (
              <Button onClick={close}>마치기</Button>
            ) : startedAt !== null ? (
              <Button variant="secondary" onClick={close}>
                그만하기
              </Button>
            ) : (
              closeLabel !== null && (
                <Button variant="ghost" onClick={close}>
                  {closeLabel}
                </Button>
              )
            )}
          </div>
        </div>

        {tip && (
          <p className="stretch-tip">
            <Monitor size={16} aria-hidden="true" />
            {tip}
          </p>
        )}
        <p className="stretch-caution">
          <Info size={16} aria-hidden="true" />
          {caution}
        </p>
        {camera && !cameraShown && (
          <p className="stretch-camera-off">
            <Camera size={16} aria-hidden="true" />
            {cameraProblem ?? '카메라가 꺼져 있어도 그림을 보고 따라 할 수 있어요'}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * 루틴 전체에서 지나온 비율. 길은 동작마다 같은 길이로 나뉘고, 끝난 동작 구간은 다 채우고
 * 지금 동작 구간은 그 안에서 지난 시간만큼(유지와 사이 쉼 포함) 채운다.
 * 동작 사이 준비 시간은 다음 동작 구간의 시작점에 머문다.
 */
export function routineProgress(
  spans: readonly number[],
  current: number,
  timer: ReturnType<typeof routineTimer>,
  finished: boolean,
) {
  if (finished || timer.phase === 'done') return 1;
  const inStep = timer.phase === 'step' ? Math.min(1, timer.stepMs / (spans[current] || 1)) : 0;
  return (current + inStep) / spans.length;
}

/** "85초" → "1분 25초". */
export function durationLabel(seconds: number) {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  if (minutes === 0) return `${rest}초`;
  return rest === 0 ? `${minutes}분` : `${minutes}분 ${rest}초`;
}

/** How full the ring is: the current hold, rest or change pause (0 before start, 1 when done). */
function ringProgress(
  timer: ReturnType<typeof routineTimer>,
  steps: GuidePlan['steps'],
  rest: number,
  change: number,
) {
  if (timer.phase === 'done') return 1;
  if (timer.phase === 'change') return 1 - timer.remaining / change;
  const holdMs = steps[timer.index].holdSeconds * 1000;
  const inCycle = timer.stepMs % (holdMs + rest * 1000);
  return inCycle < holdMs ? inCycle / holdMs : (inCycle - holdMs) / (rest * 1000);
}
