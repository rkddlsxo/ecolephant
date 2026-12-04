import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  holdCamera,
  setPreviewStream,
  stopBackgroundCamera,
  takeHeldCamera,
  useLiveCamera,
} from './background-camera';

function fakeStream() {
  const track = {
    readyState: 'live',
    stop: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream;
}

afterEach(() => {
  stopBackgroundCamera();
  useLiveCamera.setState({ stream: null });
  vi.restoreAllMocks();
});

describe('live camera stream for the mini window and camera check page', () => {
  it('follows the stream from the background to the calibration preview and back', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const stream = fakeStream();

    holdCamera(stream); // left the measure page during a measurement
    expect(useLiveCamera.getState().stream).toBe(stream);

    // the calibration page takes it back: briefly empty, then the preview publishes it
    expect(takeHeldCamera()).toBe(stream);
    setPreviewStream(stream);
    expect(useLiveCamera.getState().stream).toBe(stream);

    // leaving the calibration page hands it to the background again
    setPreviewStream(null, stream);
    holdCamera(stream);
    expect(useLiveCamera.getState().stream).toBe(stream);
  });

  it('a preview letting go of another stream does not clear the current one', () => {
    const current = fakeStream();
    setPreviewStream(current);
    setPreviewStream(null, fakeStream());
    expect(useLiveCamera.getState().stream).toBe(current);
    setPreviewStream(null, current);
    expect(useLiveCamera.getState().stream).toBeNull();
  });
});
