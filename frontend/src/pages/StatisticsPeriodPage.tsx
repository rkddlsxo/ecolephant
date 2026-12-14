import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useRouter, useSearch } from '@tanstack/react-router';
import { ChevronLeft, ListChecks } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import {
  Button,
  EmptyMascot,
  ErrorState,
  formatDuration,
  Loading,
  modeLabel,
} from '../components/ui';
import { SessionRows } from '../features/history/SessionRows';
import { currentOnly, ModeRecordsTable } from '../features/statistics/ModeBreakdown';
import { groupKey } from '../features/statistics/model';
import { ModeSummary } from '../features/statistics/ModeSummary';
import {
  periodKind,
  periodSubtitle,
  periodTitle,
  type PeriodSearch,
} from '../features/statistics/period';

/** 통계 '기간별' 표의 한 행(하루 또는 한 시간)을 자세히 보는 페이지 */
export function StatisticsPeriodPage() {
  const search = useSearch({ strict: false }) as Partial<PeriodSearch>;
  const router = useRouter();
  if (!search.from || !search.to) {
    return (
      <div className="empty-state lost-state">
        <EmptyMascot size={88} />
        <h1>기간을 찾을 수 없어요.</h1>
        <p>통계 표에서 보고 싶은 날을 다시 골라 주세요.</p>
        <Link className="button button-primary" to="/statistics">
          통계·추이로 돌아가기
        </Link>
      </div>
    );
  }
  const period = { from: search.from, to: search.to, mode: search.mode };
  return <PeriodDetail period={period} onBack={() => router.history.back()} />;
}

function PeriodDetail({ period, onBack }: { period: PeriodSearch; onBack: () => void }) {
  const kind = periodKind(period);
  // 하루는 시간대별, 여러 날은 일별로 나눠 보여 줌
  const unit = kind === 'range' ? 'day' : 'hour';
  const filter = {
    from: period.from,
    to: period.to,
    ...(period.mode ? { mode: period.mode } : {}),
  };
  const stats = useQuery({
    queryKey: ['statistics', 'period', filter, unit],
    queryFn: () =>
      api.statistics({ ...filter, group_by: unit, timezone: 'Asia/Seoul', include_active: 'true' }),
  });
  const sessions = useInfiniteQuery({
    queryKey: ['sessions', 'period', filter],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.sessions({ ...filter, limit: 20, cursor: pageParam, order: 'desc' }),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const { current } = currentOnly(stats.data?.groups ?? []);
  const unassigned = period.mode ? 0 : (stats.data?.unassigned_unknown_duration_ms ?? 0);
  const items = sessions.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="history-page session-page">
      <button type="button" className="back-link" onClick={onBack}>
        <ChevronLeft size={16} aria-hidden="true" />
        돌아가기
      </button>
      <div className="page-heading">
        <div>
          <h1>{periodTitle(period)} 통계</h1>
          <p className="page-description">
            {periodSubtitle(period)} ·{' '}
            {kind === 'hour' ? '한 시간' : kind === 'day' ? '하루' : '이 기간'} 동안의 측정
            결과예요.
          </p>
        </div>
      </div>

      {stats.isLoading ? (
        <section className="panel">
          <Loading />
        </section>
      ) : stats.isError ? (
        <ErrorState error={errorMessage(stats.error)} retry={() => void stats.refetch()} />
      ) : current.length ? (
        current.map((group) => (
          <ModeSummary
            key={groupKey(group)}
            mode={group.active_mode}
            metrics={group.summary}
            title={current.length === 1 ? '요약' : modeLabel[group.active_mode]}
            sub={`${current.length === 1 ? `${modeLabel[group.active_mode]} · ` : ''}${
              group.data_source === 'real' ? '실제 기록' : '테스트 기록'
            }`}
          />
        ))
      ) : (
        <section className="panel">
          <div className="history-empty">
            <EmptyMascot />
            <p>이 기간에는 지금 판정 기준으로 잰 기록이 없어요.</p>
          </div>
        </section>
      )}
      {!stats.isLoading && !stats.isError && unassigned > 0 && (
        <div className="period-notes">
          {unassigned > 0 && (
            <p className="service-note">
              측정 방식을 알 수 없는 시간 {formatDuration(unassigned)}은 빠져 있어요.
            </p>
          )}
        </div>
      )}

      {kind !== 'hour' && current.length > 0 && (
        <section className="panel stats-chart-panel">
          <h2 className="history-section-title">{unit === 'day' ? '날짜별' : '시간대별'} 통계</h2>
          <ModeRecordsTable groups={current} unit={unit} />
        </section>
      )}

      <section className="panel service-panel">
        <h2 className="history-section-title">
          <ListChecks size={18} aria-hidden="true" />이 기간에 시작한 세션
        </h2>
        {sessions.isLoading ? (
          <Loading />
        ) : sessions.isError && !sessions.data ? (
          <ErrorState error={errorMessage(sessions.error)} retry={() => void sessions.refetch()} />
        ) : items.length ? (
          <SessionRows items={items} />
        ) : (
          <div className="history-empty">
            <EmptyMascot />
            <p>이 기간에 시작한 세션이 없어요. 이전에 시작해 이어진 측정일 수 있어요.</p>
          </div>
        )}
        {sessions.isFetchNextPageError ? (
          <ErrorState
            error={errorMessage(sessions.error)}
            retry={() => void sessions.fetchNextPage()}
          />
        ) : (
          sessions.hasNextPage && (
            <Button
              variant="secondary"
              disabled={sessions.isFetchingNextPage}
              onClick={() => void sessions.fetchNextPage()}
            >
              더 보기
            </Button>
          )
        )}
      </section>
    </div>
  );
}
