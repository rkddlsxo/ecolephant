import { describe, expect, it } from 'vitest';
import { buildHeatmap, seoulSlot } from './insights';
import type { Group } from './model';

const MIN = 60000;

function metrics(valid: number, normal: number, high: number, alerts = 0, corrected = 0) {
  return {
    valid_duration_ms: valid,
    normal_duration_ms: normal,
    caution_duration_ms: valid - normal - high,
    high_duration_ms: high,
    first_stage_alert_count: alerts,
    corrected_alert_count: corrected,
  };
}
function group(mode: Group['active_mode'], buckets: [string, ReturnType<typeof metrics>][]) {
  return {
    active_mode: mode,
    data_source: 'real',
    policy_id: 'p1',
    summary: metrics(0, 0, 0),
    buckets: buckets.map(([starts_at, m]) => ({ starts_at, metrics: m })),
  } as unknown as Group;
}

describe('posture heatmap', () => {
  it('places hours by Seoul weekday and leaves short cells blank', () => {
    // 2026-12-15(화) 15시 서울 = 06:00Z
    expect(seoulSlot('2026-12-15T06:00:00Z')).toEqual({ weekday: 1, hour: 15 });
    const map = buildHeatmap([
      group('webcam', [
        ['2026-12-15T06:00:00Z', metrics(20 * MIN, 10 * MIN, 8 * MIN)],
        ['2026-12-15T07:00:00Z', metrics(2 * MIN, 0, 2 * MIN)],
      ]),
    ]);
    expect(map.cells[1]![15]!.share).toBeCloseTo(40);
    expect(map.cells[1]![16]!.share).toBeNull();
    expect(map.hours).toEqual([15, 16]);
    expect(map.peak).toMatchObject({ weekday: 1, hour: 15 });
  });

  it('fills each cell from webcam, AirPods and combined records together', () => {
    const at = '2026-12-15T06:00:00Z';
    const map = buildHeatmap([
      group('webcam', [[at, metrics(10 * MIN, 5 * MIN, 2 * MIN)]]),
      group('airpods', [[at, metrics(6 * MIN, 2 * MIN, 4 * MIN)]]),
      group('combined', [[at, metrics(4 * MIN, 0, 4 * MIN)]]),
    ]);
    const cell = map.cells[1]![15]!;
    expect(cell.valid).toBe(20 * MIN);
    expect(cell.share).toBeCloseTo(50);
  });
});
