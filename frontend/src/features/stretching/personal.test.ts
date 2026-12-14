import { describe, expect, it } from 'vitest';
import type { Statistics } from '../../api/client';
import { distributionOf, personalPlan, postureFocus } from './personal';
import { postureTypeLine } from '../statistics/posture-types';

function group(
  source: 'real' | 'demo',
  valid: number,
  normal: number,
  caution: number,
  high: number,
  forward: number,
  types?: { chin: number; down: number; both: number },
) {
  return {
    data_source: source,
    active_mode: 'webcam',
    policy_id: 'p1',
    buckets: [],
    summary: {
      valid_duration_ms: valid,
      normal_duration_ms: normal,
      caution_duration_ms: caution,
      high_duration_ms: high,
      forward_head_suspected_ms: forward,
      mean_display_angle_deg: null,
      within_range_percent: null,
      first_stage_alert_count: 0,
      corrected_alert_count: 0,
      unknown_correction_count: 0,
      mean_correction_ms: null,
      ...(types && {
        chin_forward_ms: types.chin,
        head_down_ms: types.down,
        combined_posture_ms: types.both,
      }),
    },
  } as Statistics['groups'][number];
}
const stats = (groups: Statistics['groups']): Statistics => ({
  from: '',
  to: '',
  timezone: 'Asia/Seoul',
  group_by: 'day',
  include_active: true,
  groups,
  unassigned_unknown_duration_ms: 0,
});

describe('personal stretching plan', () => {
  it('sums only real measurements', () => {
    expect(
      distributionOf(
        stats([group('real', 100, 60, 30, 10, 5), group('demo', 999, 0, 0, 999, 999)]),
      ),
    ).toEqual({
      validMs: 100,
      normalMs: 60,
      cautionMs: 30,
      highMs: 10,
      forwardMs: 5,
      // 예전 응답(유형별 값 없음)은 0으로 채우지 않음
      types: null,
    });
    expect(distributionOf(stats([group('demo', 100, 0, 0, 100, 100)]))).toBeNull();
    expect(distributionOf(undefined)).toBeNull();
  });

  it('uses the common routine without records', () => {
    const plan = personalPlan(null);
    expect(plan.routine?.title).toBe('공통 스트레칭 루틴');
  });

  it('picks the chin tuck routine after a minute of suspected forward head', () => {
    const plan = personalPlan(
      distributionOf(stats([group('real', 600_000, 300_000, 200_000, 100_000, 60_000)])),
    );
    expect(plan.routine?.title).toBe('앞쏠림 맞춤 루틴');
    expect(plan.steps[0].stretch.id).toBe('chin_tuck');
  });

  it('stays on the common routine below a minute and mentions a large bad share', () => {
    const plan = personalPlan(
      distributionOf(stats([group('real', 600_000, 300_000, 200_000, 100_000, 59_000)])),
    );
    expect(plan.routine?.title).toBe('공통 스트레칭 루틴');
    expect(plan.routine?.message).toContain('50%');
  });

  it('says posture was good when the bad share is small', () => {
    const plan = personalPlan(
      distributionOf(stats([group('real', 600_000, 550_000, 50_000, 0, 0)])),
    );
    expect(plan.routine?.message).toContain('대체로 좋았어요');
  });

  it('sums posture types and counts combined as head down', () => {
    const distribution = distributionOf(
      stats([
        group('real', 600_000, 300_000, 200_000, 100_000, 0, {
          chin: 40_000,
          down: 150_000,
          both: 50_000,
        }),
        group('real', 100_000, 100_000, 0, 0, 0, { chin: 0, down: 0, both: 0 }),
      ]),
    );
    expect(distribution?.types).toEqual({ chin_forward: 40_000, head_down: 200_000 });
    const focus = postureFocus(distribution);
    expect(focus?.main).toBe('head_down');
    expect(focus?.reason).toBe('head_down');
    expect(focus?.badMs).toBe(300_000);
  });

  it('picks the head-down routine when head down dominates', () => {
    const plan = personalPlan(
      distributionOf(
        stats([
          group('real', 600_000, 300_000, 200_000, 100_000, 0, {
            chin: 20_000,
            down: 280_000,
            both: 0,
          }),
        ]),
      ),
    );
    expect(plan.routine?.title).toBe('고개 숙임 맞춤 루틴');
    expect(plan.steps[0].stretch.id).toBe('chest_opener');
  });

  it('picks the chin tuck routine from typed forward time even without high time', () => {
    const plan = personalPlan(
      distributionOf(
        stats([
          group('real', 600_000, 300_000, 300_000, 0, 0, { chin: 280_000, down: 20_000, both: 0 }),
        ]),
      ),
    );
    expect(plan.routine?.title).toBe('앞쏠림 맞춤 루틴');
  });

  it('uses the common routine when both types are close', () => {
    const distribution = distributionOf(
      stats([
        group('real', 600_000, 300_000, 300_000, 0, 0, { chin: 140_000, down: 160_000, both: 0 }),
      ]),
    );
    expect(postureFocus(distribution)?.reason).toBe('both');
    expect(personalPlan(distribution).routine?.message).toContain('두 가지 자세');
  });

  it('has no main type without caution-or-high typed time, and none without the fields', () => {
    const none = distributionOf(
      stats([group('real', 600_000, 600_000, 0, 0, 0, { chin: 0, down: 0, both: 0 })]),
    );
    expect(postureFocus(none)?.main).toBeNull();
    expect(postureFocus(distributionOf(stats([group('real', 100, 100, 0, 0, 0)])))).toBeNull();
  });

  it('writes the per-mode line against caution-or-high time, largest first', () => {
    const summary = group('real', 600_000, 300_000, 200_000, 100_000, 0, {
      chin: 90_000,
      down: 150_000,
      both: 30_000,
    }).summary;
    expect(postureTypeLine(summary)).toBe('고개 숙임 60% · 앞으로 쏠림 30%');
    expect(postureTypeLine(group('real', 100, 100, 0, 0, 0).summary)).toBeNull();
  });
});
