import {
  advanceAlerts,
  alertMessage,
  closeAlert,
  confirmDelivery,
  demoObservation,
  deriveWindow,
  initialAlerts,
  policy,
  recommendStretch,
} from '@ecolephant/ai';
import type { ActiveMode, AlertCommand, DerivedWindow, Mode } from '@ecolephant/ai';
import { api, errorMessage, isMissingSession } from '../../api/client';
import type { EventPayload, Sample, Session, SessionCreate, SessionEvent } from '../../api/client';
import { queryClient } from '../../api/query';
import {
  airpodsHelperEnabled,
  airpodsLink,
  combineObservation,
  startProblem,
} from './airpods/airpods-link';
import { backgroundProbe } from './background-probe';
import { pageOutOfView, systemAlert, type SystemAlertResult } from './system-alert';
import { cameraPipeline } from './camera-pipeline';
import { DEMO_ROUTINE_MS, demoTiming } from './demo-timing';
import { initialMeasurement, useMeasurement } from '../../state/measurement';
import { usePreferences } from '../../state/preferences';

/** No alert.overlay.result within this time counts as a failed screen-edge alert (ADR-0005). */
const OVERLAY_RESULT_TIMEOUT_MS = 3000;

/** Hourly stretch routine: every hour of actual measuring time (ai stretching.ts, 2026-12-04). */
const HOURLY_ROUTINE_MS = 60 * 60 * 1000;

/**
 * `?routine=1m` (development only) shows the routine after one minute, for checking the screen.
 * VITE_DEMO_TIMING=1 shortens it to 10 s for demos.
 */
export function hourlyRoutineEveryMs(
  search: string = typeof location === 'undefined' ? '' : location.search,
  dev: boolean = import.meta.env.DEV,
  demo: boolean = demoTiming,
): number {
  if (demo) return DEMO_ROUTINE_MS;
  return dev && new URLSearchParams(search).get('routine') === '1m' ? 60_000 : HOURLY_ROUTINE_MS;
}

const sensorCount: Record<ActiveMode, number> = { none: 0, webcam: 1, airpods: 1, combined: 2 };

/**
 * 쓸 수 있는 센서가 줄면 끊김, 늘면 복구. 수가 같은 채 바뀌면(웹캠↔AirPods) 이전 센서가
 * 끊긴 것이므로 끊김으로 기록함.
 */
export function modeChangeReason(previous: ActiveMode, current: ActiveMode) {
  return sensorCount[current] > sensorCount[previous] ? 'sensor_restored' : 'sensor_lost';
}

function confirmedBatch(
  value: unknown,
  count: number,
  lastSequence: number,
  acknowledgement: 'acknowledged_through_seq' | 'acknowledged_through_event_seq',
) {
  const receipt = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const validNumber = (number: unknown): number is number =>
    typeof number === 'number' && Number.isSafeInteger(number) && number >= 0;
  const accepted = receipt.accepted_count;
  const duplicate = receipt.duplicate_count;
  const through = receipt[acknowledgement];
  if (
    !validNumber(accepted) ||
    !validNumber(duplicate) ||
    !validNumber(through) ||
    accepted + duplicate !== count ||
    through < lastSequence
  )
    throw new Error('저장 확인에 실패했습니다. 다시 시도해 주세요.');
}

class MeasurementController {
  private timer: ReturnType<typeof setInterval> | null = null;
  private origin = 0;
  private cursor = 0;
  private sequence = 0;
  private eventSequence = 0;
  private samples: DerivedWindow[] = [];
  /**
   * Hourly stretch routine (ai `chooseHourlyRoutine`): windows of the hour being collected and
   * their actual measuring time, pauses left out like the time on screen. Kept apart from
   * `samples`, which empty after every upload. Memory only, never sent.
   */
  private hourWindows: DerivedWindow[] = [];
  private hourMs = 0;
  /** Actual measuring time between two routines. `?routine=1m` shortens it in development. */
  routineEveryMs = hourlyRoutineEveryMs();
  private events: SessionEvent[] = [];
  private alerts = initialAlerts();
  private alertIds = new Map<number, string>();
  private confirmed = new Set<string>();
  /** `key:stage` already counted as delivered by any channel (screen or helper overlay). */
  private delivered = new Set<string>();
  /** Screen-edge alert requests waiting for the helper's answer (ADR-0005). */
  private overlayRequests = new Map<
    string,
    { key: number; stage: 1 | 2; timer: ReturnType<typeof setTimeout> }
  >();
  private overlayActive = false;
  private lastMode: ActiveMode = 'combined';
  private flushPromise: Promise<void> | null = null;
  private finishPromise: Promise<Session | undefined> | null = null;
  private finalTarget: number | null = null;
  private endingFrom: 'active' | 'paused' | 'recalibrating' | null = null;
  private calibrationUntil: number | null = null;
  private starting: { body: SessionCreate; key: string; origin: number } | null = null;
  private flushAt = 0;
  private unavailableUntil = 0;

