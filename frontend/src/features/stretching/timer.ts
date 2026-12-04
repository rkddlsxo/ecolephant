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
