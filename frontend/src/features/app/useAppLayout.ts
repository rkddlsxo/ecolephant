import { useSyncExternalStore } from 'react';

/**
 * 휴대폰 앱 화면을 쓸지: 좁은 화면(760px 이하)이거나 홈 화면에 설치해 연 경우.
 * 앱 화면에서는 측정(카메라) 메뉴를 빼고 통계·스트레칭·알림·내 정보만 하단 탭으로 보여 준다.
 */
export const APP_LAYOUT_QUERY = '(max-width: 760px), (display-mode: standalone)';

function query() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(APP_LAYOUT_QUERY)
    : null;
}

function subscribe(onChange: () => void) {
  const media = query();
  media?.addEventListener?.('change', onChange);
  return () => media?.removeEventListener?.('change', onChange);
}

export function isAppLayout() {
  return query()?.matches ?? false;
}

export function useAppLayout() {
  return useSyncExternalStore(subscribe, isAppLayout, () => false);
}

/** 앱 화면에서는 열지 않는 측정용 화면. 열면 통계로 보낸다. */
export const DESKTOP_ONLY_PATHS = ['/', '/calibration', '/measure', '/settings/devices'];
