import { useEffect, type ReactNode, type RefObject } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '../../components/ui';
import { formatTiltDeg, guideLabel, policy, type Level } from '@ecolephant/ai';
import { useMeasurement } from '../../state/measurement';
import { useWebcam } from '../camera/useWebcam';
import { useAirPods } from './airpods/airpods-link';
import { cameraPipeline, useCameraPipeline } from './camera-pipeline';
import { GuideSilhouette } from './GuideSilhouette';
import { levelLabel, postureLabel } from './labels';
import { TurtleFilter } from './TurtleFilter';

/**
 * The posture view of the "자세 확인" tab, one layout before and during a measurement: the user's
 * own picture (mirrored, never recorded) with the person-shaped guide and the current state on
 * the left, how far each webcam change is from the standard posture on the right.
 *
 * - `PreviewCamera` (no measurement): turns the webcam on here and runs the guide check, so the
 *   user can sit right before measuring. The bars stay empty.
 * - `LiveCamera` (measuring): shows the stream the measurement already analyses.
 *
 * The webcam values are ratios against the user's own standard posture (draft policy), not
 * angles: no degrees are shown for them. Degrees appear only when AirPods measured them.
 */

interface Band {
  caution: number;
  high: number;
}

/** Scale end: the high line sits at two thirds of the bar. */
const SCALE = 1.5;

/**
 * Where a change value sits on a bar from "same as the standard posture" (0) to past the high
 * line (1). `toward` is the sign that means worse: + for forward, − for the drops.
 * Moving the other way (better than the standard posture) stays at 0.
 */
export function meterPosition(value: number | null, band: Band, toward: 1 | -1) {
  const high = Math.abs(band.high);
  const caution = Math.abs(band.caution);
  const scaleEnd = high * SCALE;
  const worse = value === null ? null : Math.max(0, value * toward);
  const level: Level =
    worse === null ? 'unknown' : worse >= high ? 'high' : worse >= caution ? 'caution' : 'normal';
  return {
    fill: worse === null ? 0 : Math.min(1, worse / scaleEnd),
    caution: caution / scaleEnd,
    high: high / scaleEnd,
    level,
  };
}

const bands = policy.camera_change_thresholds;

function ChangeMeter({
  label,
  value,
  band,
  toward,
}: {
  label: string;
  value: number | null;
  band: Band;
  toward: 1 | -1;
}) {
  const meter = meterPosition(value, band, toward);
  return (
    <div className="live-meter">
      <div className="live-meter-label">
        <span>{label}</span>
        <span className={`live-meter-level level-${meter.level}`}>
          {value === null ? '—' : levelLabel[meter.level]}
        </span>
      </div>
      <div
        className="live-meter-track"
        role="meter"
        aria-label={`${label}, 표준 자세 대비`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(meter.fill * 100)}
        aria-valuetext={value === null ? '값 없음' : levelLabel[meter.level]}
      >
        <span
          className={`live-meter-fill level-${meter.level}`}
          style={{ width: `${meter.fill * 100}%` }}
        />
        <i className="live-meter-mark is-caution" style={{ left: `${meter.caution * 100}%` }} />
        <i className="live-meter-mark is-high" style={{ left: `${meter.high * 100}%` }} />
      </div>
    </div>
  );
}

interface Layout {
  videoRef: RefObject<HTMLVideoElement | null>;
  cameraOn: boolean;
  /** Text over the empty stage when the camera is off. */
  offText: string;
  /** Button or note under the empty-stage text. */
  offAction?: ReactNode;
  status: string;
  level: Level | 'idle';
  forward: number | null;
  drop: number | null;
  noseDrop: number | null;
  angle?: number | null;
  /** Live AirPods tilt for the screen: head down negative, head up positive (2026-12-08). */
  tilt?: number | null;
  /** Under the bars: what they mean now, and the next step. */
  footer: ReactNode;
  /** Drawn over the picture (the turtle filter while measuring). */
  overlay?: ReactNode;
}

function guideHintOf(
  guide: ReturnType<typeof useCameraPipeline.getState>['guide'],
  loading: boolean,
) {
  if (loading) return 'AI 모델을 불러오는 중이에요';
  if (guide === null) return '점선 안에 상체가 들어오게 앉아 주세요';
  return guide === 'ok' ? null : guideLabel[guide];
}

function PostureView(props: Layout) {
  const pipeline = useCameraPipeline();
  // Same person-shaped guide and wording as the standard posture page, shown all the time.
  const guide = props.cameraOn ? pipeline.guide : null;
  const guideHint = props.cameraOn ? guideHintOf(guide, pipeline.status === 'loading') : null;
  return (
    <div className="live-camera">
      <div className={`live-camera-stage level-${props.level}`}>
        <video
          ref={props.videoRef}
          className="live-camera-video"
          muted
          playsInline
          aria-hidden="true"
        />
        {props.cameraOn && (
          <GuideSilhouette videoRef={props.videoRef} mirrored fit={guide === 'ok'} />
        )}
        {props.cameraOn && props.overlay}
        {props.cameraOn ? (
          <span className={`live-camera-status level-${props.level}`} role="status">
            {props.status}
          </span>
        ) : (
          <div className="live-camera-empty">
            <p>{props.offText}</p>
            {props.offAction}
          </div>
        )}
        {guideHint && <span className="live-camera-hint">{guideHint}</span>}
      </div>

      <div className="live-camera-side">
        <h2>표준 자세와 비교</h2>
        {bands && (
          <>
            <ChangeMeter
              label="앞으로 쏠림"
              value={props.forward}
              band={bands.forward}
              toward={1}
            />
            <ChangeMeter label="귀 높이 내려감" value={props.drop} band={bands.drop} toward={-1} />
            <ChangeMeter
              label="코 높이 내려감"
              value={props.noseDrop}
              band={bands.nose_drop}
              toward={-1}
            />
          </>
        )}
        {props.angle != null && (
          <p className="live-camera-angle">
            고개 각도 <strong>{formatTiltDeg(props.tilt ?? -props.angle)}</strong> · AirPods로 측정
          </p>
        )}
        <div className="live-camera-note">{props.footer}</div>
      </div>
    </div>
  );
}

