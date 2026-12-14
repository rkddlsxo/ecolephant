import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { calibrationTips, guideLabel } from '@ecolephant/ai';
import { Button } from '../../components/ui';
import { AirPodsDevStatus } from './airpods/AirPodsDevStatus';
import { airpodsHelperEnabled, airpodsLink } from './airpods/airpods-link';
import {
  cameraPipeline,
  restartLabel,
  useCameraPipeline,
  type PipelineView,
} from './camera-pipeline';

/** Guide check result as one line of text (no layout change; the silhouette is drawn by the page). */
function guideText(guide: PipelineView['guide']) {
  if (guide === null) return null;
  return guide === 'ok' ? '가이드 안에 잘 앉았어요.' : guideLabel[guide];
}

/**
 * Start / progress / result of the 3 s baseline calibration on the real camera.
 * Shared by the calibration page and the measurement page.
 */
export function CalibrationControl({ disabled = false }: { disabled?: boolean }) {
  const view = useCameraPipeline();
  const ready = view.status === 'running';
  // On the dev server the AirPods section is always shown so the helper can be connected from
  // here; connecting (or `?airpods=helper`) turns the AirPods path on for the tab. When it
  // streams, the AirPods baseline is taken together with the camera one.
  const helper = airpodsHelperEnabled() || import.meta.env.DEV;
  // 등록이 막 끝난 순간: 진행 카드를 잠깐(1.8초) "다 됐어요"로 두고 카메라 테두리를 한 번 반짝인다.
  const [justDone, setJustDone] = useState(false);
  const wasCalibrating = useRef(view.calibrating);
  useEffect(() => {
    const ended = wasCalibrating.current && !view.calibrating;
    wasCalibrating.current = view.calibrating;
    if (!ended || !view.hasBaseline) return;
    setJustDone(true);
    const root = document.documentElement;
    root.classList.add('calibration-flash');
    const id = setTimeout(() => {
      setJustDone(false);
      root.classList.remove('calibration-flash');
    }, 1800);
    return () => {
      clearTimeout(id);
      root.classList.remove('calibration-flash');
    };
  }, [view.calibrating, view.hasBaseline]);
  const begin = () => {
    cameraPipeline.beginCalibration();
    if (helper) airpodsLink.beginCalibration();
  };
  if (justDone && !view.calibrating)
    return (
      <div className="calibration-progress is-running is-done" role="status">
        <div className="calibration-run">
          <p className="calibration-run-head">
            <strong>표준 자세를 등록했어요</strong>
            <span className="calibration-run-percent">100%</span>
          </p>
          <div className="calibration-track" aria-hidden="true">
            <span className="calibration-track-fill" style={{ width: '100%' }} />
            <i className="calibration-track-tick" style={{ left: '33.333%' }} />
            <i className="calibration-track-tick" style={{ left: '66.667%' }} />
            <span className="calibration-track-knob" style={{ left: '100%' }} />
          </div>
        </div>
      </div>
    );
  if (view.calibrating)
    return (
      <div className="calibration-progress is-running" role="status">
        <div className="calibration-run">
          <p className="calibration-run-head">
            <strong>편한 자세로 가만히 있어 주세요</strong>
            <span className="calibration-run-percent">{Math.round(view.progress * 100)}%</span>
          </p>
          {/* 3초를 1초씩 나눈 길: 지나온 길은 점무늬, 지금 위치엔 코끼리 */}
          <div
            className="calibration-track"
            role="progressbar"
            aria-label="표준 자세 등록 진행"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.progress * 100)}
          >
            <span className="calibration-track-fill" style={{ width: `${view.progress * 100}%` }} />
            <i className="calibration-track-tick" style={{ left: '33.333%' }} />
            <i className="calibration-track-tick" style={{ left: '66.667%' }} />
            <span
              className="calibration-track-knob"
              style={{ left: `${view.progress * 100}%` }}
              aria-hidden="true"
            />
          </div>
          {(view.lastRestart || (view.guide && view.guide !== 'ok')) && (
            <p className="calibration-run-warn">
              {view.lastRestart ? restartLabel[view.lastRestart] : guideText(view.guide)}
            </p>
          )}
        </div>
        {helper && <AirPodsDevStatus />}
      </div>
    );
  return (
    <div className="calibration-progress">
      <Button className="calibration-start" disabled={disabled || !ready} onClick={begin}>
        {view.hasBaseline ? '표준 자세 다시 등록' : '등록 시작'}
      </Button>
      {view.hasBaseline ? (
        <p className="calibration-pending">
          <CheckCircle2 size={14} aria-hidden="true" />
          표준 자세를 등록했어요. 이 기기 안에만 보관하고 서버로 보내지 않아요.
        </p>
      ) : !ready ? (
        <p className="calibration-pending">
          <Info size={14} aria-hidden="true" />
          {view.status === 'loading'
            ? 'AI 모델을 불러오는 중이에요.'
            : '카메라를 켜면 등록을 시작할 수 있어요.'}
        </p>
      ) : (
        <div className="calibration-guide">
          <p className="calibration-pending">
            <Info size={14} aria-hidden="true" />
            바른 자세를 표준 자세로 등록해요. 시작 전에 확인해 주세요.
          </p>
          <ul className="calibration-tips">
            {calibrationTips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          {guideText(view.guide) && (
            <p className="calibration-pending" role="status">
              {guideText(view.guide)}
            </p>
          )}
        </div>
      )}
      {helper && <AirPodsDevStatus />}
    </div>
  );
}
