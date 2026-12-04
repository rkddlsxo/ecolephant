import { describe, expect, it } from 'vitest';
import { meterPosition } from './LiveCamera';

describe('live camera change meter', () => {
  const forward = { caution: 0.07, high: 0.12 };
  const drop = { caution: -0.05, high: -0.1 };

  it('puts the high line at two thirds and fills toward worse only', () => {
    const m = meterPosition(0.12, forward, 1);
    expect(m.high).toBeCloseTo(2 / 3);
    expect(m.fill).toBeCloseTo(2 / 3);
    expect(m.level).toBe('high');
    expect(meterPosition(-0.03, forward, 1)).toMatchObject({ fill: 0, level: 'normal' });
  });

  it('reads the drops as worse when they go down (negative)', () => {
    expect(meterPosition(-0.06, drop, -1).level).toBe('caution');
    expect(meterPosition(0.04, drop, -1)).toMatchObject({ fill: 0, level: 'normal' });
    expect(meterPosition(-0.5, drop, -1).fill).toBe(1);
  });

  it('shows no fill and no level without a value', () => {
    expect(meterPosition(null, drop, -1)).toMatchObject({ fill: 0, level: 'unknown' });
  });
});
