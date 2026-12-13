import { describe, expect, it } from 'vitest';
import { routineSeconds } from '@ecolephant/ai';
import { attemptFrom, routineAttempts, routineTimer, stretchTimer } from './timer';

describe('stretch timer', () => {
  it('runs hold, rest, hold … and ends after the last hold without a final rest', () => {
    // 15 s hold × 2, 5 s rest
    expect(stretchTimer(0, 15, 2)).toEqual({
      phase: 'hold',
      rep: 1,
      reps: 2,
      remaining: 15,
      held: 0,
    });
    expect(stretchTimer(14_200, 15, 2)).toMatchObject({
      phase: 'hold',
      rep: 1,
      remaining: 1,
      held: 14,
    });
    expect(stretchTimer(15_000, 15, 2)).toEqual({ phase: 'rest', rep: 1, reps: 2, remaining: 5 });
    expect(stretchTimer(20_000, 15, 2)).toMatchObject({ phase: 'hold', rep: 2, remaining: 15 });
    expect(stretchTimer(34_999, 15, 2)).toMatchObject({ phase: 'hold', rep: 2 });
    expect(stretchTimer(35_000, 15, 2)).toEqual({ phase: 'done', reps: 2 });
  });

  it('remembers how far an unfinished attempt got, for an easier hold next time', () => {
    expect(attemptFrom('neck_side_stretch', 35_000, 15, 2)).toEqual({
      id: 'neck_side_stretch',
      completed: true,
    });
    expect(attemptFrom('chin_tuck', 3_500, 5, 5)).toEqual({
      id: 'chin_tuck',
      completed: false,
      heldSeconds: 3,
    });
    // stopped during the second repetition: the first one already reached the full hold
    expect(attemptFrom('chest_opener', 21_000, 15, 2)).toMatchObject({ heldSeconds: 15 });
  });
});

describe('routine timer', () => {
  const steps = [
    { stretch: { id: 'chin_tuck' as const }, holdSeconds: 5, reps: 2 },
    { stretch: { id: 'neck_side_stretch' as const }, holdSeconds: 10, reps: 2 },
  ];

  it('goes step → change pause → next step → done, matching the ai time estimate', () => {
    // chin tuck 5+5+5 = 15 s, change 5 s, side stretch 10+5+10 = 25 s
    expect(routineTimer(0, steps)).toMatchObject({ phase: 'step', index: 0 });
    expect(routineTimer(15_000, steps)).toEqual({ phase: 'change', index: 1, remaining: 5 });
    expect(routineTimer(20_000, steps)).toMatchObject({
      phase: 'step',
      index: 1,
      timer: { phase: 'hold', rep: 1 },
    });
    expect(routineTimer(44_999, steps)).toMatchObject({ phase: 'step', index: 1 });
    expect(routineTimer(45_000, steps)).toEqual({ phase: 'done' });
    expect(routineSeconds(steps)).toBe(45);
  });

  it('records finished stretches, the one in progress, and nothing not reached', () => {
    expect(routineAttempts(null, steps)).toEqual([]);
    expect(routineAttempts(17_000, steps)).toEqual([{ id: 'chin_tuck', completed: true }]);
    expect(routineAttempts(27_000, steps)).toEqual([
      { id: 'chin_tuck', completed: true },
      { id: 'neck_side_stretch', completed: false, heldSeconds: 7 },
    ]);
    expect(routineAttempts(60_000, steps)).toEqual([
      { id: 'chin_tuck', completed: true },
      { id: 'neck_side_stretch', completed: true },
    ]);
  });
});
