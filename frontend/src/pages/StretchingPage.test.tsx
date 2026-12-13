import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  takeHourWindows: vi.fn(() => []),
  hourWindowsSoFar: vi.fn(() => []),
  pause: vi.fn(),
}));
vi.mock('../features/measurement/controller', () => ({
  measurement: {
    routineEveryMs: 60 * 60 * 1000,
    takeHourWindows: mocks.takeHourWindows,
    hourWindowsSoFar: mocks.hourWindowsSoFar,
    pause: mocks.pause,
  },
}));
import { StretchingPage } from './StretchingPage';
import { initialMeasurement, useMeasurement } from '../state/measurement';

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => {
  cleanup();
  useMeasurement.setState(initialMeasurement, true);
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it('shows the common routine guide right away, with no extra button and no close before start', () => {
  render(<StretchingPage />);
  expect(screen.getByText('공통 스트레칭 루틴')).toBeInTheDocument();
  expect(screen.getByRole('list', { name: '루틴 순서' })).toBeInTheDocument();
  expect(screen.queryByText(/자세가 좋았어요/)).toBeNull();
  expect(screen.queryByRole('button', { name: '공통 루틴 해 보기' })).toBeNull();
  expect(screen.queryByRole('button', { name: '나중에 할게요' })).toBeNull();
  expect(screen.getByRole('button', { name: '시작' })).toBeInTheDocument();
  expect(mocks.pause).not.toHaveBeenCalled();
});

it('only showing the guide while measuring does not pause; start does, and the hour keeps counting', () => {
  useMeasurement.setState({ phase: 'active', routineMs: 45 * 60 * 1000 });
  render(<StretchingPage />);
  expect(screen.getByText(/약 15분/)).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: '다음 루틴까지' })).toHaveAttribute(
    'aria-valuenow',
    '75',
  );
  expect(mocks.pause).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '시작' }));
  expect(mocks.pause).toHaveBeenCalledOnce();
  expect(mocks.takeHourWindows).not.toHaveBeenCalled();
});

it('shows the due hourly routine right away and takes the hour when it starts', () => {
  useMeasurement.setState({ phase: 'active', routineDue: true });
  render(<StretchingPage />);
  expect(screen.getByText('1시간 스트레칭 루틴')).toBeInTheDocument();
  expect(mocks.hourWindowsSoFar).toHaveBeenCalled();
  expect(mocks.takeHourWindows).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '시작' }));
  expect(mocks.takeHourWindows).toHaveBeenCalledOnce();
  expect(mocks.pause).toHaveBeenCalledOnce();
  // The routine stays on screen after the hour is taken.
  act(() => useMeasurement.setState({ routineDue: false }));
  expect(screen.getByText(/1시간 스트레칭 루틴/)).toBeInTheDocument();
});

it('skips the due routine from the guide and shows the common one again', () => {
  useMeasurement.setState({ phase: 'active', routineDue: true });
  render(<StretchingPage />);
  fireEvent.click(screen.getByRole('button', { name: '이번엔 건너뛸게요' }));
  expect(mocks.takeHourWindows).toHaveBeenCalledOnce();
  expect(mocks.pause).not.toHaveBeenCalled();
  act(() => useMeasurement.setState({ routineDue: false }));
  expect(screen.getByText(/공통 스트레칭 루틴/)).toBeInTheDocument();
});
