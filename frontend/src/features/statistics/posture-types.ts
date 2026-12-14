import { displayPostureLabel, type DisplayPostureType, type PostureTime } from '@ecolephant/ai';
import type { Metrics } from '../../api/client';

/**
 * 주의 이상(주의·높음) 시간을 화면에 보이는 두 자세 유형으로 나눈 값.
 *
 * 서버는 저장된 세 유형(chin_forward / head_down / combined)별로 세고, 화면은 ai의
 * displayPostureType 규칙대로 combined를 '고개 숙임'에 넣는다(posture-display.ts).
 * 이 필드가 생기기 전에 저장된 세션 요약에는 값이 없으므로, 그때는 0으로 채우지 않고 null.
 */
export function postureTypeTime(summary: Metrics): PostureTime | null {
  const record = summary as Record<string, unknown>;
  const chin = typeof record.chin_forward_ms === 'number' ? record.chin_forward_ms : undefined;
  const down = typeof record.head_down_ms === 'number' ? record.head_down_ms : undefined;
  const both =
    typeof record.combined_posture_ms === 'number' ? record.combined_posture_ms : undefined;

  if (chin === undefined || down === undefined || both === undefined) return null;
  return { chin_forward: chin, head_down: down + both };
}

export const POSTURE_TYPES: readonly DisplayPostureType[] = ['head_down', 'chin_forward'];

/** 짧은 이름 (한 줄 요약용) */
export const postureShortLabel: Record<DisplayPostureType, string> = {
  head_down: '고개 숙임',
  chin_forward: '앞으로 쏠림',
};

export { displayPostureLabel };

export const share = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/**
 * "주의 이상일 때 고개 숙임 63% · 앞으로 쏠림 37%".
 * 분모는 주의+높음 시간이라, 유형이 없는 창이 있으면 합이 100%보다 작을 수 있다(채우지 않음).
 * 유형별 값이 없거나 주의 이상 시간이 없으면 null.
 */
export function postureTypeLine(summary: Metrics): string | null {
  const time = postureTypeTime(summary);
  const bad = summary.caution_duration_ms + summary.high_duration_ms;
  if (!time || bad <= 0 || time.chin_forward + time.head_down <= 0) return null;
  return [...POSTURE_TYPES]
    .sort((a, b) => time[b] - time[a])
    .map((type) => `${postureShortLabel[type]} ${share(time[type], bad)}%`)
    .join(' · ');
}
