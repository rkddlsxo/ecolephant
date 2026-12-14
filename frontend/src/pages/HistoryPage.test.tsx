import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  api: { sessions: vi.fn(), statistics: vi.fn(), remove: vi.fn() },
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
vi.mock('../api/client', () => ({
  api: mocks.api,
  errorMessage: () => '조회에 실패했습니다.',
  isMissingSession: (error: unknown) => error instanceof Error && error.message === 'missing',
}));
import { HistoryPage } from './HistoryPage';

const item = (id: string, started_at: string) => ({
  id,
  started_at,
  requested_mode: 'webcam',
  status: 'completed',
  data_source: 'demo',
});
const newest = item('newest', '2026-11-01T08:00:00Z');
const oldest = item('oldest', '2026-10-31T08:00:00Z');

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HistoryPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.api.sessions.mockResolvedValue({ items: [], next_cursor: null });
  mocks.api.statistics.mockResolvedValue({ groups: [], unassigned_unknown_duration_ms: 0 });
});
function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label} `) }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}
const dayLabel: Record<string, string> = { '1': '오늘', '7': '7일', '30': '30일' };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('history pagination', () => {
  it('requests the newest sessions first and keeps the order on later pages', async () => {
    mocks.api.sessions.mockImplementation(async (params) => {
      if (params.order !== 'desc') return { items: [oldest], next_cursor: null };
      return params.cursor === 'next'
        ? { items: [oldest], next_cursor: null }
        : { items: [newest], next_cursor: 'next' };
    });
    setup();
    expect(await screen.findByTestId('session-newest')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await screen.findByTestId('session-oldest');
    expect(screen.getAllByTestId(/^session-/).map((node) => node.dataset.testid)).toEqual([
      'session-newest',
      'session-oldest',
    ]);
    expect(mocks.api.sessions).toHaveBeenLastCalledWith(
      expect.objectContaining({ order: 'desc', cursor: 'next' }),
    );
  });

  it('keeps earlier pages visible when loading another page fails and allows retry', async () => {
    let fail = true;
    mocks.api.sessions.mockImplementation(async (params) => {
      if (!params.cursor) return { items: [newest], next_cursor: 'next' };
      if (fail) throw new Error('offline');
      return { items: [oldest], next_cursor: null };
    });
    setup();
    await screen.findByTestId('session-newest');
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('조회에 실패했습니다.');
    expect(screen.getByTestId('session-newest')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.getByTestId('session-oldest')).toBeInTheDocument());
  });
});

describe('history statistics', () => {
  it.each([
    ['1', '2026-10-31T15:00:00.000Z'],
    ['7', '2026-10-25T15:00:00.000Z'],
    ['30', '2026-10-02T15:00:00.000Z'],
  ])('uses the same Seoul calendar boundaries for %s days in both requests', async (days, from) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T14:00:00Z'));
    setup();
    choose('기간', dayLabel[days]);
    const range = { from, to: '2026-11-01T15:00:00.000Z' };
    await waitFor(() =>
      expect(mocks.api.statistics).toHaveBeenLastCalledWith(expect.objectContaining(range)),
    );
    expect(mocks.api.sessions).toHaveBeenLastCalledWith(expect.objectContaining(range));
  });

  it('refreshes the requested day after returning to the page across Seoul midnight', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T14:00:00Z'));
    setup();
    choose('기간', '오늘');
    await waitFor(() =>
      expect(mocks.api.statistics).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from: '2026-10-31T15:00:00.000Z',
          to: '2026-11-01T15:00:00.000Z',
        }),
      ),
    );
    clock.mockReturnValue(Date.parse('2026-11-01T15:00:01Z'));
    fireEvent.focus(window);
    await waitFor(() =>
      expect(mocks.api.statistics).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from: '2026-11-01T15:00:00.000Z',
          to: '2026-11-02T15:00:00.000Z',
        }),
      ),
    );
    expect(mocks.api.sessions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        from: '2026-11-01T15:00:00.000Z',
        to: '2026-11-02T15:00:00.000Z',
      }),
    );
  });

  it('shows separate groups and day/hour buckets without inventing zero-denominator ratios', async () => {
    const valid = {
      valid_duration_ms: 60000,
      normal_duration_ms: 30000,
      caution_duration_ms: 0,
      high_duration_ms: 30000,
      within_range_percent: 50,
      first_stage_alert_count: 1,
      corrected_alert_count: 1,
      mean_correction_ms: 4000,
    };
    const empty = {
      valid_duration_ms: 0,
      normal_duration_ms: 0,
      caution_duration_ms: 0,
      high_duration_ms: 0,
      within_range_percent: 0,
      first_stage_alert_count: 0,
    };
    mocks.api.statistics.mockImplementation(async (params) => ({
      groups: [
        {
          data_source: 'demo',
          active_mode: 'webcam',
          policy_id: 'policy-demo',
          summary: valid,
          buckets: [
            {
              starts_at: '2026-11-01T04:00:00.000Z',
              ends_at: '2026-11-01T05:00:00.000Z',
              metrics: valid,
            },
          ],
        },
        {
          data_source: 'real',
          active_mode: 'airpods',
          policy_id: 'policy-real',
          summary: empty,
          buckets: [
            {
              starts_at: '2026-11-01T03:00:00.000Z',
              ends_at: '2026-11-01T04:00:00.000Z',
              metrics: empty,
            },
          ],
        },
      ]
        .reverse()
        .filter((group) => !params.mode || group.active_mode === params.mode),
      unassigned_unknown_duration_ms: 3000,
    }));
    setup();
    await screen.findByText(/미분류.*0분 3초/);
    const rows = () => [...document.querySelectorAll('.mode-row')] as HTMLElement[];
    // 방식마다 한 줄, 이름만
    expect(rows().map((row) => row.textContent)).toEqual(['웹캠', 'AirPods']);

    // 유효 시간이 없는 방식: 비율·교정 지표를 지어내지 않음
    fireEvent.click(rows()[1]!);
    let detail = document.querySelector('.mode-detail') as HTMLElement;
    expect(within(detail).getByText('실제 기록')).toBeInTheDocument();
    expect(within(detail).getByText('유효 측정 시간이 없어요.')).toBeInTheDocument();
    expect(within(detail).getAllByText('—')).toHaveLength(2);

    fireEvent.click(rows()[0]!);
    detail = document.querySelector('.mode-detail') as HTMLElement;
    expect(within(detail).getByText('테스트 기록')).toBeInTheDocument();
    // PC 화면은 도넛: 가운데 정상 비율 + 범례의 정상·높음(각각 50%)
    expect(within(detail).getAllByText('50.0%')).toHaveLength(3);
    expect(within(detail).getByText('1/1회')).toBeInTheDocument();
    expect(within(detail).getByText('0분 4초')).toBeInTheDocument();
    // 날짜별 기록은 아코디언 밖 표에: 유효 시간이 있는 웹캠만 한 줄
    const table = document.querySelector('.stats-table') as HTMLElement;
    expect(table.querySelectorAll('.mode-period')).toHaveLength(1);
    expect(table.querySelector('tbody tr')).toHaveTextContent('50%');

    choose('단위', '시간별');
    await waitFor(() =>
      expect(mocks.api.statistics).toHaveBeenLastCalledWith(
        expect.objectContaining({ group_by: 'hour' }),
      ),
    );
    // 새로 불러오면 목록이 접힌 상태로 다시 그려짐
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[0]!);
    expect(document.querySelector('.mode-period')).toHaveTextContent('13시');
    choose('방식', '웹캠');
    await waitFor(() =>
      expect(mocks.api.statistics).toHaveBeenLastCalledWith(
        expect.objectContaining({ mode: 'webcam' }),
      ),
    );
    await waitFor(() => expect(screen.queryByText(/미분류/)).not.toBeInTheDocument());
  });

  it('shows unassigned time instead of saying there are no records', async () => {
    mocks.api.statistics.mockResolvedValue({ groups: [], unassigned_unknown_duration_ms: 5000 });
    setup();
    const value = await screen.findByText(/미분류.*0분 5초/);
    const section = value.closest('section');
    expect(section).not.toBeNull();
    expect(within(section!).queryByText('기록 없음')).not.toBeInTheDocument();
  });

  it('does not round a positive sub-second unassigned interval down to zero', async () => {
    mocks.api.statistics.mockResolvedValue({ groups: [], unassigned_unknown_duration_ms: 500 });
    setup();
    expect(await screen.findByText(/미분류.*1초 미만/)).toBeInTheDocument();
  });
});

describe('session list controls', () => {
  it('changes the sort order of the session list', async () => {
    setup();
    await waitFor(() =>
      expect(mocks.api.sessions).toHaveBeenCalledWith(expect.objectContaining({ order: 'desc' })),
    );
    choose('정렬', '오래된순');
    await waitFor(() =>
      expect(mocks.api.sessions).toHaveBeenLastCalledWith(
        expect.objectContaining({ order: 'asc' }),
      ),
    );
  });

  it('deletes every session regardless of period after confirmation', async () => {
    const active = { ...item('active', '2026-11-01T09:00:00Z'), status: 'active' };
    mocks.api.sessions.mockImplementation(async (params) =>
      params.from
        ? { items: [], next_cursor: null }
        : params.cursor === 'p2'
          ? { items: [oldest], next_cursor: null }
          : { items: [newest, active], next_cursor: 'p2' },
    );
    mocks.api.remove.mockImplementation(async (id: string) => {
      if (id === 'active') throw new Error('missing'); // 이미 지워진 세션은 성공으로 셈
    });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /전체 삭제/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/내 세션 3개/)).toBeInTheDocument();
    expect(within(dialog).getByText(/진행 중으로 남은 세션 1개/)).toBeInTheDocument();
    expect(mocks.api.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '3개 모두 삭제' }));
    expect(await within(dialog).findByText('세션 3개를 삭제했어요.')).toBeInTheDocument();
    expect(mocks.api.remove.mock.calls.map(([id]) => id)).toEqual(['newest', 'active', 'oldest']);
  });

  it('cancels without deleting anything', async () => {
    mocks.api.sessions.mockResolvedValue({ items: [newest], next_cursor: null });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /전체 삭제/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: '취소' }));
    expect(mocks.api.remove).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
