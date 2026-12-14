import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { alertMessage, recommendStretch, type Mode } from '@ecolephant/ai';
import {
  BellRing,
  Crosshair,
  Dumbbell,
  Gauge,
  HardDriveUpload,
  History,
  PictureInPicture2,
  ShieldCheck,
  Timer,
  Turtle,
} from 'lucide-react';
import { Buddy } from '../components/Buddy';
import { useMeasurementMood } from '../components/Mascot';
import { Select } from '../components/Select';
import {
  Button,
  ErrorState,
  formatDuration,
  Modal,
  modeLabel,
  Notice,
  Toggle,
} from '../components/ui';
import { useBackgroundCamera } from '../features/camera/background-camera';
import { airpodsHelperEnabled, useAirPods } from '../features/measurement/airpods/airpods-link';
import { useCameraPipeline } from '../features/measurement/camera-pipeline';
import { measurement } from '../features/measurement/controller';
import { usePolicyCheck } from '../features/measurement/policy';
import { systemAlert } from '../features/measurement/system-alert';
import { useMeasurement } from '../state/measurement';
import { usePreferences } from '../state/preferences';
import { StretchGuide } from '../features/stretching/StretchGuide';
import { useStretchHistory } from '../features/stretching/timer';
import { planFromRecommendation } from '../features/stretching/plan';
import { useStretchSession } from '../features/stretching/useStretchSession';
import { levelLabel, postureLabel } from '../features/measurement/labels';
import { routineEveryLabel } from '../features/measurement/demo-timing';
import {
  closeMiniWindow,
  miniWindowSupported,
  openMiniWindow,
  useMiniWindow,
} from '../features/measurement/MiniWindow';

/** Measurement modes, offered only with the AirPods helper dev flag (DEC-003 testing). */
const modeOptions = (['webcam', 'combined', 'airpods'] as const).map((value) => ({
  value,
  label: modeLabel[value],
}));

