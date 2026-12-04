import { describe, expect, it } from 'vitest';
import { attemptFrom, stretchTimer } from './timer';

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
    expect(attemptFrom('neck_back_stretch', 35_000, 15, 2)).toEqual({
      id: 'neck_back_stretch',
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
