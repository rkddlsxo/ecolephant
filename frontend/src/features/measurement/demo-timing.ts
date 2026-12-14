import {
  chooseHourlyRoutine,
  hourlyRoutineRule,
  policy,
  routineSeconds,
  routineTiming,
  type DerivedWindow,
  type HourlyRoutine,
  type StretchAttempt,
} from '@ecolephant/ai';

/**
 * 시연용 짧은 시간 (VITE_DEMO_TIMING=1 일 때만).
 * - 높음이 3초 이어지면 1차 알림 (원래 정책 20초)
 * - 1차 뒤 5초 더 이어지면 2차 알림 (원래 30초)
 * - 1차 알림 뒤 15초 동안은 새 알림을 쉼 (원래 5분)
 * - 측정 10초마다 스트레칭 루틴 (원래 1시간)
 * 서버와 맞추는 정책 ID·버전은 그대로라서 기록에는 원래 정책으로 남는다. 배포 빌드에는 켜지 않는다.
 */
// 테스트는 내 컴퓨터의 .env.local과 상관없이 원래 시간으로 돈다.
export const demoTiming =
  import.meta.env.VITE_DEMO_TIMING === '1' && import.meta.env.MODE !== 'test';

export const DEMO_FIRST_ALERT_MS = 3_000;
export const DEMO_SECOND_ALERT_MS = 5_000;
export const DEMO_COOLDOWN_MS = 15_000;
export const DEMO_ROUTINE_MS = 10_000;

/** 알림 판단(ai/alerts.ts)은 정책 값을 그때그때 읽으므로 앱 시작 때 한 번 바꿔 둔다. */
export function applyDemoTiming(enabled: boolean = demoTiming) {
  if (!enabled) return;
  policy.alerts.first_after_ms = DEMO_FIRST_ALERT_MS;
  policy.alerts.second_after_first_ms = DEMO_SECOND_ALERT_MS;
  policy.alerts.cooldown_ms = DEMO_COOLDOWN_MS;
}

/** 화면 문구용 루틴 간격 ('1시간' 또는 '10초') */
export const routineEveryLabel = demoTiming ? '10초' : '1시간';

/**
 * 시연에서 맞춤 루틴이 갈리도록: 원래는 한 자세가 1시간 중 60초 이상(주의·높음)이어야
 * 그 자세용 루틴을 고르는데, 10초 주기에선 영영 못 채워 늘 공통 루틴만 나온다.
 * 시연 때는 3초로 낮춘다. 둘 다 보이는지 가르는 비율은 그대로.
 */
export const DEMO_MIN_POSTURE_MS = 3_000;

/** 시연용 루틴 길이: 동작마다 4초 유지, 쉬는 시간·동작 사이 2초 (공통 루틴 약 28초) */
export const DEMO_HOLD_SECONDS = 4;
export const stretchTiming: { restSeconds: number; changeSeconds: number } = demoTiming
  ? { restSeconds: 2, changeSeconds: 2 }
  : routineTiming;

export function chooseRoutine(
  windows: readonly DerivedWindow[],
  attempts: readonly StretchAttempt[] = [],
  demo: boolean = demoTiming,
): HourlyRoutine {
  if (!demo) return chooseHourlyRoutine(windows, attempts);
  const rule = {
    ...hourlyRoutineRule,
    minPostureMs: DEMO_MIN_POSTURE_MS,
  } as unknown as typeof hourlyRoutineRule;
  const routine = chooseHourlyRoutine(windows, attempts, rule);
  // 동작은 그대로, 한 번에 4초씩만 (목 옆 늘리기는 좌우 두 번)
  const steps = routine.steps.map((step) => ({
    ...step,
    holdSeconds: Math.min(step.holdSeconds, DEMO_HOLD_SECONDS),
    reps: step.stretch.id === 'neck_side_stretch' ? 2 : 1,
  }));
  return {
    ...routine,
    steps,
    totalSeconds: routineSeconds(steps, stretchTiming as unknown as typeof routineTiming),
    message: routine.message.replace('지난 1시간', `지난 ${routineEveryLabel}`),
  };
}
