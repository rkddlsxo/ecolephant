import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { policy } from '@ecolephant/ai';

const mocks = vi.hoisted(() => ({
  api: { statistics: vi.fn() },
  createStatisticsPdf: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
  Link: ({
    children,
    to,
    search,
    params,
    className,
  }: {
    children: ReactNode;
    to: string;
    search?: object;
    params?: { sessionId: string };
    className?: string;
  }) => (
    <a
      href={to}
      className={className}
      data-search={search ? JSON.stringify(search) : undefined}
      data-testid={params ? `session-${params.sessionId}` : undefined}
    >
      {children}
    </a>
  ),
}));
vi.mock('../features/pdf/statistics-report', () => ({
  createStatisticsPdf: mocks.createStatisticsPdf,
}));
vi.mock('../api/client', () => ({ api: mocks.api, errorMessage: () => '조회에 실패했습니다.' }));
import { StatisticsPage } from './StatisticsPage';

const metrics = (valid: number, within: number | null, alerts: number) => ({
  valid_duration_ms: valid,
  within_range_percent: within,
  high_duration_ms: 0,
  first_stage_alert_count: alerts,
  corrected_alert_count: alerts ? alerts - 1 : 0,
  mean_correction_ms: alerts ? 4000 : null,
});
const group = (active_mode: string, policy_id: string, valid: number, alerts: number) => ({
  active_mode,
  data_source: 'demo',
  policy_id,
  summary: metrics(valid, 50, alerts),
  buckets: [
    {
      starts_at: '2026-10-31T15:00:00Z',
      ends_at: '2026-11-01T15:00:00Z',
      metrics: metrics(valid, 50, alerts),
    },
  ],
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StatisticsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.api.statistics.mockResolvedValue({ groups: [], unassigned_unknown_duration_ms: 0 });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test('shows an empty state when there is nothing to chart', async () => {
  setup();
  expect(await screen.findByText(/이 기간에는 통계가 없어요/)).toBeInTheDocument();
});

test('sums additive totals across groups and charts ratios per mode', async () => {
  mocks.api.statistics.mockResolvedValue({
    groups: [group('webcam', 'p1', 120000, 2), group('airpods', 'p2', 60000, 1)],
    unassigned_unknown_duration_ms: 5000,
  });
  setup();
  expect(await screen.findByText('3분 0초')).toBeInTheDocument();
  expect(screen.getByText('3회')).toBeInTheDocument();
  expect(screen.getByText('알림 후 자세 변화 1회')).toBeInTheDocument();
  expect(screen.getByText('0분 5초')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /정상 범위 비율 추이/ })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /유효 측정 시간/ })).toBeInTheDocument();
  // 방식이 다르면 선을 따로 그리고, 범례에 방식 이름만 붙음 (테스트·실제 구분 없음)
  const legend = document.querySelector('.stats-trend .stats-legend')!;
  expect(legend).toHaveTextContent('웹캠');
  expect(legend).not.toHaveTextContent('테스트');
  expect(screen.queryByTestId('trend-note')).not.toBeInTheDocument();
  // 측정 방식별 목록: 접힌 채로 방식 이름만 보임
  const rows = [...document.querySelectorAll('.mode-row')];
  expect(rows.map((row) => row.getAttribute('aria-expanded'))).toEqual(['false', 'false']);
  expect(rows[0]).toHaveTextContent('웹캠');
  expect(rows[1]).toHaveTextContent('AirPods');
  expect(document.querySelector('.mode-detail')).toBeNull();
});

test('changing the mode filter requests that mode and hides unassigned time', async () => {
  mocks.api.statistics.mockResolvedValue({
    groups: [group('webcam', 'p1', 60000, 0)],
    unassigned_unknown_duration_ms: 5000,
  });
  setup();
  await screen.findAllByText('1분 0초');
  // 방식 이름 옆에 정책 ID를 붙이지 않음
  expect(screen.queryByText(/기준 p1/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^방식 / }));
  fireEvent.click(screen.getByRole('option', { name: '웹캠' }));
  await waitFor(() =>
    expect(mocks.api.statistics).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: 'webcam' }),
    ),
  );
  await waitFor(() => expect(screen.queryByText('0분 5초')).not.toBeInTheDocument());
});

