import { describe, expect, it } from 'vitest';
import { reminderDue } from './reminder';

describe('stretch reminder', () => {
  it('is never due while off', () => {
    expect(reminderDue({ enabled: false, intervalMin: 30, lastAt: 0 }, 10 * 3_600_000)).toBe(false);
  });

  it('is due once the interval has passed since the last reminder or stretch', () => {
    const lastAt = 1_000_000;
    expect(reminderDue({ enabled: true, intervalMin: 30, lastAt }, lastAt + 29 * 60_000)).toBe(
      false,
    );
    expect(reminderDue({ enabled: true, intervalMin: 30, lastAt }, lastAt + 30 * 60_000)).toBe(
      true,
    );
  });
});
