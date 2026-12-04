import { displayPostureType, type DisplayPostureType } from './posture-display';
import type { DerivedWindow, PostureType } from './types';

/**
 * Stretching recommendation by the shown posture type (posture-display.ts, 2026-11-28).
 *
 * Head forward → chin tuck; head down (also the stored "combined") → chest opener, then the side
 * and diagonal neck stretch, with the screen-height tip. 2026-12-04 (수연): the neck back stretch
 * (chin to chest) is replaced by the side/diagonal neck stretch, because pulling the head further
 * down is the same direction someone who has been looking down already held.
 *
 * Hourly routine (2026-12-04): after each hour of actual measuring time the app shows one of three
 * seated routines, chosen from that hour's windows (`chooseHourlyRoutine`). Both posture types,
 * or no bad posture at all, give the common routine.
 *
 * Pure rules, no network or storage. Not a medical prescription; every result carries the
 * stop-on-pain caution. Hold times, rests and the hourly thresholds are draft values (DEC-007).
 * 2026-12-04 (수연): routines kept to about a minute, so holds are 10 s (chin tuck 5 s).
 */
export type StretchId = 'neck_half_circle' | 'chin_tuck' | 'chest_opener' | 'neck_side_stretch';

export interface Stretch {
  id: StretchId;
  name: string;
  /** Default hold per repetition, seconds. */
  holdSeconds: number;
  reps: number;
  steps: readonly string[];
}

export const stretches: Record<StretchId, Stretch> = {
  neck_half_circle: {
    id: 'neck_half_circle',
    name: '목 반원 돌리기',
    holdSeconds: 10,
    reps: 1,
    steps: [
      '허리를 펴고 앉아 어깨에 힘을 빼요.',
      '턱을 가슴 쪽으로 살짝 내린 뒤 오른쪽 어깨 → 가운데 → 왼쪽 어깨로 천천히 반원을 그려요.',
      '뒤로는 젖히지 말고 앞쪽 반원만 천천히 왕복해요.',
    ],
  },
  chin_tuck: {
    id: 'chin_tuck',
    name: '턱 당기기',
    holdSeconds: 5,
    reps: 4,
    steps: [
      '허리를 펴고 정면을 봐요.',
      '고개를 숙이지 않고 턱을 뒤로 밀어 이중턱을 만들어요.',
      '그대로 유지한 뒤 천천히 풀어요.',
    ],
  },
  chest_opener: {
    id: 'chest_opener',
    name: '가슴 열고 날개뼈 모으기',
    holdSeconds: 10,
    reps: 2,
    steps: [
      '양손을 등 뒤에서 깍지 끼거나 팔을 뒤로 뻗어요.',
      '가슴을 앞으로 내밀며 날개뼈를 가운데로 모아요.',
      '어깨가 귀 쪽으로 올라가지 않게 내린 채 숨을 편하게 쉬며 유지해요.',
    ],
  },
  neck_side_stretch: {
    id: 'neck_side_stretch',
    name: '목 옆·대각선 스트레칭',
    holdSeconds: 10,
    reps: 2,
    steps: [
      '한 손으로 의자 옆이나 밑을 잡아 어깨가 들리지 않게 해요.',
      '반대 손으로 머리를 감싸 옆이나 대각선(약 45도) 아래로 천천히 당겨요.',
      '손으로 세게 당기지 말고 유지해요. 첫 번째는 오른쪽, 두 번째는 왼쪽이에요.',
    ],
  },
};

const stretchesForDisplay: Record<DisplayPostureType, readonly StretchId[]> = {
  chin_forward: ['chin_tuck'],
  head_down: ['chest_opener', 'neck_side_stretch'],
};

/** Stretches for each stored posture type (combined = head down, see posture-display.ts). */
export const stretchesForType: Record<PostureType, readonly StretchId[]> = {
  chin_forward: stretchesForDisplay.chin_forward,
  head_down: stretchesForDisplay.head_down,
  combined: stretchesForDisplay.head_down,
};

export const stretchCaution = '통증이나 어지러움이 느껴지면 바로 멈추세요. 의료 처방이 아니에요.';

const screenTip = '화면을 눈높이까지 올리면 고개를 덜 숙이게 돼요.';

