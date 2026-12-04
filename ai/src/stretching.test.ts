import { describe, expect, it } from 'vitest';
import {
  chooseHourlyRoutine,
  hourlyReason,
  postureTime,
  recommendStretch,
  routines,
  routineSeconds,
  stretchCaution,
  stretches,
  stretchesForType,
} from './stretching';
import type { DerivedWindow, Level, PostureType, Quality } from './types';

describe('stretch recommendation by shown posture type (2026-11-28, stretches 2026-12-04)', () => {
  it('chin tuck for head forward; chest opener then the side neck stretch for head down', () => {
    expect(stretchesForType.chin_forward).toEqual(['chin_tuck']);
    expect(stretchesForType.head_down).toEqual(['chest_opener', 'neck_side_stretch']);
    // The front camera cannot tell "combined" from a large head drop, so it is shown as head down.
    expect(stretchesForType.combined).toEqual(stretchesForType.head_down);
    expect(recommendStretch('chin_forward')?.stretch.id).toBe('chin_tuck');
    expect(recommendStretch('head_down')?.stretch.id).toBe('chest_opener');
    expect(recommendStretch('combined')?.stretch.id).toBe('chest_opener');
    expect(Object.keys(stretches)).toEqual([
      'neck_half_circle',
      'chin_tuck',
      'chest_opener',
      'neck_side_stretch',
    ]);
  });

  it('returns nothing when there is no posture to correct', () => {
    expect(recommendStretch(null)).toBeNull();
    expect(recommendStretch(null, { attempts: [], postureCounts: {} })).toBeNull();
    expect(recommendStretch(null, { attempts: [], postureCounts: { head_down: 0 } })).toBeNull();
  });

  it('uses the most frequent shown type when nothing is detected now (combined counts as head down)', () => {
    const forward = recommendStretch(null, {
      attempts: [],
      postureCounts: { chin_forward: 5, head_down: 2 },
    });
    expect(forward).toMatchObject({
      reason: 'most_frequent_posture',
      stretch: { id: 'chin_tuck' },
    });
    const down = recommendStretch(null, {
      attempts: [],
      postureCounts: { chin_forward: 5, head_down: 2, combined: 4 },
    });
    expect(down?.stretch.id).toBe('chest_opener');
  });

  it('does not repeat the last stretch when the type has another one', () => {
    const after = (id: 'chest_opener' | 'neck_side_stretch') =>
      recommendStretch('head_down', { attempts: [{ id, completed: true }] })?.stretch.id;
    expect(after('chest_opener')).toBe('neck_side_stretch');
    expect(after('neck_side_stretch')).toBe('chest_opener');
    expect(
      recommendStretch('chin_forward', { attempts: [{ id: 'chin_tuck', completed: true }] })
        ?.stretch.id,
    ).toBe('chin_tuck');
  });

  it('shortens the hold after an unfinished attempt, never below 3 s', () => {
    const eased = recommendStretch('head_down', {
      attempts: [
        { id: 'chest_opener', completed: false, heldSeconds: 6 },
        { id: 'neck_side_stretch', completed: true },
      ],
    });
    expect(eased).toMatchObject({
      stretch: { id: 'chest_opener' },
      eased: true,
      holdSeconds: 6,
    });
    const short = recommendStretch('chin_forward', {
      attempts: [{ id: 'chin_tuck', completed: false, heldSeconds: 1 }],
    });
    expect(short).toMatchObject({ stretch: { id: 'chin_tuck' }, eased: true, holdSeconds: 3 });
    expect(recommendStretch('chin_forward')).toMatchObject({ eased: false, holdSeconds: 5 });
  });

  it('always carries the caution; the screen-height tip only for head down', () => {
    for (const type of ['chin_forward', 'head_down', 'combined'] as const)
      expect(recommendStretch(type)).toMatchObject({ caution: stretchCaution });
    expect(recommendStretch('head_down')?.tip).toMatch(/눈높이/);
    expect(recommendStretch('combined')?.tip).toMatch(/눈높이/);
    expect(recommendStretch('chin_forward')?.tip).toBeNull();
  });

  it('neck stretches warn against tilting back and pulling hard', () => {
    expect(stretches.neck_half_circle.steps.join(' ')).toMatch(/젖히지/);
    expect(stretches.neck_side_stretch.steps.join(' ')).toMatch(/세게 당기지/);
    expect(stretches.neck_side_stretch.steps.join(' ')).toMatch(/오른쪽.*왼쪽/);
  });
});

const minute = 60_000;

/** One window per second; `spec` lists [type, level, seconds, quality?] runs. */
function windows(spec: readonly [PostureType | null, Level, number, Quality?][]): DerivedWindow[] {
  const out: DerivedWindow[] = [];
  let t = 0;
  for (const [type, level, seconds, quality = 'valid'] of spec)
    for (let i = 0; i < seconds; i += 1) {
      out.push({
        seq: out.length + 1,
        elapsed_start_ms: t,
        duration_ms: 1000,
        calibration_epoch: 1,
        active_mode: 'webcam',
        quality,
        camera_estimate_deg: null,
        head_flexion_deg: null,
        display_angle_deg: null,
        posture_level: level,
        reason_code: 'within_range',
        confidence: 'single_sensor',
        camera_forward_change: null,
        camera_drop_change: null,
        camera_nose_drop_change: null,
        posture_type: type,
      });
      t += 1000;
    }
  return out;
}

