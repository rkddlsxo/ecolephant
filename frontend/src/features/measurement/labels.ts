import { displayPostureLabel, displayPostureType, type Level } from '@ecolephant/ai';

/** Posture level words shared by the measure page and the mini window. */
export const levelLabel: Record<Level, string> = {
  normal: '정상',
  caution: '주의',
  high: '높음',
  unknown: '판단 불가',
};

/**
 * Shown posture type (2026-11-28, ai/src/posture-display.ts): "고개 숙임" when the head drop
 * reached caution (stored head_down or combined), "고개 앞으로 쏠림" when only the forward part did.
 */
export const postureLabel = (type: Parameters<typeof displayPostureType>[0]) => {
  const shown = displayPostureType(type);
  return shown ? ` · ${displayPostureLabel[shown]}` : '';
};
