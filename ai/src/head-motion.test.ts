import { describe, expect, it } from 'vitest';
import { formatTiltDeg, headFlexionDeg, headTiltDeg } from './head-motion';

const rad = (deg: number) => (deg * Math.PI) / 180;

describe('head flexion normalization', () => {
  it('converts the pitch difference from the baseline to degrees', () => {
    const result = headFlexionDeg(rad(25), rad(5));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.deg).toBeCloseTo(20, 9);
  });

  it('normalizes tilting back from the baseline to 0 (not invalid)', () => {
    expect(headFlexionDeg(rad(-10), rad(0))).toEqual({ ok: true, deg: 0 });
  });

  it('applies the device sign before normalizing', () => {
    const flipped = headFlexionDeg(rad(-20), rad(0), -1);
    expect(flipped.ok && flipped.deg).toBeCloseTo(20, 9);
    expect(headFlexionDeg(rad(20), rad(0), -1)).toEqual({ ok: true, deg: 0 });
  });

  it('keeps 90 degrees valid and reports larger values instead of clamping', () => {
    const edge = headFlexionDeg(rad(90), 0);
    expect(edge.ok && edge.deg).toBeCloseTo(90, 9);
    expect(headFlexionDeg(rad(91), 0)).toEqual({ ok: false, reason: 'out_of_range' });
  });

  it('rejects non-finite input', () => {
    expect(headFlexionDeg(Number.NaN, 0)).toEqual({ ok: false, reason: 'invalid_input' });
    expect(headFlexionDeg(0, Number.POSITIVE_INFINITY)).toEqual({
      ok: false,
      reason: 'invalid_input',
    });
  });
});

describe('screen-only head tilt (2026-12-08)', () => {
  it('shows head down as negative and head up as positive, with the device sign', () => {
    // sign -1 (measured 2026-12-05): head down makes the pitch smaller
    expect(headTiltDeg(rad(-25), 0, -1)).toBeCloseTo(-25, 9);
    expect(headTiltDeg(rad(10), 0, -1)).toBeCloseTo(10, 9);
    // the judgement angle for the same samples stays 0..90
    const down = headFlexionDeg(rad(-25), 0, -1);
    expect(down.ok && down.deg).toBeCloseTo(25, 9);
    expect(headFlexionDeg(rad(10), 0, -1)).toEqual({ ok: true, deg: 0 });
  });

  it('shows 0 within the dead zone and nothing beyond 90°', () => {
    expect(headTiltDeg(rad(-1.5), 0, -1)).toBe(0);
    expect(headTiltDeg(rad(1.9), 0, -1)).toBe(0);
    expect(headTiltDeg(rad(-1.5), 0, -1, 0)).toBeCloseTo(-1.5, 9);
    expect(headTiltDeg(rad(-90), 0, -1)).toBeCloseTo(-90, 9);
    expect(headTiltDeg(rad(-91), 0, -1)).toBeNull();
    expect(headTiltDeg(Number.NaN, 0)).toBeNull();
  });

  it('formats with an explicit + and a minus sign', () => {
    expect(formatTiltDeg(10.4)).toBe('+10°');
    expect(formatTiltDeg(-34.6)).toBe('\u221235°');
    expect(formatTiltDeg(0)).toBe('0°');
    expect(formatTiltDeg(-0.4)).toBe('0°');
  });
});
