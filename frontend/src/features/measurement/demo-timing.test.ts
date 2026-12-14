import { afterEach, expect, it } from 'vitest';
import {
  advanceAlerts,
  confirmDelivery,
  initialAlerts,
  policy,
  type DerivedWindow,
} from '@ecolephant/ai';
import { hourlyRoutineEveryMs } from './controller';
import { DEMO_FIRST_ALERT_MS, applyDemoTiming, chooseRoutine } from './demo-timing';

const original = { ...policy.alerts };
afterEach(() => {
  Object.assign(policy.alerts, original);
});

const high = (seq: number): DerivedWindow => ({
  seq,
  elapsed_start_ms: seq * 1000,
  duration_ms: 1000,
  calibration_epoch: 1,
  active_mode: 'webcam',
  quality: 'valid',
  camera_estimate_deg: null,
  head_flexion_deg: null,
  display_angle_deg: null,
  posture_level: 'high',
  reason_code: 'forward_shift',
  confidence: 'single_sensor',
  camera_forward_change: 0.2,
  camera_drop_change: 0,
  camera_nose_drop_change: 0,
  posture_type: 'chin_forward',
});

it('shows the stretching routine after 10 s of measuring only in demo timing', () => {
  expect(hourlyRoutineEveryMs('', false, true)).toBe(10_000);
  expect(hourlyRoutineEveryMs('', false, false)).toBe(60 * 60 * 1000);
});

it('alerts after 3 s, again 5 s later, and pauses 15 s in demo timing', () => {
  applyDemoTiming(false);
  expect(policy.alerts).toEqual(original);
  applyDemoTiming(true);
  expect(policy.alerts.first_after_ms).toBe(DEMO_FIRST_ALERT_MS);
  let state = initialAlerts();
  const delivered: number[] = [];
  for (let seq = 0; seq < 10; seq++) {
    const next = advanceAlerts(state, high(seq));
    state = next.state;
    for (const command of next.commands)
      if (command.type === 'deliver') {
        delivered.push(command.stage);
        state = confirmDelivery(state, command.key, command.stage, command.elapsedMs, true);
      }
  }
  expect(delivered).toEqual([1, 2]);
  expect(state.cooldownUntilMs - (state.firstAtMs ?? 0)).toBe(15_000);
});

it('picks the chin-forward routine from a short demo period with a few seconds of it', () => {
  const windows = [0, 1, 2, 3].map(high);
  expect(chooseRoutine(windows, [], true).id).toBe('chin_forward');
  expect(chooseRoutine(windows, [], true).message).toContain('지난 ');
  expect(chooseRoutine(windows, [], false).id).toBe('common');
});

it('keeps the demo routine short: 4 s holds, once each (neck side twice)', () => {
  const routine = chooseRoutine([], [], true);
  expect(routine.steps.every((step) => step.holdSeconds <= 4)).toBe(true);
  // 테스트에선 쉬는 시간이 원래 5초라 40초, 시연 화면에선 2초라 약 28초
  expect(routine.totalSeconds).toBeLessThanOrEqual(40);
  expect(chooseRoutine([], [], false).totalSeconds).toBeGreaterThan(60);
});