  reset({ preservePendingStart = false }: { preservePendingStart?: boolean } = {}) {
    const { phase, saving } = useMeasurement.getState();
    if (!['idle', 'completed'].includes(phase) || saving || this.flushPromise || this.finishPromise)
      return false;
    return this.clear(preservePendingStart);
  }

  discardMissing() {
    const { phase, missingSession, saving } = useMeasurement.getState();
    if (phase !== 'ending' || !missingSession || saving || this.flushPromise || this.finishPromise)
      return false;
    return this.clear(false);
  }

  private clear(preservePendingStart: boolean) {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.origin = 0;
    this.cursor = 0;
    this.sequence = 0;
    this.eventSequence = 0;
    this.samples = [];
    this.resetHour();
    this.events = [];
    this.alerts = initialAlerts();
    this.alertIds.clear();
    this.confirmed.clear();
    this.delivered.clear();
    this.dropOverlayRequests();
    this.lastMode = 'combined';
    this.finalTarget = null;
    this.endingFrom = null;
    this.calibrationUntil = null;
    if (!preservePendingStart) this.starting = null;
    this.flushAt = 0;
    this.unavailableUntil = 0;
    useMeasurement.setState({ ...initialMeasurement, recent: [] }, true);
    return true;
  }

  private markMissing() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    useMeasurement.setState({
      phase: 'ending',
      saving: false,
      missingSession: true,
      alert: null,
      error: '기록을 찾을 수 없어 저장할 수 없습니다.',
    });
  }

  async start(mode: Mode) {
    const current = useMeasurement.getState();
    if (this.finishPromise) return;
    if (['active', 'paused', 'recalibrating', 'ending', 'starting'].includes(current.phase)) return;
    if (current.input === 'camera') {
      // Real input is webcam-only unless the dev flag `?airpods=helper` connects the AirPods
      // helper. Each sensor the mode uses needs its own baseline first.
      const problem = startProblem(mode, {
        cameraBaseline: cameraPipeline.hasBaseline,
        helperEnabled: airpodsHelperEnabled(),
        airpodsBaseline: airpodsLink.hasBaseline,
      });
      if (problem) {
        useMeasurement.setState({ error: problem });
        return;
      }
    }
    if (!this.starting || this.starting.body.requested_mode !== mode) {
      this.starting = {
        body: {
          client_session_id: crypto.randomUUID(),
          started_at: new Date().toISOString(),
          requested_mode: mode,
          policy_id: policy.policy_id,
          initial_calibration_epoch: 1,
          data_source: 'demo',
        },
        key: crypto.randomUUID(),
        origin: performance.now(),
      };
    }
    useMeasurement.setState({
      ...initialMeasurement,
      phase: 'starting',
      mode,
      input: current.input,
      scenario: current.scenario,
      camera: current.camera,
      head: current.head,
    });
    try {
      const session = await api.create(this.starting.body, this.starting.key);
      this.origin = this.starting.origin;
      this.cursor = 0;
      this.sequence = 0;
      this.eventSequence = 0;
      this.samples = [];
      this.resetHour();
      this.events = [];
      this.alerts = initialAlerts();
      this.alertIds.clear();
      this.confirmed.clear();
      this.delivered.clear();
      this.dropOverlayRequests();
      airpodsLink.onOverlayResult = (requestId, result) => this.overlayResult(requestId, result);
      this.finalTarget = null;
      this.endingFrom = null;
      this.calibrationUntil = null;
      this.lastMode = mode;
      this.unavailableUntil = Math.ceil(performance.now() - this.origin);
      this.starting = null;
      this.flushAt = performance.now();
      useMeasurement.setState({ session, phase: 'active', mode });
      this.tick();
      this.timer = setInterval(() => this.tick(), 250);
    } catch (error) {
      useMeasurement.setState({ phase: 'idle', error: errorMessage(error) });
      throw error;
    }
  }

  private addEvent(payload: EventPayload, elapsedMs = this.cursor) {
    const event = {
      ...payload,
      event_id: crypto.randomUUID(),
      event_seq: ++this.eventSequence,
      elapsed_ms: elapsedMs,
    } as SessionEvent;
    this.events.push(event);
    useMeasurement.setState({ pending: this.samples.length + this.events.length });
  }

  private commands(commands: AlertCommand[]) {
    for (const command of commands) {
      if (!this.alertIds.has(command.key)) this.alertIds.set(command.key, crypto.randomUUID());
      if (command.type === 'deliver') {
        if (usePreferences.getState().muted) {
          this.addEvent(
            {
              type: 'alert_delivery',
              data: {
                alert_id: this.alertIds.get(command.key)!,
                stage: command.stage,
                channel: 'screen',
                result: 'muted',
              },
            },
            command.elapsedMs,
          );
        } else {
          useMeasurement.setState({ alert: command });
          this.showOverlay(command.key, command.stage);
          this.showSystemAlert(command.key, command.stage);
        }
      } else {
        this.addEvent(
          {
            type: 'correction_observed',
            data: { alert_id: this.alertIds.get(command.key)!, outcome: command.outcome },
          },
          command.elapsedMs,
        );
        systemAlert.close();
        useMeasurement.setState((state) => ({
          alert: null,
          cheer: command.outcome === 'corrected' ? state.cheer + 1 : state.cheer,
        }));
      }
    }
  }

  confirmScreenAlert(key: number, stage: 1 | 2) {
    const current = useMeasurement.getState();
    const identity = `${key}:${stage}`;
    if (
      !current.alert ||
      current.alert.key !== key ||
      current.alert.stage !== stage ||
      this.confirmed.has(identity) ||
      document.hidden
    )
      return;
    this.confirmed.add(identity);
    const elapsed = this.cursor;
    this.addEvent(
      {
        type: 'alert_delivery',
        data: { alert_id: this.alertIds.get(key)!, stage, channel: 'screen', result: 'delivered' },
      },
      elapsed,
    );
    this.markDelivered(key, stage, elapsed);
  }

  /** The first delivery of a stage (screen or overlay) starts the correction clock, once. */
  private markDelivered(key: number, stage: 1 | 2, elapsed: number) {
    const identity = `${key}:${stage}`;
    if (this.delivered.has(identity)) return;
    this.delivered.add(identity);
    this.alerts = confirmDelivery(this.alerts, key, stage, elapsed, true);
  }

  /**
   * Screen-edge alert through the macOS helper (ADR-0005, proposed), so the alert is seen while
   * another app is in front. Only with the AirPods helper dev flag and a helper run with --overlay.
   */
  private showOverlay(key: number, stage: 1 | 2) {
    if (!airpodsHelperEnabled()) return;
    const requestId = airpodsLink.requestOverlay('show', stage);
    if (!requestId) return;
    this.overlayActive = true;
    const timer = setTimeout(
      () => this.overlayResult(requestId, 'failed'),
      OVERLAY_RESULT_TIMEOUT_MS,
    );
    this.overlayRequests.set(requestId, { key, stage, timer });
  }

  /**
   * Browser system notification, only while the page is out of view (another app, tab or
   * window in front). The on-page alert covers the visible case. Nothing is recorded when the
   * permission was never asked.
   */
  private showSystemAlert(key: number, stage: 1 | 2) {
    if (!pageOutOfView()) return;
    // Team wording (ai/src/alert-messages.ts) plus the stretch to try. Posture type only, no values.
    const latest = useMeasurement.getState().latest;
    const type = latest?.posture_type ?? null;
    const message = alertMessage(stage, type, latest?.active_mode ?? 'webcam');
    const stretch = recommendStretch(type);
    const text = {
      title: message.title,
      body: stretch
        ? `${message.body} 스트레칭할 시간이에요: ${stretch.stretch.name}`
        : message.body,
    };
    void systemAlert.show(stage, text).then((result) => {
      if (result) this.recordSystemAlert(key, stage, result);
    });
  }

  private recordSystemAlert(key: number, stage: 1 | 2, result: SystemAlertResult) {
    const alertId = this.alertIds.get(key);
    const phase = useMeasurement.getState().phase;
    if (!alertId || !['active', 'paused', 'recalibrating', 'ending'].includes(phase)) return;
    const elapsed = this.cursor;
    this.addEvent(
      { type: 'alert_delivery', data: { alert_id: alertId, stage, channel: 'system', result } },
      elapsed,
    );
    if (result === 'delivered') this.markDelivered(key, stage, elapsed);
  }

  /** Pause and end take the border down at once (the helper also drops it on disconnect). */
  private hideOverlay() {
    if (!this.overlayActive) return;
    this.overlayActive = false;
    if (airpodsHelperEnabled()) airpodsLink.requestOverlay('hide');
  }

  private dropOverlayRequests() {
    for (const request of this.overlayRequests.values()) clearTimeout(request.timer);
    this.overlayRequests.clear();
    this.overlayActive = false;
  }

  /** Records the helper's answer: only `shown` is delivered; no answer in time is failed. */
  private overlayResult(requestId: string, result: 'shown' | 'hidden' | 'unsupported' | 'failed') {
    const request = this.overlayRequests.get(requestId);
    if (!request) return; // answers to hide, and late or unknown answers
    clearTimeout(request.timer);
    this.overlayRequests.delete(requestId);
    if (result === 'hidden') return;
    const alertId = this.alertIds.get(request.key);
    const phase = useMeasurement.getState().phase;
    if (!alertId || !['active', 'paused', 'recalibrating', 'ending'].includes(phase)) return;
    const elapsed = this.cursor;
    this.addEvent(
      {
        type: 'alert_delivery',
        data: {
          alert_id: alertId,
          stage: request.stage,
          channel: 'system',
          result: result === 'shown' ? 'delivered' : result,
        },
      },
      elapsed,
    );
    if (result === 'shown') this.markDelivered(request.key, request.stage, elapsed);
  }

  private resetHour() {
    this.hourWindows = [];
    this.hourMs = 0;
  }

  /** Keeps only the latest `routineEveryMs`, so an unanswered routine never grows memory. */
  private addToHour(sample: DerivedWindow) {
    this.hourWindows.push(sample);
    this.hourMs += sample.duration_ms;
    while (
      this.hourWindows.length > 1 &&
      this.hourMs - this.hourWindows[0].duration_ms >= this.routineEveryMs
    )
      this.hourMs -= this.hourWindows.shift()!.duration_ms;
  }

  /** The hour's windows so far, left in place (to show which routine is coming). */
  hourWindowsSoFar(): readonly DerivedWindow[] {
    return [...this.hourWindows];
  }

  /**
   * The hour's windows for `chooseHourlyRoutine`, taken when the routine starts (or is skipped):
   * the next hour starts counting from here, so nothing measured during the routine is lost.
   */
  takeHourWindows(): DerivedWindow[] {
    const windows = this.hourWindows;
    this.resetHour();
    useMeasurement.setState({ routineDue: false, routineMs: 0 });
    return windows;
  }

  private close() {
    const result = closeAlert(this.alerts, this.cursor);
    this.alerts = result.state;
    this.commands(result.commands);
    this.hideOverlay();
    systemAlert.close();
    useMeasurement.setState({ alert: null });
  }

  private advance(target: number) {
    let store = useMeasurement.getState();
    const gap = target - this.cursor > 1500;
    while (this.cursor < target && this.samples.length < policy.transport.memory_queue_windows) {
      const duration = Math.min(1000, target - this.cursor);
      // Camera measurement keeps running on a hidden tab (DEC-010); windows with too few
      // analysed frames still become no_sensor in the camera pipeline, never normal.
      const hiddenStops = document.hidden && store.input !== 'camera';
      const stale = gap || this.cursor < this.unavailableUntil || hiddenStops;
      // Real camera: the window after the calibration state machine stores a baseline ends it.
      if (
        this.calibrationUntil === Number.POSITIVE_INFINITY &&
        !cameraPipeline.calibrating &&
        !airpodsLink.calibrating
      )
        this.calibrationUntil = this.cursor;
      const isCalibrating = this.calibrationUntil !== null && this.cursor < this.calibrationUntil;
      if (this.calibrationUntil !== null && this.cursor >= this.calibrationUntil) {
        this.addEvent({ type: 'calibration_completed', data: { calibration_epoch: store.epoch } });
        this.calibrationUntil = null;
        if (store.phase !== 'ending') useMeasurement.setState({ phase: 'active' });
        store = useMeasurement.getState();
      }
      const windowStart = this.origin + this.cursor;
      const windowEnd = windowStart + duration;
      const camera =
        store.input === 'camera' ? cameraPipeline.observe(windowStart, windowEnd) : null;
      const observation = camera
        ? airpodsHelperEnabled()
          ? combineObservation(
              store.mode,
              camera,
              airpodsLink.observe(windowStart, windowEnd).headDeg,
            )
          : { cameraDeg: null, headDeg: null, ...camera }
        : demoObservation(store.scenario, this.cursor, {
            cameraDeg: store.camera,
            headDeg: store.head,
          });
      if (stale) observation.quality = 'no_sensor';
      else if (isCalibrating) observation.quality = 'calibrating';
      else if (
        store.phase === 'paused' ||
        (store.phase === 'ending' && this.endingFrom === 'paused')
      )
        observation.quality = 'paused';
      const sample = deriveWindow(store.mode, observation, {
        seq: ++this.sequence,
        elapsed_start_ms: this.cursor,
        duration_ms: duration,
        calibration_epoch: store.epoch,
      });
      if (store.input === 'camera' && backgroundProbe.running)
        backgroundProbe.window(sample.quality);
      if (sample.active_mode !== this.lastMode) {
        this.addEvent({
          type: 'mode_changed',
          data: {
            previous_mode: this.lastMode,
            current_mode: sample.active_mode,
            reason: modeChangeReason(this.lastMode, sample.active_mode),
          },
        });
        this.lastMode = sample.active_mode;
      }
      this.samples.push(sample);
      if (observation.quality !== 'paused') this.addToHour(sample);
      this.cursor += duration;
      const next = advanceAlerts(this.alerts, sample);
      this.alerts = next.state;
      this.commands(next.commands);
      const current = useMeasurement.getState();
      const recent = [...current.recent, sample].slice(-120);
      useMeasurement.setState({
        latest: sample,
        recent,
        elapsedMs: this.cursor,
        // 일시정지 중에도 기록은 이어지지만(quality=paused) 화면의 측정 시간은 멈춤
        pausedMs: current.pausedMs + (observation.quality === 'paused' ? duration : 0),
        routineDue: this.hourMs >= this.routineEveryMs,
        routineMs: this.hourMs,
      });
    }
    useMeasurement.setState({
      pending: this.samples.length + this.events.length,
      memoryFull: this.cursor < target,
    });
  }

  private tick() {
    const store = useMeasurement.getState();
    if (!['active', 'paused', 'recalibrating'].includes(store.phase)) return;
    this.advance(Math.floor((performance.now() - this.origin) / 1000) * 1000);
    if (performance.now() - this.flushAt >= policy.transport.upload_every_ms) {
      this.flushAt = performance.now();
      void this.flush().catch(() => undefined);
    }
  }

  pause() {
    const phase = useMeasurement.getState().phase;
    if (phase !== 'active' && phase !== 'paused') return;
    const target = Math.floor(performance.now() - this.origin);
    this.advance(target);
    if (this.cursor < target) this.unavailableUntil = Math.max(this.unavailableUntil, target);
    this.close();
    this.addEvent({ type: phase === 'paused' ? 'resumed' : 'paused', data: {} }, target);
    useMeasurement.setState({ phase: phase === 'paused' ? 'active' : 'paused' });
  }

  /** 일시정지 중에만 가능. 3초 보정 구간을 거친 뒤 측정을 이어 감 */
  recalibrate(mode?: Mode) {
    const store = useMeasurement.getState();
    if (store.phase !== 'paused' || store.pending > 550) return;
    const target = Math.floor(performance.now() - this.origin);
    this.advance(target);
    if (this.cursor < target) {
      useMeasurement.setState({ error: '저장 연결을 확인한 후 표준 자세를 다시 등록해 주세요.' });
      return;
    }
    this.close();
    const nextMode = mode ?? store.mode;
    const epoch = store.epoch + 1;
    // 일시정지에서 바로 보정으로 넘어가므로 재개 이벤트를 먼저 남김
    this.addEvent({ type: 'resumed', data: {} });
    this.addEvent({ type: 'calibration_started', data: { calibration_epoch: epoch } });
    if (store.input === 'camera') {
      // Ends when the real 3 s stable segment is found, not after a fixed 3 s.
      const helper = airpodsHelperEnabled();
      if (nextMode !== 'airpods' || !helper) cameraPipeline.beginCalibration();
      if (helper && nextMode !== 'webcam') airpodsLink.beginCalibration();
      this.calibrationUntil = Number.POSITIVE_INFINITY;
    } else this.calibrationUntil = this.cursor + 3000;
    useMeasurement.setState({ phase: 'recalibrating', epoch, mode: nextMode });
  }

  flush(): Promise<void> {
    if (this.flushPromise) return this.flushPromise;
    if (useMeasurement.getState().missingSession)
      return Promise.reject(new Error('기록을 찾을 수 없어 저장할 수 없습니다.'));
    this.flushPromise = this.upload().finally(() => {
      this.flushPromise = null;
    });
    return this.flushPromise;
  }

  private async upload() {
    const session = useMeasurement.getState().session;
    if (!session) return;
    useMeasurement.setState({ saving: true });
    try {
      while (this.samples.length || this.events.length) {
        if (this.samples.length) {
          const batch = this.samples.slice(0, 60);
          const receipt = await api.samples(session.id, batch as Sample[]);
          confirmedBatch(
            receipt,
            batch.length,
            batch[batch.length - 1].seq,
            'acknowledged_through_seq',
          );
          this.samples.splice(0, batch.length);
          useMeasurement.setState((s) => ({
            saved: s.saved + batch.length,
            pending: this.samples.length + this.events.length,
          }));
        }
        if (this.events.length) {
          const batch = this.events.slice(0, 60);
          const receipt = await api.events(session.id, batch);
          confirmedBatch(
            receipt,
            batch.length,
            batch[batch.length - 1].event_seq,
            'acknowledged_through_event_seq',
          );
          this.events.splice(0, batch.length);
          useMeasurement.setState({ pending: this.samples.length + this.events.length });
        }
      }
      useMeasurement.setState({ error: null });
      // 측정 중 저장된 결과가 열려 있는 통계·기록 화면에도 바로 반영되도록 다시 조회
      void Promise.resolve()
        .then(() =>
          queryClient.invalidateQueries({
            predicate: ({ queryKey }) =>
              ['statistics', 'sessions', 'session', 'timeline', 'events'].includes(
                String(queryKey[0]),
              ),
          }),
        )
        .catch(() => undefined);
    } catch (error) {
      if (isMissingSession(error)) this.markMissing();
      else useMeasurement.setState({ error: errorMessage(error) });
      throw error;
    } finally {
      if (!this.finishPromise || useMeasurement.getState().phase !== 'ending')
        useMeasurement.setState({ saving: false });
    }
  }

  finish(): Promise<Session | undefined> {
    if (this.finishPromise) return this.finishPromise;
    if (useMeasurement.getState().missingSession) return Promise.resolve(undefined);
    const session = useMeasurement.getState().session;
    if (
      !session ||
      !['active', 'paused', 'recalibrating', 'ending'].includes(useMeasurement.getState().phase)
    )
      return Promise.resolve(undefined);
    const operation = Promise.resolve().then(() => this.finishSession(session));
    const shared = operation.finally(() => {
      if (this.finishPromise === shared) this.finishPromise = null;
    });
    this.finishPromise = shared;
    return shared;
  }

  private async finishSession(session: Session) {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.finalTarget === null) {
      const phase = useMeasurement.getState().phase;
      if (phase === 'active' || phase === 'paused' || phase === 'recalibrating')
        this.endingFrom = phase;
      this.finalTarget = Math.floor(performance.now() - this.origin);
    }
    this.advance(this.finalTarget);
    this.close();
    useMeasurement.setState({ phase: 'ending', saving: true });
    try {
      do {
        await this.flush();
        this.advance(this.finalTarget);
      } while (this.samples.length || this.events.length);
      const endedAt = new Date(Date.parse(session.started_at) + this.cursor).toISOString();
      const completed = await api.complete(session.id, {
        ended_at: endedAt,
        final_seq: this.sequence,
        final_event_seq: this.eventSequence,
      });
      if (
        !completed ||
        completed.id !== session.id ||
        completed.status !== 'completed' ||
        completed.ended_at !== endedAt ||
        completed.final_seq !== this.sequence ||
        completed.final_event_seq !== this.eventSequence
      )
        throw new Error('종료 확인에 실패했습니다. 다시 시도해 주세요.');
      // 저장이 끝나면 바로 새 측정을 시작할 수 있도록 화면 값은 처음 상태로 되돌림
      useMeasurement.setState({
        phase: 'completed',
        session: completed,
        error: null,
        saving: false,
        memoryFull: false,
        elapsedMs: 0,
        pausedMs: 0,
        latest: null,
        recent: [],
        pending: 0,
        alert: null,
        routineDue: false,
        routineMs: 0,
      });
      this.resetHour();
      void Promise.resolve()
        .then(() => queryClient.invalidateQueries())
        .catch(() => undefined);
      return completed;
    } catch (error) {
      if (isMissingSession(error)) this.markMissing();
      else useMeasurement.setState({ phase: 'ending', error: errorMessage(error), saving: false });
      throw error;
    }
  }
}
export const measurement = new MeasurementController();