describe('hourly routine (2026-12-04)', () => {
  const ids = (id: keyof typeof routines) => routines[id].map((entry) => entry.id);

  it('three routines; the common one is both type routines after the half neck circle', () => {
    expect(ids('chin_forward')).toEqual(['chin_tuck', 'neck_side_stretch']);
    expect(ids('head_down')).toEqual(['chest_opener', 'neck_side_stretch']);
    expect(ids('common')).toEqual([
      'neck_half_circle',
      'chin_tuck',
      'chest_opener',
      'neck_side_stretch',
    ]);
  });

  it('about a minute each (common 1:25) with 5 s rests and 5 s between stretches', () => {
    expect(routineSeconds(routines.chin_forward)).toBe(65);
    expect(routineSeconds(routines.head_down)).toBe(55);
    expect(routineSeconds(routines.common)).toBe(85);
  });

  it('counts only valid caution-or-high windows with a type; combined is head down', () => {
    const time = postureTime(
      windows([
        ['chin_forward', 'caution', 10],
        ['chin_forward', 'high', 5],
        ['combined', 'high', 4],
        ['head_down', 'caution', 3],
        ['head_down', 'normal', 20],
        [null, 'caution', 7],
        ['head_down', 'high', 30, 'paused'],
        ['chin_forward', 'unknown', 9, 'low_confidence'],
      ]),
    );
    expect(time).toEqual({ chin_forward: 15_000, head_down: 7_000 });
  });

  it('picks by the rule: under 1 min each → good, one type → that type', () => {
    expect(hourlyReason({ chin_forward: 0, head_down: 0 })).toBe('good');
    expect(hourlyReason({ chin_forward: 59_999, head_down: 59_999 })).toBe('good');
    expect(hourlyReason({ chin_forward: minute, head_down: 0 })).toBe('chin_forward');
    expect(hourlyReason({ chin_forward: 30_000, head_down: 5 * minute })).toBe('head_down');
  });

  it('both types over 1 min: common from a 30% share, otherwise the larger type', () => {
    expect(hourlyReason({ chin_forward: 3 * minute, head_down: 7 * minute })).toBe('both');
    expect(hourlyReason({ chin_forward: 5 * minute, head_down: 5 * minute })).toBe('both');
    expect(hourlyReason({ chin_forward: 2 * minute, head_down: 8 * minute })).toBe('head_down');
    expect(hourlyReason({ chin_forward: 9 * minute, head_down: 1 * minute })).toBe('chin_forward');
  });

  it('builds the routine with its message, tip, caution and length', () => {
    const good = chooseHourlyRoutine(windows([[null, 'normal', 600]]));
    expect(good).toMatchObject({
      id: 'common',
      reason: 'good',
      message: '자세가 좋았어요! 가볍게 풀어 볼까요?',
      tip: null,
      caution: stretchCaution,
      totalSeconds: 85,
    });
    expect(good.steps.map((step) => step.stretch.id)).toEqual(ids('common'));
    expect(good.steps.map((step) => step.reps)).toEqual([1, 3, 1, 2]);

    const down = chooseHourlyRoutine(windows([['head_down', 'caution', 120]]));
    expect(down).toMatchObject({ id: 'head_down', reason: 'head_down', totalSeconds: 55 });
    expect(down.message).toMatch(/고개 숙임/);
    expect(down.tip).toMatch(/눈높이/);

    const forward = chooseHourlyRoutine(windows([['chin_forward', 'high', 90]]));
    expect(forward).toMatchObject({ id: 'chin_forward', tip: null, totalSeconds: 65 });
    expect(forward.message).toMatch(/앞으로 쏠림/);

    const both = chooseHourlyRoutine(
      windows([
        ['chin_forward', 'caution', 120],
        ['head_down', 'caution', 180],
      ]),
    );
    expect(both).toMatchObject({ id: 'common', reason: 'both' });
    expect(both.message).toMatch(/두 가지/);
    expect(both.tip).toMatch(/눈높이/);
  });

  it('eases a stretch that was not finished last time, and the length follows', () => {
    const routine = chooseHourlyRoutine(windows([['chin_forward', 'high', 90]]), [
      { id: 'chin_tuck', completed: false, heldSeconds: 2 },
    ]);
    expect(routine.steps[0]).toMatchObject({
      stretch: { id: 'chin_tuck' },
      eased: true,
      holdSeconds: 3,
    });
    expect(routine.steps[1]).toMatchObject({ eased: false, holdSeconds: 10, reps: 2 });
    // chin tuck 5 s → 3 s over 4 repetitions
    expect(routine.totalSeconds).toBe(65 - 8);
  });
});