export function MeasurePage() {
  const state = useMeasurement();
  const muted = usePreferences((value) => value.muted);
  const setMuted = usePreferences((value) => value.setMuted);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const mood = useMeasurementMood();
  // 알림 뒤 자세가 돌아오면 잠깐(4초) 칭찬하고 코끼리가 물을 뿜는다.
  const [praise, setPraise] = useState(0);
  useEffect(() => {
    if (!state.cheer) return;
    setPraise(state.cheer);
    const id = setTimeout(() => setPraise(0), 4000);
    return () => clearTimeout(id);
  }, [state.cheer]);
  const [notifyPermission, setNotifyPermission] = useState(() => systemAlert.permission());
  /** Browser notification permission is asked only from a click (start, or turning alerts on). */
  const askNotifyPermission = () => {
    if (systemAlert.permission() === 'default')
      void systemAlert.requestPermission().then(setNotifyPermission);
  };
  // Site settings can change while the page is open: read the permission again on focus.
  useEffect(() => {
    const refresh = () => setNotifyPermission(systemAlert.permission());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const [selectedMode, setSelectedMode] = useState<Mode>('webcam');
  const miniOpen = useMiniWindow((value) => value.open);
  const turtleFilter = usePreferences((value) => value.turtleFilter);
  const setTurtleFilter = usePreferences((value) => value.setTurtleFilter);
  const stretchAttempts = useStretchHistory((value) => value.attempts);
  const stretchGuide = useStretchSession();
  const stretch = stretchGuide.plan;
  const running = ['starting', 'active', 'paused', 'recalibrating', 'ending'].includes(state.phase);
  const camera = state.input === 'camera';
  const pipeline = useCameraPipeline();
  const airpods = useAirPods();
  // The page measures with the real camera. The camera is turned on and the baseline taken
  // on the calibration page; the background camera keeps it running here (no preview).
  // With the dev flag `?airpods=helper` the AirPods helper can join (or replace) the camera.
  // Test input (synthetic signals) stays in the controller for automated tests only.
  const helper = airpodsHelperEnabled();
  const mode: Mode = helper ? selectedMode : 'webcam';
  const policyCheck = usePolicyCheck(mode);
  const cameraReady = !camera || (pipeline.status === 'running' && pipeline.hasBaseline);
  // The camera kept on from the calibration page (or during the measurement).
  const cameraOn = useBackgroundCamera((value) => value.on);

  useEffect(() => {
    const current = useMeasurement.getState();
    if (
      current.input !== 'camera' &&
      !['starting', 'active', 'paused', 'recalibrating', 'ending'].includes(current.phase)
    )
      useMeasurement.setState({ input: 'camera', error: null });
  }, []);

  useEffect(() => {
    if (!state.alert || document.hidden) return;
    const alert = state.alert;
    const frame = requestAnimationFrame(() =>
      measurement.confirmScreenAlert(alert.key, alert.stage),
    );
    return () => cancelAnimationFrame(frame);
  }, [state.alert]);

  return (
    <div className="measure-page">
      <div className="page-heading">
        <div>
          <div className="title-with-status">
            <h1>사용자 측정</h1>
            <span className="measure-badge">{camera ? '기준값 검증 전' : '가상 입력'}</span>
          </div>
          <p className="page-description">
            {camera
              ? '웹캠으로 표준 자세에서 얼마나 달라졌는지 판정해요. 기록은 검증 전 연습용으로 저장돼요.'
              : '가상 입력으로 측정·알림·저장 흐름이 잘 이어지는지 확인하는 화면이에요.'}
          </p>
        </div>
        {helper && (
          <div className="measure-mode-select">
            <Select<Mode>
              label="측정 방식"
              value={running ? state.mode : mode}
              disabled={running}
              onChange={setSelectedMode}
              options={modeOptions}
            />
          </div>
        )}
      </div>
      {(() => {
        // 카메라 안내와 개인정보·판정 기준 안내를 코끼리 한 마디로 모음
        const draft =
          policyCheck.status === 'ok' &&
          (!policyCheck.server.release_approved ||
            policyCheck.server.camera_mapping_status !== 'validated');
        const hint =
          camera && !cameraOn && (running ? pipeline.status !== 'running' : !cameraReady)
            ? running
              ? {
                  title: '카메라가 꺼져 있어 지금은 판단 불가로 기록돼요.',
                  body: '표준 자세 등록에서 카메라를 다시 켜 주세요.',
                }
              : pipeline.status === 'running' || pipeline.status === 'loading'
                ? {
                    title: '아직 표준 자세가 없어요.',
                    body: '표준 자세 등록에서 표준 자세를 등록한 뒤 이 화면으로 돌아와 주세요.',
                  }
                : {
                    title: '카메라가 꺼져 있어요.',
                    body: '표준 자세 등록에서 카메라를 켜고 표준 자세를 등록한 뒤 이 화면으로 돌아와 주세요.',
                  }
            : null;
        // 자세 알림과 스트레칭 루틴 차례도 따로 상자를 띄우지 않고 코끼리가 말해 줌
        const alertTalk =
          !hint && state.alert && !stretch
            ? (() => {
                const type = state.latest?.posture_type ?? null;
                return {
                  message: alertMessage(
                    state.alert.stage,
                    type,
                    state.latest?.active_mode ?? 'webcam',
                  ),
                  recommendation: recommendStretch(type, { attempts: stretchAttempts }),
                };
              })()
            : null;
        const praiseTalk = !hint && !alertTalk && !stretch && praise > 0;
        const routineTalk =
          !hint &&
          !alertTalk &&
          !praiseTalk &&
          !stretch &&
          state.routineDue &&
          ['active', 'paused', 'recalibrating'].includes(state.phase);
        return (
          <Buddy mood={praiseTalk ? 'happy' : mood} spray={praise}>
            {alertTalk ? (
              <div className="buddy-row" role="status">
                <div className="buddy-text">
                  <p>{alertTalk.message.title}</p>
                  <p className="buddy-sub">{alertTalk.message.body}</p>
                </div>
                {alertTalk.recommendation && (
                  <button
                    type="button"
                    className="button button-primary buddy-action"
                    onClick={() =>
                      stretchGuide.open(planFromRecommendation(alertTalk.recommendation!))
                    }
                  >
                    <Dumbbell size={16} aria-hidden="true" />
                    {alertTalk.recommendation.stretch.name} 해 보기
                  </button>
                )}
              </div>
            ) : praiseTalk ? (
              <div className="buddy-row buddy-praise" role="status">
                <div className="buddy-text">
                  <p>좋아요! 자세가 돌아왔어요.</p>
                  <p className="buddy-sub">지금처럼 편하게 이어 가요.</p>
                </div>
              </div>
            ) : routineTalk ? (
              <div className="buddy-row" role="status">
                <div className="buddy-text">
                  <p>{routineEveryLabel} 동안 측정했어요.</p>
                  <p className="buddy-sub">1분 남짓 스트레칭으로 목과 어깨를 풀어 볼까요?</p>
                </div>
                <Link to="/stretching" className="button button-primary buddy-action">
                  <Dumbbell size={16} aria-hidden="true" />
                  스트레칭 하기
                </Link>
              </div>
            ) : hint ? (
              <div className="buddy-row">
                <div className="buddy-text">
                  <p>{hint.title}</p>
                  <p className="buddy-sub">{hint.body}</p>
                </div>
                <Link to="/calibration" className="button button-primary buddy-action">
                  <Crosshair size={16} aria-hidden="true" />
                  표준 자세 등록으로
                </Link>
              </div>
            ) : camera ? (
              <>
                <p>영상과 관절점은 이 기기에서만 분석해요.</p>
                <p className="buddy-sub">서버에는 판정 결과와 변화량 숫자만 보내요.</p>
              </>
            ) : (
              <p>가상 입력으로 하는 테스트입니다.</p>
            )}
            {(hint || draft) && (
              <p className="buddy-foot">
                <ShieldCheck size={14} aria-hidden="true" />
                {hint &&
                  camera &&
                  '영상과 관절점은 이 기기에서만 분석하고, 서버에는 판정 결과와 변화량 숫자만 보내요.'}
                {draft && ' 판정 기준은 검증 전 초안이에요.'}
              </p>
            )}
          </Buddy>
        );
      })()}
      {state.error && <Notice kind="error">{state.error}</Notice>}
      {!running && policyCheck.status === 'error' && (
        <ErrorState error={policyCheck.message} retry={policyCheck.retry} />
      )}
      {!running && policyCheck.status === 'blocked' && (
        <Notice kind="error">{policyCheck.message}</Notice>
      )}
      {stretch && (
        <StretchGuide plan={stretch} onStart={stretchGuide.start} onClose={stretchGuide.close} />
      )}
      {state.phase === 'recalibrating' && (
        <Notice>
          표준 자세를 다시 등록하고 있어요. 편한 자세로 3초 동안 가만히 있어 주세요.
          {camera && ` (${Math.round(pipeline.progress * 100)}%)`}
        </Notice>
      )}
      <section className="panel service-panel measure-panel">
        <div className="service-metrics">
          <div
            className={`measure-metric level-${state.phase === 'paused' || state.phase === 'recalibrating' ? 'idle' : (state.latest?.posture_level ?? 'idle')}`}
          >
            <span>
              <Gauge size={16} aria-hidden="true" />
              상태
            </span>
            <strong>
              <i className="measure-level-dot" aria-hidden="true" />
              {state.phase === 'paused'
                ? '일시정지'
                : state.phase === 'recalibrating'
                  ? '표준 자세 다시 등록 중'
                  : state.latest
                    ? `${levelLabel[state.latest.posture_level]}${postureLabel(state.latest.posture_type)}`
                    : '대기'}
            </strong>
          </div>
          <div className="measure-metric">
            <span>
              <Timer size={16} aria-hidden="true" />
              시간
              {state.phase === 'active' && <i className="measure-live" aria-hidden="true" />}
            </span>
            <strong className="measure-number">
              {formatDuration(Math.max(0, state.elapsedMs - state.pausedMs))}
            </strong>
          </div>
          <div className="measure-metric">
            <span>
              <HardDriveUpload size={16} aria-hidden="true" />
              저장 대기
            </span>
            <strong className="measure-number">{state.pending}개</strong>
          </div>
        </div>
        <div className="button-row service-actions">
          {!running && (
            <Button
              disabled={
                policyCheck.status !== 'ok' ||
                !cameraReady ||
                pipeline.calibrating ||
                airpods.calibrating
              }
              onClick={() => {
                if (!muted) askNotifyPermission();
                void measurement.start(mode).catch(() => undefined);
              }}
            >
              {policyCheck.status === 'loading' ? '정책 확인 중' : '시작'}
            </Button>
          )}
          {['active', 'paused'].includes(state.phase) && (
            <Button variant="secondary" onClick={() => measurement.pause()}>
              {state.phase === 'paused' ? '재개' : '일시정지'}
            </Button>
          )}
          {state.phase === 'paused' && (
            <Button
              variant="secondary"
              disabled={state.pending > 550}
              onClick={() => measurement.recalibrate()}
            >
              표준 자세 다시 등록
            </Button>
          )}
          {!state.missingSession &&
            ['active', 'paused', 'recalibrating', 'ending'].includes(state.phase) && (
              <Button
                disabled={state.saving}
                onClick={() => void measurement.finish().catch(() => undefined)}
              >
                {state.saving ? '저장 중' : state.phase === 'ending' ? '저장 재시도' : '종료·저장'}
              </Button>
            )}
          {state.missingSession && (
            <Button
              variant="danger"
              disabled={state.saving}
              onClick={() => setConfirmDiscard(true)}
            >
              측정 정리
            </Button>
          )}
          {/* 오른쪽 끝: 저장된 기록(방금 저장한 세션이 있으면 그 상세) */}
          <span className="measure-actions-end">
            {state.phase === 'completed' && state.session ? (
              <Link
                to="/history/$sessionId"
                params={{ sessionId: state.session.id }}
                className="button button-secondary measure-record-link"
              >
                <History size={16} aria-hidden="true" />
                저장된 기록 보러가기
              </Link>
            ) : (
              <Link to="/history" className="button button-secondary measure-record-link">
                <History size={16} aria-hidden="true" />
                저장된 기록 보러가기
              </Link>
            )}
          </span>
        </div>
        {state.phase === 'starting' && (
          <p className="service-note" role="status">
            시작 중
          </p>
        )}
        {state.memoryFull && <Notice kind="error">저장 연결을 확인해 주세요.</Notice>}
      </section>
      <section className="measure-settings" aria-label="측정 설정">
        <div className="measure-toggles">
          <Toggle
            label="알림"
            icon={<BellRing size={22} />}
            tone="peanut"
            description={
              !muted && notifyPermission === 'denied'
                ? '브라우저 알림이 막혀 있어 이 화면에서만 알려 드려요'
                : '자세가 오래 무너지면 알려 드려요'
            }
            checked={!muted}
            onChange={(on) => {
              if (on) askNotifyPermission();
              setMuted(!on);
            }}
          />
          <Toggle
            label="미니 카메라"
            icon={<PictureInPicture2 size={22} />}
            tone="sky"
            description={
              !miniWindowSupported()
                ? 'Chrome·Edge에서만 쓸 수 있어요'
                : running && camera
                  ? '다른 창 위에 작은 카메라 창을 띄워요'
                  : '카메라로 측정하는 동안 켤 수 있어요'
            }
            checked={miniOpen}
            disabled={!miniWindowSupported() || !(running && camera)}
            onChange={(on) => (on ? void openMiniWindow() : closeMiniWindow())}
          />
          <Toggle
            label="거북이 필터"
            icon={<Turtle size={22} />}
            tone="mint"
            description="나쁜 자세면 거북이가 올라와요"
            checked={turtleFilter}
            onChange={setTurtleFilter}
          />
        </div>
      </section>
      <Modal
        open={state.missingSession && confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="측정 정리"
        description="저장하지 못한 결과가 지워집니다."
      >
        <div className="button-row modal-actions">
          <Button variant="secondary" onClick={() => setConfirmDiscard(false)}>
            취소
          </Button>
          <Button
            variant="danger"
            disabled={state.saving}
            onClick={() => {
              if (measurement.discardMissing()) setConfirmDiscard(false);
            }}
          >
            정리
          </Button>
        </div>
      </Modal>
    </div>
  );
}
