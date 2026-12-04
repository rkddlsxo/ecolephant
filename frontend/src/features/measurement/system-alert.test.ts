import { describe, expect, it, vi } from 'vitest';
import { SHOW_TIMEOUT_MS, SystemAlert, systemAlertText, type SystemAlertEnv } from './system-alert';

function fakeEnv(permission: NotificationPermission, answer: NotificationPermission = permission) {
  const created: { title: string; options?: NotificationOptions; instance: FakeNotification }[] =
    [];
  const timers: { fn: () => void; id: number }[] = [];
  const focus = vi.fn();
  class FakeNotification {
    static permission = permission;
    static requestPermission = vi.fn(async () => {
      FakeNotification.permission = answer;
      return answer;
    });
    onshow: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onclick: ((event: unknown) => void) | null = null;
    closed = false;
    constructor(title: string, options?: NotificationOptions) {
      created.push({ title, options, instance: this });
    }
    close() {
      this.closed = true;
    }
  }
  let nextId = 0;
  const env: SystemAlertEnv = {
    api: FakeNotification,
    focus,
    setTimer: (fn) => {
      const id = ++nextId;
      timers.push({ fn, id });
      return id;
    },
    clearTimer: (id) => {
      const index = timers.findIndex((timer) => timer.id === id);
      if (index >= 0) timers.splice(index, 1);
    },
  };
  return {
    alert: new SystemAlert(() => env),
    api: FakeNotification,
    created,
    focus,
    fireTimers: () => timers.splice(0).forEach((timer) => timer.fn()),
  };
}

describe('system notification alert', () => {
  it('reports unsupported without the Notification API', async () => {
    const alert = new SystemAlert(() => ({
      api: null,
      focus: () => undefined,
      setTimer: () => 0,
      clearTimer: () => undefined,
    }));
    expect(alert.permission()).toBe('unsupported');
    expect(await alert.requestPermission()).toBe('unsupported');
    expect(await alert.show(1)).toBe('unsupported');
  });

  it('asks for permission only while it is undecided', async () => {
    const undecided = fakeEnv('default', 'granted');
    expect(await undecided.alert.requestPermission()).toBe('granted');
    expect(undecided.api.requestPermission).toHaveBeenCalledOnce();

    const refused = fakeEnv('denied');
    expect(await refused.alert.requestPermission()).toBe('denied');
    expect(refused.api.requestPermission).not.toHaveBeenCalled();
  });

  it('records nothing before the permission was asked, and denied after a refusal', async () => {
    expect(await fakeEnv('default').alert.show(1)).toBeNull();
    expect(await fakeEnv('denied').alert.show(1)).toBe('denied');
  });

  it('is delivered only when the browser reports it shown, with no posture numbers', async () => {
    const { alert, created } = fakeEnv('granted');
    const result = alert.show(2);
    expect(created[0].title).toBe(systemAlertText[2].title);
    expect(created[0].options).toMatchObject({
      body: systemAlertText[2].body,
      silent: true,
      tag: 'ecolephant-posture-alert',
    });
    expect(JSON.stringify(created[0])).not.toMatch(/\d+(\.\d+)?\s*(°|도)|[+-]0\.\d/);
    created[0].instance.onshow?.({});
    expect(await result).toBe('delivered');
  });

  it(`fails on an error or without a show event within ${SHOW_TIMEOUT_MS} ms`, async () => {
    const errored = fakeEnv('granted');
    const first = errored.alert.show(1);
    errored.created[0].instance.onerror?.({});
    expect(await first).toBe('failed');

    const silent = fakeEnv('granted');
    const second = silent.alert.show(1);
    silent.fireTimers();
    expect(await second).toBe('failed');
  });

  it('brings the page forward on click and closes the previous notification', async () => {
    const { alert, created, focus } = fakeEnv('granted');
    void alert.show(1);
    created[0].instance.onclick?.({});
    expect(focus).toHaveBeenCalledOnce();
    expect(created[0].instance.closed).toBe(true);

    void alert.show(2);
    alert.close();
    expect(created[1].instance.closed).toBe(true);
  });
});
