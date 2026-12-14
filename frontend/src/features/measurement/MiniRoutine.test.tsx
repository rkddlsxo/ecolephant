import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { initialMeasurement, useMeasurement } from '../../state/measurement';
import { MiniRoutineAsk, MiniRoutinePlayer, useMiniRoutine } from './MiniRoutine';

afterEach(() => {
  cleanup();
  useMeasurement.setState(initialMeasurement);
  useMiniRoutine.setState({ plan: null, startedAt: null, paused: false });
});

it('starts the stretching routine inside the mini window and takes the due hour', () => {
  useMeasurement.setState({ routineDue: true, routineMs: 3_600_000 });
  render(<MiniRoutineAsk mascotUrl="/mascot.png" />);
  fireEvent.click(screen.getByRole('button', { name: '여기서 시작' }));
  expect(useMiniRoutine.getState().plan?.steps.length).toBeGreaterThan(0);
  expect(useMeasurement.getState().routineDue).toBe(false);
  render(<MiniRoutinePlayer />);
  expect(screen.getByRole('progressbar', { name: '스트레칭 루틴 진행' })).toBeInTheDocument();
  act(() => fireEvent.click(screen.getByRole('button', { name: '스트레칭 그만하기' })));
  expect(useMiniRoutine.getState().plan).toBeNull();
});

it('skips the due routine for later from the mini window', () => {
  useMeasurement.setState({ routineDue: true });
  render(<MiniRoutineAsk mascotUrl="/mascot.png" />);
  fireEvent.click(screen.getByRole('button', { name: '나중에' }));
  expect(useMeasurement.getState().routineDue).toBe(false);
  expect(useMiniRoutine.getState().plan).toBeNull();
});