export interface StretchAttempt {
  id: StretchId;
  /** Finished every repetition with the full hold. */
  completed: boolean;
  /** Longest hold actually reached, seconds (when not completed). */
  heldSeconds?: number;
}

export interface StretchHistory {
  /** Most recent last. */
  attempts: readonly StretchAttempt[];
  /** How often each posture type was detected recently (e.g. today's windows). */
  postureCounts?: Partial<Record<PostureType, number>>;
}

export type StretchReason = 'current_posture' | 'most_frequent_posture';

export interface StretchRecommendation {
  stretch: Stretch;
  holdSeconds: number;
  reason: StretchReason;
  /** Hold shortened because the last attempt of this stretch was not finished. */
  eased: boolean;
  tip: string | null;
  caution: string;
}

const MIN_HOLD_SECONDS = 3;

function mostFrequent(
  counts: Partial<Record<PostureType, number>> | undefined,
): DisplayPostureType | null {
  const shown: Record<DisplayPostureType, number> = { chin_forward: 0, head_down: 0 };
  for (const [type, count] of Object.entries(counts ?? {}) as [PostureType, number][]) {
    const display = displayPostureType(type);
    if (display) shown[display] += count ?? 0;
  }
  if (shown.head_down === 0 && shown.chin_forward === 0) return null;
  return shown.head_down >= shown.chin_forward ? 'head_down' : 'chin_forward';
}

/** Default hold, or a shorter one when the last attempt of this stretch was not finished. */
function holdFor(
  id: StretchId,
  attempts: readonly StretchAttempt[],
  base = stretches[id].holdSeconds,
) {
  const previous = [...attempts].reverse().find((attempt) => attempt.id === id);
  if (!previous || previous.completed) return { holdSeconds: base, eased: false };
  const reached = previous.heldSeconds ?? 0;
  const holdSeconds = Math.max(
    MIN_HOLD_SECONDS,
    Math.min(base - 1, Math.round(Math.max(reached, base * 0.6))),
  );
  return { holdSeconds, eased: true };
}

/**
 * Picks one stretch (the alert's "스트레칭할 시간이에요" button).
 * 1. Shown posture type: the current one, otherwise the most frequent in the history.
 * 2. Among that type's stretches, avoid repeating the one done last.
 * 3. If the last attempt of the chosen stretch was not finished, shorten the hold.
 * Returns null when there is no posture to correct.
 */
export function recommendStretch(
  current: PostureType | null,
  history: StretchHistory = { attempts: [] },
): StretchRecommendation | null {
  const type = displayPostureType(current) ?? mostFrequent(history.postureCounts);
  if (!type) return null;
  const reason: StretchReason = current ? 'current_posture' : 'most_frequent_posture';
  const candidates = stretchesForDisplay[type];
  const last = history.attempts.at(-1)?.id;
  const id = candidates.find((candidate) => candidate !== last) ?? candidates[0];
  return {
    stretch: stretches[id],
    ...holdFor(id, history.attempts),
    reason,
    tip: type === 'head_down' ? screenTip : null,
    caution: stretchCaution,
  };
}

// ---------------------------------------------------------------------------------------------
// Hourly routine (2026-12-04)

export type RoutineId = 'chin_forward' | 'head_down' | 'common';

export interface RoutineItem {
  id: StretchId;
  holdSeconds: number;
  reps: number;
}

const item = (id: StretchId, holdSeconds: number, reps: number): RoutineItem => ({
  id,
  holdSeconds,
  reps,
});

/**
 * Seated routines, in the order they are shown, each about a minute. The common one is both type
 * routines plus the half neck circle, with fewer repetitions so it stays close to a minute and a half.
 */
export const routines: Record<RoutineId, readonly RoutineItem[]> = {
  chin_forward: [item('chin_tuck', 5, 4), item('neck_side_stretch', 10, 2)],
  head_down: [item('chest_opener', 10, 2), item('neck_side_stretch', 10, 2)],
  common: [
    item('neck_half_circle', 10, 1),
    item('chin_tuck', 5, 3),
    item('chest_opener', 10, 1),
    item('neck_side_stretch', 10, 2),
  ],
};

