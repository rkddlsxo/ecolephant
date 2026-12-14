import { routineEveryLabel } from '../measurement/demo-timing';
import type { HourlyRoutine, RoutineStep, StretchRecommendation } from '@ecolephant/ai';

/**
 * What the stretching guide shows: one stretch from a posture alert, or the hourly routine
 * (several stretches in a row). The rules that pick them live in ai/src/stretching.ts.
 */
export interface GuidePlan {
  /** Only for a routine: its name, the line about the last hour and the estimated length. */
  routine: { title: string; message: string; totalSeconds: number } | null;
  steps: readonly RoutineStep[];
  tip: string | null;
  caution: string;
}

export const planFromRecommendation = (recommendation: StretchRecommendation): GuidePlan => ({
  routine: null,
  steps: [
    {
      stretch: recommendation.stretch,
      holdSeconds: recommendation.holdSeconds,
      reps: recommendation.stretch.reps,
      eased: recommendation.eased,
    },
  ],
  tip: recommendation.tip,
  caution: recommendation.caution,
});

export const planFromRoutine = (
  routine: HourlyRoutine,
  text: { title: string; message: string } = {
    title: `${routineEveryLabel} 스트레칭 루틴`,
    message: routine.message,
  },
): GuidePlan => ({
  routine: { ...text, totalSeconds: routine.totalSeconds },
  steps: routine.steps,
  tip: routine.tip,
  caution: routine.caution,
});
