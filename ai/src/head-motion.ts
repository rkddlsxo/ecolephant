/**
 * AirPods head flexion normalization (docs/measurement/signal-pipeline.md, AirPods 특징 제안).
 *
 * `head_flexion_deg = max(0, degrees(sign * (pitch - baseline_pitch)))`
 *
 * Negative values (head tilted back from the baseline) become 0 here, so deriveWindow() keeps
 * treating anything outside 0..90 as an axis/unit/mapping error instead of silently clamping.
 * The axis sign was measured on 2026-12-05 (2 people × 2 sessions, DEC-003): head down makes the
 * pitch smaller, so the web app uses sign −1 by default. Callers still pass the sign.
 */
export type FlexionFailure = 'invalid_input' | 'out_of_range';
export type FlexionResult = { ok: true; deg: number } | { ok: false; reason: FlexionFailure };

/** Physically implausible flexion beyond the contract range is reported, not clamped to 90. */
const MAX_FLEXION_DEG = 90;

export function headFlexionDeg(
  pitchRad: number,
  baselinePitchRad: number,
  sign: 1 | -1 = 1,
): FlexionResult {
  if (!Number.isFinite(pitchRad) || !Number.isFinite(baselinePitchRad))
    return { ok: false, reason: 'invalid_input' };
  const deg = (sign * (pitchRad - baselinePitchRad) * 180) / Math.PI;
  // Small epsilon so radians→degrees rounding at exactly 90° stays valid.
  if (deg > MAX_FLEXION_DEG + 1e-9) return { ok: false, reason: 'out_of_range' };
  return { ok: true, deg: Math.min(MAX_FLEXION_DEG, Math.max(0, deg)) };
}

/** Tilt this close to the baseline is shown as 0°, so the number does not flicker while upright. */
export const TILT_DEAD_ZONE_DEG = 2;

/**
 * Screen-only head tilt against the baseline (2026-12-08): head down is negative, head up is
 * positive, and nothing is cut at 0. Judgement, alerts and stored values keep using
 * headFlexionDeg() (0..90). Beyond ±90° or with invalid input there is no number (null).
 */
export function headTiltDeg(
  pitchRad: number,
  baselinePitchRad: number,
  sign: 1 | -1 = 1,
  deadZoneDeg: number = TILT_DEAD_ZONE_DEG,
): number | null {
  if (!Number.isFinite(pitchRad) || !Number.isFinite(baselinePitchRad)) return null;
  const deg = -(sign * (pitchRad - baselinePitchRad) * 180) / Math.PI;
  if (Math.abs(deg) > MAX_FLEXION_DEG + 1e-9) return null;
  return Math.abs(deg) < deadZoneDeg ? 0 : deg;
}

/** "+10°", "−35°" (minus sign U+2212) or "0°", rounded to whole degrees. */
export function formatTiltDeg(deg: number): string {
  const rounded = Math.round(deg);
  if (rounded === 0) return '0°';
  return `${rounded > 0 ? '+' : '\u2212'}${Math.abs(rounded)}°`;
}