test('starts with every filter on 전체 and lets in-progress sessions be excluded', async () => {
  setup();
  await screen.findByText(/이 기간에는 통계가 없어요/);
  // 지난주 돌아보기·시간대 격자도 따로 조회하므로, 기간 필터(전체 = 366일) 조회를 찾는다
  const first = mocks.api.statistics.mock.calls
    .map(([params]) => params)
    .find((params) => Date.parse(params.to) - Date.parse(params.from) === 366 * 86400000)!;
  expect(first).toMatchObject({ include_active: 'true', group_by: 'day' });
  expect(first.mode).toBeUndefined();
  expect(Date.parse(first.to) - Date.parse(first.from)).toBe(366 * 86400000);
  for (const label of ['기간', '방식', '세션 상태'])
    expect(screen.getByRole('button', { name: new RegExp(`^${label} `) })).toHaveTextContent(
      '전체',
    );
  fireEvent.click(screen.getByRole('button', { name: /^세션 상태 / }));
  fireEvent.click(screen.getByRole('option', { name: '완료만' }));
  await waitFor(() =>
    expect(mocks.api.statistics).toHaveBeenLastCalledWith(
      expect.objectContaining({ include_active: 'false' }),
    ),
  );
});

test('opens a mode to see its details and links to the whole range and each period', async () => {
  mocks.api.statistics.mockResolvedValue({
    groups: [group('webcam', 'p1', 60000, 0)],
    unassigned_unknown_duration_ms: 0,
  });
  setup();
  // 방식이 하나뿐이면 처음부터 펼쳐 둠
  const row = await screen.findByRole('button', { name: /웹캠/, expanded: true });
  const all = screen.getByRole('link', { name: /웹캠\s*전체 기간 자세히 보기/ });
  expect(all).toHaveAttribute('href', '/statistics/period');
  const search = JSON.parse(all.getAttribute('data-search')!);
  expect(search.mode).toBe('webcam');
  // 화면에서 조회한 기간(기본 '전체' = 최근 366일)
  expect(Date.parse(search.to) - Date.parse(search.from)).toBe(366 * 86400000);
  const period = document.querySelector('a.mode-period')!;
  expect(JSON.parse(period.getAttribute('data-search')!)).toEqual({
    from: '2026-10-31T15:00:00Z',
    to: '2026-11-01T15:00:00Z',
    mode: 'webcam',
  });
  fireEvent.click(row);
  expect(row).toHaveAttribute('aria-expanded', 'false');
  expect(document.querySelector('.mode-detail')).toBeNull();
});

test('adds one line of posture types to the mode detail when the server sends them', async () => {
  const webcam = group('webcam', 'p1', 60000, 0);
  webcam.summary = {
    ...webcam.summary,
    caution_duration_ms: 20000,
    high_duration_ms: 20000,
    chin_forward_ms: 10000,
    head_down_ms: 20000,
    combined_posture_ms: 10000,
  } as typeof webcam.summary;
  mocks.api.statistics.mockResolvedValue({ groups: [webcam], unassigned_unknown_duration_ms: 0 });
  setup();
  await screen.findByRole('button', { name: /웹캠/, expanded: true });
  // combined는 화면 규칙대로 고개 숙임에 들어감
  expect(document.querySelector('.mode-posture-types')).toHaveTextContent(
    '주의 이상일 때 고개 숙임 75% · 앞으로 쏠림 25%',
  );
});

