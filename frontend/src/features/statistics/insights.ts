import type { Mode } from '@ecolephant/ai';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useSeoulDayEnd } from '../history/useSeoulDayEnd';
import { latestPolicyPerMode, type Group } from './model';

/*
 * 통계 응답으로만 만드는 두 가지 돌아보기.
 * - 비율은 측정 방식끼리 합치지 않는다: 한 방식(가장 많이 잰 방식 또는 고른 방식)만 쓴다.
 * - 판정 기준이 바뀐 기록은 섞지 않는다: 방식마다 가장 최근 기준만 쓴다.
 * - 판단할 수 있었던(유효) 시간만 분모로 쓰고, 시간이 적으면 비교·색칠하지 않는다.
 */

const DAY = 86400000;
const seoulParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];

/** 서울 기준 요일(월=0)과 시 */
export function seoulSlot(iso: string) {
  const parts = seoulParts.formatToParts(new Date(iso));
  const weekday = WEEKDAYS.indexOf(parts.find((p) => p.type === 'weekday')!.value);
  const hour = Number(parts.find((p) => p.type === 'hour')!.value) % 24;
  return { weekday, hour };
}

/* ────────────── 2. 무너지는 시간대 ────────────── */

/** 색을 칠할 최소 유효 시간: 한 칸(요일×시)에 5분 */
export const CELL_MIN_MS = 5 * 60000;
export const HEATMAP_DAYS = 28;

export type HeatCell = {
  weekday: number;
  hour: number;
  valid: number;
  high: number;
  share: number | null;
};
export type Heatmap = {
  cells: HeatCell[][];
  /** 측정 기록이 있는 시(0–23) */
  hours: number[];
  peak: HeatCell | null;
};

/**
 * 웹캠·AirPods·웹캠+AirPods 기록을 모두 더해 칸을 칠한다 (방식마다 가장 최근 판정 기준만).
 * 위에서 방식을 고르면 서버가 그 방식만 보내 준다.
 */
export function buildHeatmap(groups: Group[]): Heatmap {
  const kept = latestPolicyPerMode(groups);
  const cells: HeatCell[][] = WEEKDAY_LABELS.map((_, weekday) =>
    Array.from({ length: 24 }, (_, hour) => ({ weekday, hour, valid: 0, high: 0, share: null })),
  );
  for (const group of kept) {
    for (const bucket of group.buckets) {
      const { weekday, hour } = seoulSlot(bucket.starts_at);
      const cell = cells[weekday]![hour]!;
      cell.valid += bucket.metrics.valid_duration_ms;
      cell.high += bucket.metrics.high_duration_ms;
    }
  }
  let peak: HeatCell | null = null;
  const used = new Set<number>();
  for (const row of cells)
    for (const cell of row) {
      if (cell.valid > 0) used.add(cell.hour);
      if (cell.valid < CELL_MIN_MS) continue;
      cell.share = (cell.high / cell.valid) * 100;
      if (cell.share > 0 && (!peak || cell.share > peak.share!)) peak = cell;
    }
  return { cells, hours: [...used].sort((a, b) => a - b), peak };
}

/** 최근 4주를 한 시간 단위로 받아 온다. 방식을 고르면 그 방식만. */
export function useHeatmap(mode: Mode | '') {
  const dayEnd = useSeoulDayEnd();
  const query = useQuery({
    queryKey: ['statistics', 'heatmap', dayEnd, mode],
    queryFn: () =>
      api.statistics({
        from: new Date(dayEnd - HEATMAP_DAYS * DAY).toISOString(),
        to: new Date(dayEnd).toISOString(),
        group_by: 'hour',
        timezone: 'Asia/Seoul',
        include_active: 'true',
        ...(mode ? { mode } : {}),
      }),
  });
  return { ...query, heatmap: query.data ? buildHeatmap(query.data.groups) : null };
}

export function hourLabel(hour: number) {
  if (hour === 0) return '밤 12시';
  if (hour < 12) return `오전 ${hour}시`;
  if (hour === 12) return '낮 12시';
  return `오후 ${hour - 12}시`;
}
