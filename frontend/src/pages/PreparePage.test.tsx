import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
import { PreparePage } from './PreparePage';
import { initialMeasurement, useMeasurement } from '../state/measurement';
import { cameraPipeline } from '../features/measurement/camera-pipeline';
import { stopBackgroundCamera } from '../features/camera/background-camera';

const track = {
  readyState: 'live',
  stop: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  getSettings: () => ({ width: 1280, height: 720 }),
};
const stream = {
  getTracks: () => [track],
  getVideoTracks: () => [track],
} as unknown as MediaStream;
let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  getUserMedia = vi.fn().mockResolvedValue(stream);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  // The pose model is not loaded in tests.
  vi.spyOn(cameraPipeline, 'attach').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  stopBackgroundCamera();
  useMeasurement.setState(initialMeasurement, true);
  vi.restoreAllMocks();
});

it('shows no camera button before a measurement and does not turn the camera on', () => {
  render(<PreparePage />);
  expect(screen.getByRole('heading', { name: '자세 확인' })).toBeInTheDocument();
  expect(screen.getByText('측정을 시작하면 카메라가 켜져요')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '카메라 켜기' })).toBeNull();
  expect(screen.queryByText('표준 자세 등록하기')).toBeNull();
  expect(getUserMedia).not.toHaveBeenCalled();
});

it('turns the camera on by itself while a camera measurement runs', async () => {
  useMeasurement.setState({ phase: 'active', input: 'camera' });
  render(<PreparePage />);
  await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByText('카메라를 켜는 중이에요')).toBeNull());
  expect(screen.queryByRole('button', { name: '카메라 켜기' })).toBeNull();
});

it('is a view only: no buttons or links before or during a measurement', async () => {
  const { unmount } = render(<PreparePage />);
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  unmount();

  useMeasurement.setState({ phase: 'active', input: 'camera' });
  render(<PreparePage />);
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText('카메라를 켜는 중이에요')).toBeNull());
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
});
