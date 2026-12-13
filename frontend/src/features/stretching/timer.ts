import { create } from 'zustand';
import type { StretchAttempt } from '@ecolephant/ai';

/** Rest between repetitions, seconds (draft, DEC-007 like the hold times). */
export const REST_SECONDS = 5;

export type StretchTimer =
  | { phase: 'hold'; rep: number; reps: number; remaining: number; held: number }
  | { phase: 'rest'; rep: number; reps: number; remaining: number }
  | { phase: 'done'; reps: number };

/**
 * Where a guided stretch is after `elapsedMs`: hold → rest → hold … → done.
 * `rep` counts from 1. `remaining` and `held` are whole seconds for display.
 */
export function stretchTimer(
  elapsedMs: number,
  holdSeconds: number,
  reps: number,
  restSeconds = REST_SECONDS,
): StretchTimer {
  const holdMs = holdSeconds * 1000;
  const cycleMs = holdMs + restSeconds * 1000;
  const t = Math.max(0, elapsedMs);
  const index = Math.floor(t / cycleMs);
  if (index >= reps || (index === reps - 1 && t - index * cycleMs >= holdMs))
    return { phase: 'done', reps };
  const inCycle = t - index * cycleMs;
  if (inCycle < holdMs)
    return {
      phase: 'hold',
      rep: index + 1,
      reps,
      remaining: Math.ceil((holdMs - inCycle) / 1000),
      held: Math.floor(inCycle / 1000),
    };
  return {
    phase: 'rest',
    rep: index + 1,
    reps,
    remaining: Math.ceil((cycleMs - inCycle) / 1000),
  };
}

/** What to remember when the user stops early or finishes (for recommendStretch). */
export function attemptFrom(
  id: StretchAttempt['id'],
  elapsedMs: number,
  holdSeconds: number,
  reps: number,
): StretchAttempt {
  const timer = stretchTimer(elapsedMs, holdSeconds, reps);
  if (timer.phase === 'done') return { id, completed: true };
  // A finished earlier repetition already reached the full hold.
  const heldSeconds = timer.rep > 1 || timer.phase === 'rest' ? holdSeconds : timer.held;
  return { id, completed: false, heldSeconds };
}

/** One stretch of a guide: a single alert stretch, or one step of the hourly routine. */
export interface GuideStep {
  stretch: { id: StretchAttempt['id'] };
  holdSeconds: number;
  reps: number;
}

/** Pause between two stretches of a routine, seconds (ai `routineTiming.changeSeconds`). */
export const CHANGE_SECONDS = 5;

export type RoutineTimer =
  | { phase: 'step'; index: number; stepMs: number; timer: StretchTimer }
  | { phase: 'change'; index: number; remaining: number }
  | { phase: 'done' };

/** One stretch from its first hold to the end of its last hold, with the rests between. */
export const stepMs = (step: GuideStep, restSeconds = REST_SECONDS) =>
  (step.holdSeconds * step.reps + restSeconds * (step.reps - 1)) * 1000;

/**
 * Where a routine is after `elapsedMs`: step 1 → change → step 2 … → done.
 * In `change`, `index` is the stretch coming next.
 */
export function routineTimer(
  elapsedMs: number,
  steps: readonly GuideStep[],
  restSeconds = REST_SECONDS,
  changeSeconds = CHANGE_SECONDS,
): RoutineTimer {
  let t = Math.max(0, elapsedMs);
  for (let index = 0; index < steps.length; index++) {
    const length = stepMs(steps[index], restSeconds);
    if (t < length) {
      const step = steps[index];
      return {
        phase: 'step',
        index,
        stepMs: t,
        timer: stretchTimer(t, step.holdSeconds, step.reps, restSeconds),
      };
    }
    t -= length;
    if (index === steps.length - 1) break;
    const change = changeSeconds * 1000;
    if (t < change)
      return { phase: 'change', index: index + 1, remaining: Math.ceil((change - t) / 1000) };
    t -= change;
  }
  return { phase: 'done' };
}

/**
 * What to remember when a guide closes: finished stretches as completed, the one in progress
 * with how long it was held, the ones not reached left out. Empty when never started.
 */
export function routineAttempts(
  elapsedMs: number | null,
  steps: readonly GuideStep[],
  restSeconds = REST_SECONDS,
  changeSeconds = CHANGE_SECONDS,
): StretchAttempt[] {
  if (elapsedMs === null) return [];
  const timer = routineTimer(elapsedMs, steps, restSeconds, changeSeconds);
  const reached = timer.phase === 'done' ? steps.length : timer.index;
  const attempts: StretchAttempt[] = steps
    .slice(0, reached)
    .map((step) => ({ id: step.stretch.id, completed: true }));
  if (timer.phase === 'step') {
    const step = steps[timer.index];
    attempts.push(attemptFrom(step.stretch.id, timer.stepMs, step.holdSeconds, step.reps));
  }
  return attempts;
}

/**
 * Stretch attempts of this browser tab, newest last. Memory only: nothing about stretching is
 * stored or sent to the server.
 */
export const useStretchHistory = create<{
  attempts: StretchAttempt[];
  add: (attempt: StretchAttempt) => void;
}>((set) => ({
  attempts: [],
  add: (attempt) => set((state) => ({ attempts: [...state.attempts, attempt].slice(-20) })),
}));
