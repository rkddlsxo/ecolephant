import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * 앱 화면의 스트레칭 알림. 앱(브라우저 탭)이 열려 있는 동안 정해 둔 간격마다 알려 준다.
 * 서버 푸시가 아니어서 앱을 완전히 닫으면 오지 않는다.
 */
export const REMINDER_INTERVALS = [30, 60, 90] as const;
export type ReminderInterval = (typeof REMINDER_INTERVALS)[number];

const CHECK_MS = 30_000;
export const REMINDER_TEXT = {
  title: '스트레칭할 시간이에요',
  body: '잠깐 일어나 목과 어깨를 풀어 볼까요?',
};

interface ReminderState {
  enabled: boolean;
  intervalMin: ReminderInterval;
  /** 마지막으로 알렸거나 스트레칭을 시작한 때(ms). 다음 알림은 여기서부터 센다. */
  lastAt: number;
  /** 앱 안에 띄운 알림 띠 */
  showBanner: boolean;
  setEnabled: (value: boolean) => void;
  setInterval: (value: ReminderInterval) => void;
  /** 스트레칭을 시작함: 다음 알림까지 다시 센다. */
  markStretched: () => void;
  dismissBanner: () => void;
}

export const useReminder = create<ReminderState>()(
  persist(
    (set) => ({
      enabled: false,
      intervalMin: 60,
      lastAt: 0,
      showBanner: false,
      setEnabled: (enabled) => set({ enabled, lastAt: Date.now(), showBanner: false }),
      setInterval: (intervalMin) => set({ intervalMin, lastAt: Date.now() }),
      markStretched: () => set({ lastAt: Date.now(), showBanner: false }),
      dismissBanner: () => set({ showBanner: false }),
    }),
    {
      name: 'ecolephant-reminder-v1',
      partialize: ({ enabled, intervalMin, lastAt }) => ({ enabled, intervalMin, lastAt }),
    },
  ),
);

/** 알릴 때가 됐는지. 꺼져 있으면 false. */
export function reminderDue(
  state: Pick<ReminderState, 'enabled' | 'intervalMin' | 'lastAt'>,
  now: number,
) {
  return state.enabled && now - state.lastAt >= state.intervalMin * 60_000;
}

/** 휴대폰 브라우저(안드로이드 Chrome)는 service worker로만 알림을 띄울 수 있다. */
async function showSystemNotification() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body: REMINDER_TEXT.body,
    tag: 'ecolephant-stretch-reminder',
    data: { url: '/stretching' },
  };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(REMINDER_TEXT.title, options);
      return;
    }
    new Notification(REMINDER_TEXT.title, options);
  } catch {
    // 알림을 띄우지 못해도 앱 안의 알림 띠는 남는다.
  }
}

/** 앱 화면이 열려 있는 동안 돌아가는 타이머. AppShell에서 한 번만 쓴다. */
export function useStretchReminder() {
  useEffect(() => {
    const check = () => {
      const state = useReminder.getState();
      if (!reminderDue(state, Date.now())) return;
      useReminder.setState({ lastAt: Date.now(), showBanner: true });
      if (document.visibilityState === 'hidden') void showSystemNotification();
    };
    check();
    const timer = window.setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}
