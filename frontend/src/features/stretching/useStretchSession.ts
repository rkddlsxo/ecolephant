import { useEffect, useRef, useState } from 'react';
import type { StretchAttempt } from '@ecolephant/ai';
import { measurement } from '../measurement/controller';
import { useMeasurement } from '../../state/measurement';
import type { GuidePlan } from './plan';
import { useStretchHistory } from './timer';

/**
 * A stretching guide. Pressing start pauses an active measurement (the movement itself would be
 * judged as bad posture); it resumes when the guide closes or the page is left. Only showing
 * the guide does not pause anything.
 */
export function useStretchSession() {
  const [plan, setPlan] = useState<GuidePlan | null>(null);
  const pausedForStretch = useRef(false);
  const addAttempt = useStretchHistory((value) => value.add);

  const resume = () => {
    if (pausedForStretch.current && useMeasurement.getState().phase === 'paused')
      measurement.pause();
    pausedForStretch.current = false;
  };

  const open = (next: GuidePlan) => setPlan(next);

  const start = () => {
    if (useMeasurement.getState().phase === 'active') {
      measurement.pause();
      pausedForStretch.current = true;
    }
  };

  const close = (attempts: StretchAttempt[]) => {
    attempts.forEach(addAttempt);
    setPlan(null);
    resume();
  };

  // Leaving the page with the guide running must not leave the measurement paused.
  useEffect(
    () => () => {
      if (pausedForStretch.current && useMeasurement.getState().phase === 'paused')
        measurement.pause();
    },
    [],
  );

  return { plan, open, start, close };
}
