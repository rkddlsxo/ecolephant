import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeMiniWindow, miniWindowSupported, openMiniWindow, useMiniWindow } from './MiniWindow';

/** A fake Document Picture-in-Picture window: a second same-origin document, like Chrome's. */
function fakePip() {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  win.close = () => {
    win.dispatchEvent(new Event('pagehide'));
    frame.remove();
  };
  const requestWindow = vi.fn(async () => win);
  (window as unknown as { documentPictureInPicture?: unknown }).documentPictureInPicture = {
    requestWindow,
    window: null,
  };
  return { win, requestWindow };
}

afterEach(() => {
  act(() => closeMiniWindow());
  delete (window as unknown as { documentPictureInPicture?: unknown }).documentPictureInPicture;
});

describe('mini window (Document Picture-in-Picture)', () => {
  it('is not offered where the browser has no Document Picture-in-Picture', async () => {
    expect(miniWindowSupported()).toBe(false);
    expect(await openMiniWindow()).toBe(false);
  });

  it('opens one small window with the measurement status and closes it', async () => {
    const { win, requestWindow } = fakePip();
    await act(async () => {
      expect(await openMiniWindow()).toBe(true);
    });
    expect(requestWindow).toHaveBeenCalledWith({ width: 300, height: 240 });
    expect(useMiniWindow.getState().open).toBe(true);
    expect(win.document.querySelector('.mini-window-status')?.textContent).toBe('대기');
    expect(win.document.querySelector('.mini-window-off')?.textContent).toBe(
      '카메라가 꺼져 있어요',
    );

    // a second request while open does not open another window
    await act(async () => {
      await openMiniWindow();
    });
    expect(requestWindow).toHaveBeenCalledTimes(1);

    act(() => closeMiniWindow());
    expect(useMiniWindow.getState().open).toBe(false);
  });
});