/** Draft thresholds for picking the hourly routine (DEC-007 like the hold times). */
export const hourlyRoutineRule = {
  /** A posture type counts for the hour only with at least this much caution-or-high time. */
  minPostureMs: 60_000,
  /** With both types counting, the smaller one's share of the bad-posture time that gives the common routine. */
  commonShare: 0.3,
} as const;

/** Rest between repetitions and the pause between two stretches, seconds (for the time estimate). */
export const routineTiming = { restSeconds: 5, changeSeconds: 5 } as const;

export type HourlyReason = 'chin_forward' | 'head_down' | 'both' | 'good';

const hourlyMessages: Record<HourlyReason, string> = {
  chin_forward: '지난 1시간 동안 고개 앞으로 쏠림이 많았어요.',
  head_down: '지난 1시간 동안 고개 숙임이 많았어요.',
  both: '지난 1시간 동안 두 가지 자세가 모두 보였어요.',
  good: '자세가 좋았어요! 가볍게 풀어 볼까요?',
};

export type PostureTime = Record<DisplayPostureType, number>;

/**
 * Caution-or-high time per shown posture type, milliseconds. Only valid windows count: paused
 * (stretching included), calibrating and unknown windows are left out. Nothing is stored.
 */
export function postureTime(windows: readonly DerivedWindow[]): PostureTime {
  const time: PostureTime = { chin_forward: 0, head_down: 0 };
  for (const window of windows) {
    if (window.quality !== 'valid') continue;
    if (window.posture_level !== 'caution' && window.posture_level !== 'high') continue;
    const type = displayPostureType(window.posture_type);
    if (type) time[type] += window.duration_ms;
  }
  return time;
}

export interface RoutineStep {
  stretch: Stretch;
  holdSeconds: number;
  /** Repetitions in this routine (may differ from `stretch.reps`, the single-stretch default). */
  reps: number;
  eased: boolean;
}

export interface HourlyRoutine {
  id: RoutineId;
  reason: HourlyReason;
  /** One line for the top of the guide. */
  message: string;
  steps: readonly RoutineStep[];
  /** Estimated length including rests and the change between stretches, seconds. */
  totalSeconds: number;
  tip: string | null;
  caution: string;
}

/** Which routine an hour gets. The two thresholds are `hourlyRoutineRule`. */
export function hourlyReason(time: PostureTime, rule = hourlyRoutineRule): HourlyReason {
  const forward = time.chin_forward >= rule.minPostureMs;
  const down = time.head_down >= rule.minPostureMs;
  if (!forward && !down) return 'good';
  if (forward !== down) return forward ? 'chin_forward' : 'head_down';
  const total = time.chin_forward + time.head_down;
  const smaller = Math.min(time.chin_forward, time.head_down);
  if (smaller / total >= rule.commonShare) return 'both';
  return time.head_down >= time.chin_forward ? 'head_down' : 'chin_forward';
}

export function routineSeconds(
  steps: readonly Pick<RoutineStep, 'holdSeconds' | 'reps'>[],
  timing = routineTiming,
): number {
  const moving = steps.reduce(
    (sum, step) => sum + step.holdSeconds * step.reps + timing.restSeconds * (step.reps - 1),
    0,
  );
  return moving + timing.changeSeconds * Math.max(0, steps.length - 1);
}

/**
 * The routine for the hour that just ended.
 * `windows`: that hour's 1 s windows (the app collects them and clears them after the routine).
 * `attempts`: earlier stretch attempts, so an unfinished stretch gets a shorter hold.
 */
export function chooseHourlyRoutine(
  windows: readonly DerivedWindow[],
  attempts: readonly StretchAttempt[] = [],
  rule = hourlyRoutineRule,
): HourlyRoutine {
  const reason = hourlyReason(postureTime(windows), rule);
  const id: RoutineId = reason === 'both' || reason === 'good' ? 'common' : reason;
  const steps = routines[id].map((entry) => ({
    stretch: stretches[entry.id],
    reps: entry.reps,
    ...holdFor(entry.id, attempts, entry.holdSeconds),
  }));
  return {
    id,
    reason,
    message: hourlyMessages[reason],
    steps,
    totalSeconds: routineSeconds(steps),
    tip: reason === 'head_down' || reason === 'both' ? screenTip : null,
    caution: stretchCaution,
  };
}