const barNote =
  '막대는 등록한 표준 자세에서 얼마나 벗어났는지예요. 세로선이 주의·높음 기준이에요. 웹캠 값은 목 각도가 아니에요.';
const privacyNote = '영상은 이 기기에서만 분석하고 서버로 보내지 않아요.';

/** Connects the page's playing camera to the measurement analysis (like the calibration page). */
function useAnalysed(camera: ReturnType<typeof useWebcam>) {
  const playing = camera.status === 'playing';
  const { videoRef } = camera;
  useEffect(() => {
    if (!playing) return;
    const element = videoRef.current;
    cameraPipeline.attach(element);
    return () => cameraPipeline.detach(element);
  }, [playing, videoRef]);
}

/**
 * During a camera measurement. The page takes over the stream the measurement is using (and
 * hands it back when leaving), or turns the camera on by itself when there is none, so the
 * picture is there as soon as a measurement runs.
 */
export function LiveCamera() {
  const state = useMeasurement();
  const camera = useWebcam({ keepWhenHidden: true });
  useAnalysed(camera);
  const playing = camera.status === 'playing';
  const requesting = camera.status === 'requesting';
  const { start, status: cameraStatus } = camera;

  useEffect(() => {
    // Only from the untouched state: no retry loop after an error or a refused permission.
    if (cameraStatus === 'idle') void start();
  }, [cameraStatus, start]);

  const paused = state.phase === 'paused' || state.phase === 'recalibrating';
  const latest = paused ? null : state.latest;
  // Whole degrees only, so the view re-renders when the shown number changes, not per sample.
  const tilt = useAirPods((v) =>
    v.hasBaseline && v.tiltDeg !== null ? Math.round(v.tiltDeg) : null,
  );
  const status = paused
    ? state.phase === 'paused'
      ? '일시정지'
      : '표준 자세 다시 등록 중'
    : latest
      ? `${levelLabel[latest.posture_level]}${postureLabel(latest.posture_type)}`
      : '판정 기다리는 중';

  return (
    <>
      <PostureView
        videoRef={camera.videoRef}
        cameraOn={playing}
        offText={
          requesting || cameraStatus === 'idle'
            ? '카메라를 켜는 중이에요'
            : '측정 중이지만 카메라가 꺼져 있어요'
        }
        offAction={
          requesting || cameraStatus === 'idle' ? undefined : (
            <Button onClick={() => void start()}>카메라 다시 켜기</Button>
          )
        }
        status={status}
        level={paused ? 'idle' : (latest?.posture_level ?? 'idle')}
        forward={latest?.camera_forward_change ?? null}
        drop={latest?.camera_drop_change ?? null}
        noseDrop={latest?.camera_nose_drop_change ?? null}
        angle={latest?.display_angle_deg}
        tilt={tilt}
        overlay={<TurtleFilter videoRef={camera.videoRef} />}
        footer={
          <>
            <p>{barNote}</p>
            <p>{privacyNote}</p>
          </>
        }
      />
      {camera.status === 'error' && (
        <p className="field-error" role="alert">
          {camera.message}
        </p>
      )}
    </>
  );
}

/**
 * Before measuring: no camera button. The picture appears when a measurement starts, or when
 * the camera is still on from the calibration page (taken over here, with the guide check).
 */
export function PreviewCamera() {
  // keepWhenHidden: like the calibration page, a stream with a baseline stays on for measuring.
  const camera = useWebcam({ keepWhenHidden: true });
  const pipeline = useCameraPipeline();
  const playing = camera.status === 'playing';
  const { videoRef } = camera;
  useAnalysed(camera);

  return (
    <>
      <PostureView
        videoRef={videoRef}
        cameraOn={playing}
        offText="측정을 시작하면 카메라가 켜져요"
        status={pipeline.guide === 'ok' ? '가이드 안에 잘 앉았어요' : '측정 전'}
        level={pipeline.guide === 'ok' && playing ? 'normal' : 'idle'}
        forward={null}
        drop={null}
        noseDrop={null}
        footer={
          <>
            <p>
              측정을 시작하면 막대가 움직이며 표준 자세에서 얼마나 벗어났는지 보여줘요.
              {pipeline.hasBaseline ? '' : ' 먼저 표준 자세를 등록해 주세요.'}
            </p>
            <p>{privacyNote}</p>
            <div className="button-row">
              {playing && (
                <Button variant="secondary" onClick={() => camera.stop()}>
                  카메라 끄기
                </Button>
              )}
              {pipeline.hasBaseline && (
                <Link to="/measure" className="button button-primary">
                  측정하러 가기
                </Link>
              )}
            </div>
          </>
        }
      />
      {camera.status === 'error' && (
        <p className="field-error" role="alert">
          {camera.message}
        </p>
      )}
      {pipeline.status === 'error' && pipeline.error && (
        <p className="field-error" role="alert">
          {pipeline.error}
        </p>
      )}
    </>
  );
}
