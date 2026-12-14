import {
  chooseHourlyRoutine,
  hourlyReason,
  type DerivedWindow,
  type DisplayPostureType,
  type HourlyReason,
  type PostureTime,
  type StretchAttempt,
} from '@ecolephant/ai';
import type { Statistics } from '../../api/client';
import { postureTypeTime } from '../statistics/posture-types';
import { planFromRoutine, type GuidePlan } from './plan';

/**
 * 앱 화면의 "내 자세 분포 맞춤" 스트레칭.
 *
 * 서버 통계의 자세 유형별 주의 이상 시간(chin_forward_ms·head_down_ms·combined_posture_ms)을
 * 화면 규칙대로 두 유형(고개 앞으로 쏠림 / 고개 숙임)으로 합친 뒤, 컴퓨터의 1시간 루틴과 같은
 * 규칙(ai hourlyReason: 유형별 1분 이상, 작은 쪽이 30% 이상이면 공통)으로 루틴을 고른다.
 * 기간만 "지난 1시간"이 아니라 "최근 7일"이다.
 *
 * 유형별 값이 없는 예전 서버 응답이면 유형을 추측하지 않고, 있던 '앞쏠림 의심' 시간(높음만)으로
 * 앞쏠림 루틴 여부만 고른다.
 */

export interface PostureDistribution {
  validMs: number;
  normalMs: number;
  cautionMs: number;
  highMs: number;
  forwardMs: number;
  /** 주의 이상 시간의 화면 유형별 합. 유형별 값이 없는 그룹이 하나라도 있으면 null. */
  types: PostureTime | null;
}

/** 실측(real) 그룹만 합친다. 유효 측정 시간이 없으면 null. */
export function distributionOf(stats: Statistics | undefined): PostureDistribution | null {
  const real = stats?.groups.filter((group) => group.data_source === 'real') ?? [];
  const sum = real.reduce<PostureDistribution>(
    (acc, { summary }) => {
      const time = postureTypeTime(summary);
      return {
        validMs: acc.validMs + summary.valid_duration_ms,
        normalMs: acc.normalMs + summary.normal_duration_ms,
        cautionMs: acc.cautionMs + summary.caution_duration_ms,
        highMs: acc.highMs + summary.high_duration_ms,
        forwardMs: acc.forwardMs + summary.forward_head_suspected_ms,
        types:
          acc.types && time
            ? {
                chin_forward: acc.types.chin_forward + time.chin_forward,
                head_down: acc.types.head_down + time.head_down,
              }
            : null,
      };
    },
    {
      validMs: 0,
      normalMs: 0,
      cautionMs: 0,
      highMs: 0,
      forwardMs: 0,
      types: { chin_forward: 0, head_down: 0 },
    },
  );
  return sum.validMs > 0 ? sum : null;
}

export interface PostureFocus {
  /** 1시간 루틴과 같은 규칙의 결과: 한 유형 / 둘 다 / 뚜렷한 유형 없음 */
  reason: HourlyReason;
  /** 주의 이상 시간이 더 긴 유형. 주의 이상 유형 시간이 없으면 null. */
  main: DisplayPostureType | null;
  time: PostureTime;
  /** 주의 이상(주의+높음) 시간 */
  badMs: number;
}

/** 최근 7일 주된 자세. 유형별 값이 없으면 null(추측하지 않음). */
export function postureFocus(distribution: PostureDistribution | null): PostureFocus | null {
  if (!distribution?.types) return null;
  const time = distribution.types;
  const main =
    time.head_down + time.chin_forward <= 0
      ? null
      : time.head_down >= time.chin_forward
        ? 'head_down'
        : 'chin_forward';
  return {
    reason: hourlyReason(time),
    main,
    time,
    badMs: distribution.cautionMs + distribution.highMs,
  };
}

/** chooseHourlyRoutine에 넘길 창 하나. 실제 측정 창이 아니라 유형별 합계 시간을 담는다. */
function typedWindow(type: DisplayPostureType, durationMs: number): DerivedWindow {
  const forward = type === 'chin_forward';
  return {
    seq: 0,
    elapsed_start_ms: 0,
    duration_ms: durationMs,
    calibration_epoch: 0,
    active_mode: 'webcam',
    quality: 'valid',
    camera_estimate_deg: null,
    head_flexion_deg: null,
    display_angle_deg: null,
    posture_level: forward ? 'high' : 'caution',
    reason_code: forward ? 'forward_shift' : 'head_flexion',
    confidence: 'single_sensor',
    camera_forward_change: null,
    camera_drop_change: null,
    camera_nose_drop_change: null,
    posture_type: type,
  };
}

const percent = (part: number, whole: number) => Math.round((part / whole) * 100);

const typedText: Partial<Record<HourlyReason, { title: string; message: string }>> = {
  chin_forward: {
    title: '앞쏠림 맞춤 루틴',
    message: '최근 7일 동안 고개가 앞으로 쏠린 시간이 많았어요. 턱 당기기 위주로 풀어 볼까요?',
  },
  head_down: {
    title: '고개 숙임 맞춤 루틴',
    message: '최근 7일 동안 고개를 숙인 시간이 많았어요. 가슴을 열고 목 옆을 풀어 볼까요?',
  },
  both: {
    title: '공통 스트레칭 루틴',
    message: '최근 7일 동안 두 가지 자세가 모두 보였어요. 목과 어깨를 고르게 풀어 볼까요?',
  },
};

export function personalPlan(
  distribution: PostureDistribution | null,
  attempts: readonly StretchAttempt[] = [],
): GuidePlan {
  if (!distribution)
    return planFromRoutine(chooseHourlyRoutine([], attempts), {
      title: '공통 스트레칭 루틴',
      message: '목과 어깨를 가볍게 풀어 볼까요?',
    });
  const windows: DerivedWindow[] = [];
  if (distribution.types) {
    for (const type of ['chin_forward', 'head_down'] as const)
      if (distribution.types[type] > 0) windows.push(typedWindow(type, distribution.types[type]));
  } else if (distribution.forwardMs > 0) {
    windows.push(typedWindow('chin_forward', distribution.forwardMs));
  }
  const routine = chooseHourlyRoutine(windows, attempts);
  const text = typedText[routine.reason];
  if (text) return planFromRoutine(routine, text);
  const bad = distribution.cautionMs + distribution.highMs;
  return planFromRoutine(routine, {
    title: '공통 스트레칭 루틴',
    message:
      percent(bad, distribution.validMs) >= 30
        ? `최근 7일 측정 시간의 ${percent(bad, distribution.validMs)}%가 주의 이상 자세였어요. 목과 어깨를 고르게 풀어 볼까요?`
        : '최근 7일 자세가 대체로 좋았어요. 가볍게 풀어 볼까요?',
  });
}
