/**
 * Browser system notification for posture alerts (Notification API), so a user without the
 * macOS helper still sees the alert while another app or tab is in front.
 *
 * - Permission is asked only from a user action (docs/measurement/notifications.md).
 * - The text never carries angles, change values or other posture numbers: it stays in the
 *   OS notification centre.
 * - `delivered` means the browser reported the notification as shown (`show` event), not that
 *   the user saw it. OS focus modes can still hide it.
 * - Recorded as `channel: 'system'`, the same value ADR-0005 uses for the helper overlay, until
 *   a separate channel value is decided (temporary; see the report of this change).
 */

export type SystemAlertPermission = NotificationPermission | 'unsupported';
export type SystemAlertResult = 'delivered' | 'denied' | 'unsupported' | 'failed';

interface NotificationLike {
  onshow: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclick: ((event: unknown) => void) | null;
  close(): void;
}

interface NotificationApi {
  readonly permission: NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  new (title: string, options?: NotificationOptions): NotificationLike;
}

export interface SystemAlertEnv {
  api: NotificationApi | null;
  focus: () => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
}

/** No `show` event within this time counts as failed. */
export const SHOW_TIMEOUT_MS = 3000;
const TAG = 'ecolephant-posture-alert';

export const systemAlertText: Record<1 | 2, { title: string; body: string }> = {
  1: { title: '자세 확인', body: '표준 자세에서 벗어난 상태가 이어지고 있어요.' },
  2: { title: '자세 확인', body: '아직 표준 자세로 돌아오지 않았어요.' },
};

function browserEnv(): SystemAlertEnv {
  const usable =
    typeof window !== 'undefined' && window.isSecureContext && 'Notification' in window;
  return {
    api: usable ? (window.Notification as unknown as NotificationApi) : null,
    focus: () => window.focus(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  };
}

export class SystemAlert {
  private current: NotificationLike | null = null;

  constructor(private readonly env: () => SystemAlertEnv = browserEnv) {}

  permission(): SystemAlertPermission {
    const api = this.env().api;
    return api ? api.permission : 'unsupported';
  }

  /** Call only from a click or key press: browsers ignore or block requests without one. */
  async requestPermission(): Promise<SystemAlertPermission> {
    const api = this.env().api;
    if (!api) return 'unsupported';
    if (api.permission !== 'default') return api.permission;
    try {
      return await api.requestPermission();
    } catch {
      return api.permission;
    }
  }

  /**
   * Shows the stage's notification. Resolves to null when permission was never asked (nothing
   * to record), otherwise to the result for `alert_delivery`.
   */
  show(
    stage: 1 | 2,
    text: { title: string; body: string } = systemAlertText[stage],
  ): Promise<SystemAlertResult | null> {
    const env = this.env();
    if (!env.api) return Promise.resolve('unsupported');
    if (env.api.permission === 'denied') return Promise.resolve('denied');
    if (env.api.permission !== 'granted') return Promise.resolve(null);
    this.close();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: SystemAlertResult) => {
        if (settled) return;
        settled = true;
        env.clearTimer(timer);
        resolve(result);
      };
      const timer = env.setTimer(() => finish('failed'), SHOW_TIMEOUT_MS);
      let notification: NotificationLike;
      try {
        // Same tag: the stage 2 notification replaces stage 1 instead of piling up.
        notification = new env.api!(text.title, {
          body: text.body,
          tag: TAG,
          // Sound is its own channel and plays only when the user turned it on.
          silent: true,
        });
      } catch {
        finish('failed');
        return;
      }
      this.current = notification;
      notification.onshow = () => finish('delivered');
      notification.onerror = () => finish('failed');
      notification.onclick = () => {
        env.focus();
        notification.close();
      };
    });
  }

  /** Takes the notification down (posture corrected, pause, end). */
  close() {
    const current = this.current;
    this.current = null;
    if (!current) return;
    try {
      current.close();
    } catch {
      // already gone
    }
  }
}

export const systemAlert = new SystemAlert();

/** The tab is not what the user is looking at, so the on-page alert alone would be missed. */
export function pageOutOfView() {
  if (typeof document === 'undefined') return false;
  return document.hidden || !document.hasFocus();
}