test('shows no posture-type line for summaries without the fields', async () => {
  mocks.api.statistics.mockResolvedValue({
    groups: [group('webcam', 'p1', 60000, 0)],
    unassigned_unknown_duration_ms: 0,
  });
  setup();
  await screen.findByRole('button', { name: /웹캠/, expanded: true });
  expect(document.querySelector('.mode-posture-types')).toBeNull();
});

test('downloads a statistics PDF that uses the same filters and numbers as the screen', async () => {
  mocks.api.statistics.mockResolvedValue({
    groups: [group('webcam', 'p1', 120000, 2)],
    unassigned_unknown_duration_ms: 0,
  });
  mocks.createStatisticsPdf.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
  const createObjectURL = vi.fn(() => 'blob:stats');
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }),
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  setup();
  await screen.findAllByText('2분 0초');
  fireEvent.click(screen.getByRole('button', { name: 'PDF로 저장' }));
  await waitFor(() => expect(click).toHaveBeenCalledOnce());
  const input = mocks.createStatisticsPdf.mock.calls[0][0];
  expect(input.filterLabel).toBe('전체 기간 · 전체 방식 · 일별');
  expect(input.view.totalValid).toBe(120000);
  expect(input.view.totalAlerts).toBe(2);
  expect((click.mock.contexts[0] as HTMLAnchorElement).download).toMatch(
    /^ecolephant-statistics-.*\.pdf$/,
  );
  vi.unstubAllGlobals();
  click.mockRestore();
});

test('draws one ratio line per mode, using only each mode’s latest judging policy', async () => {
  const { buildStatsView } = await import('../features/statistics/model');
  const bucket = (starts_at: string, within: number) => ({
    starts_at,
    ends_at: starts_at,
    metrics: metrics(60000, within, 0),
  });
  const withBuckets = (mode: string, policyId: string, buckets: ReturnType<typeof bucket>[]) => ({
    ...group(mode, policyId, 60000, 0),
    buckets,
  });
  const view = buildStatsView(
    [
      withBuckets('webcam', 'v1', [bucket('2026-11-01T15:00:00Z', 10)]),
      withBuckets('webcam', 'v2', [
        bucket('2026-11-05T15:00:00Z', 20),
        bucket('2026-11-06T15:00:00Z', 50),
      ]),
      withBuckets('airpods', 'v2', [bucket('2026-11-06T15:00:00Z', 90)]),
    ] as never,
    'day',
  );
  expect(view.series.map((s) => s.key)).toEqual(['demo:webcam:v2', 'demo:airpods:v2']);
  // 이전 기준(v1)만 있던 11/01은 추이 x축에서 빠지고, 막대용 labels에는 남음
  expect(view.trendLabels.map((l) => l.x)).toEqual([
    '2026-11-05T15:00:00Z',
    '2026-11-06T15:00:00Z',
  ]);
  expect(view.labels).toHaveLength(3);
  expect(view.series[0]!.points.map((p) => p.value)).toEqual([20, 50]);
  expect(view.series[1]!.points.map((p) => p.value)).toEqual([null, 90]);
  expect(view.olderPolicies).toBe(1);
});

test('shows one row per mode and leaves out records of another judging policy', async () => {
  mocks.api.statistics.mockResolvedValue({
    groups: [
      group('webcam', 'draft-web-v1', 56000, 0),
      group('webcam', policy.policy_id, 60000, 0),
    ],
    unassigned_unknown_duration_ms: 0,
  });
  setup();
  await screen.findAllByText('1분 56초');
  expect(document.querySelectorAll('.mode-row')).toHaveLength(1);
  // 지금 기준 기록만 보여 주고, 이전 기준 기록은 비율을 합칠 수 없어 보이지 않음. 기준 ID도 안 씀
  expect(document.querySelector('.stats-modes')).not.toHaveTextContent('테스트');
  expect(document.body).not.toHaveTextContent('draft-web-v1');
  expect(document.body).not.toHaveTextContent('0분 56초');
});
