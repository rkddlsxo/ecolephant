import { useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { create } from 'zustand';
import { alertMessage } from '@ecolephant/ai';
import { formatDuration } from '../../components/ui';
import { useMeasurement, type Phase } from '../../state/measurement';
import { useLiveCamera } from '../camera/background-camera';
import { MiniRoutineAsk, MiniRoutinePlayer, useMiniRoutine } from './MiniRoutine';
import { levelLabel, postureLabel } from './labels';
import { TurtleFilter } from './TurtleFilter';

/**
 * Mini window while measuring (Document Picture-in-Picture, Chrome and Edge), like the small
 * call window of a video chat app: it stays on top of other apps and shows the user's camera,
 * the current posture state, the measured time and the posture alert.
 *
 * - Opens from the button on the measure page, or by itself when the user switches tabs while a
 *   camera measurement runs (Chrome's automatic picture-in-picture for camera pages,
 *   `enterpictureinpicture`). Whether it also opens when switching to another app is up to the
 *   browser.
 * - The camera image only moves between windows of this browser. Nothing new is sent anywhere.
 * - Showing the alert here is not recorded as a delivery (no channel for it yet).
 */

interface DocumentPictureInPicture {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  readonly window: Window | null;
}

const RUNNING: Phase[] = ['starting', 'active', 'paused', 'recalibrating', 'ending'];

function pipApi(): DocumentPictureInPicture | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPictureInPicture })
    .documentPictureInPicture;
  return api ?? null;
}

export function miniWindowSupported() {
  return pipApi() !== null;
}

export const useMiniWindow = create<{ open: boolean }>(() => ({ open: false }));

let current: { win: Window; root: Root } | null = null;

/** Copies the page's styles so the mini window looks like the app. */
function copyStyles(target: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = target.createElement('style');
      style.textContent = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      target.head.appendChild(style);
    } catch {
      if (!sheet.href) continue;
      const link = target.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      target.head.appendChild(link);
    }
  }
}

/**
 * Opens the mini window. Browsers allow it only from a click or from the automatic
 * picture-in-picture action. Returns false when it could not open.
 */
export async function openMiniWindow(): Promise<boolean> {
  const api = pipApi();
  if (!api) return false;
  if (current) return true;
  let win: Window;
  try {
    win = await api.requestWindow({ width: 300, height: 240 });
  } catch {
    return false;
  }
  copyStyles(win.document);
  win.document.title = '자세 측정 중';
  win.document.documentElement.lang = 'ko';
  const container = win.document.createElement('div');
  container.className = 'mini-window-root';
  win.document.body.appendChild(container);
  const root = createRoot(container);
  root.render(<MiniWindowView />);
  current = { win, root };
  useMiniWindow.setState({ open: true });
  win.addEventListener('pagehide', () => {
    root.unmount();
    if (current?.win === win) current = null;
    useMiniWindow.setState({ open: false });
  });
  return true;
}

export function closeMiniWindow() {
  current?.win.close();
}

/** 미니 창 문서는 about:blank라서 그림 주소는 이 앱 주소로 고정 */
const mascotUrl =
  typeof location === 'undefined' ? '/mascot.png' : new URL('/mascot.png', location.origin).href;

function MiniWindowView() {
  const state = useMeasurement();
  const liveStream = useLiveCamera((value) => value.stream);
  const cameraOn = liveStream !== null;
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    const stream = liveStream;
    if (!element) return;
    element.srcObject = stream;
    if (stream) void element.play().catch(() => undefined);
    return () => {
      // Only detach: the stream belongs to the background camera and keeps being analysed.
      element.srcObject = null;
    };
  }, [liveStream]);

  const routineDue = state.routineDue && state.phase === 'active';
  const routineOn = useMiniRoutine((value) => value.plan !== null);
  const level = state.phase === 'paused' ? null : (state.latest?.posture_level ?? null);
  const status =
    state.phase === 'paused'
      ? '일시정지'
      : state.phase === 'recalibrating'
        ? '표준 자세 다시 등록 중'
        : state.latest
          ? `${levelLabel[state.latest.posture_level]}${postureLabel(state.latest.posture_type)}`
          : '대기';
  const alert = state.alert
    ? alertMessage(
        state.alert.stage,
        state.latest?.posture_type ?? null,
        state.latest?.active_mode ?? 'webcam',
      )
    : null;

  return (
    <div
      className={`mini-window ${state.alert ? `is-alert stage-${state.alert.stage}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <video ref={video} className="mini-window-camera" muted playsInline aria-hidden="true" />
      {cameraOn && <TurtleFilter videoRef={video} />}
      {!cameraOn && (
        <div className="mini-window-empty">
          <img src={mascotUrl} alt="" width={56} height={56} />
          <p className="mini-window-off">카메라가 꺼져 있어요</p>
        </div>
      )}
      {/* 알림은 코끼리가 노란 말풍선으로 (앱의 다른 화면과 같은 말투) */}
      {!alert && routineDue && !routineOn && <MiniRoutineAsk mascotUrl={mascotUrl} />}
      {routineOn && <MiniRoutinePlayer />}
      {alert && (
        <div className="mini-window-alert">
          <img src={mascotUrl} alt="" width={40} height={40} />
          <p>
            <strong>{alert.title}</strong>
            {alert.body}
          </p>
        </div>
      )}
      <div className="mini-window-bar">
        <span className={`mini-window-dot level-${level ?? 'idle'}`} aria-hidden="true" />
        <span className="mini-window-status">{status}</span>
        <span className="mini-window-time">
          {formatDuration(Math.max(0, state.elapsedMs - state.pausedMs))}
        </span>
      </div>
    </div>
  );
}

/**
 * While a camera measurement runs, let the browser open the mini window by itself when the user
 * switches away (Chrome: automatic picture-in-picture for pages using the camera). The mini
 * window closes when the measurement ends.
 */
function setAutoOpen(on: boolean) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const session = navigator.mediaSession as MediaSession & {
    setActionHandler(action: string, handler: (() => void) | null): void;
  };
  try {
    session.setActionHandler('enterpictureinpicture', on ? () => void openMiniWindow() : null);
  } catch {
    // The browser does not know this action: only the button opens the mini window.
  }
}

let wasRunning = false;
if (typeof window !== 'undefined' && miniWindowSupported()) {
  useMeasurement.subscribe((state) => {
    const running = state.input === 'camera' && RUNNING.includes(state.phase);
    if (running === wasRunning) return;
    wasRunning = running;
    setAutoOpen(running);
    if (!running) closeMiniWindow();
  });
}
