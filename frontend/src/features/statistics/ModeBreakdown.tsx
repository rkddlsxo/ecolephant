import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Camera, ChevronDown, ChevronRight, Headphones, Layers } from 'lucide-react';
import { policy } from '@ecolephant/ai';
import type { Statistics } from '../../api/client';
import { formatDuration, modeLabel } from '../../components/ui';
import { correctionRatio, meanCorrection } from '../history/format';
import { useAppLayout } from '../app/useAppLayout';
import { latestPolicyPerMode } from './model';
import { StateBar } from './StateBar';
import { StateDonut } from './StateDonut';
import { postureTypeLine } from './posture-types';

type Group = Statistics['groups'][number];
type Unit = Statistics['group_by'];

const modeIcon = { webcam: Camera, airpods: Headphones, combined: Layers } as const;

const dayLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
});
const hourLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  hourCycle: 'h23',
});

const normalShare = (valid: number, normal: number) =>
  valid > 0 ? `${((normal / valid) * 100).toFixed(0)}%` : '—';

function sortedBuckets(group: Group) {
  return [...group.buckets]
    .filter((bucket) => bucket.metrics.valid_duration_ms > 0)
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
}

/** 기간(날짜·시간)별 목록. 누르면 그 기간의 상세 통계로 간다. */
export function PeriodList({ group, unit }: { group: Group; unit: Unit }) {
  const buckets = sortedBuckets(group);
  if (!buckets.length) return <p className="service-note">기간별 기록 없음</p>;
  return (
    <ul className="mode-periods">
      {buckets.map((bucket) => (
        <li key={bucket.starts_at}>
          <Link
            to="/statistics/period"
            search={{ from: bucket.starts_at, to: bucket.ends_at, mode: group.active_mode }}
            className="mode-period"
          >
            <span className="mode-period-date">
              {(unit === 'day' ? dayLabel : hourLabel).format(new Date(bucket.starts_at))}
            </span>
            <span className="mode-period-meta">
              {formatDuration(bucket.metrics.valid_duration_ms)} · 정상{' '}
              {normalShare(bucket.metrics.valid_duration_ms, bucket.metrics.normal_duration_ms)}
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const MODE_ORDER = ['webcam', 'airpods', 'combined'] as const;

/**
 * 한 방식의 기록 중 자세히 보여 줄 대표 기록: 지금 판정 기준 > 실제 기록 > 유효 시간이 긴 것.
 * 판정 기준이 다르면 비율을 합칠 수 없어서 하나를 골라 보여 주고, 나머지는 짧게 덧붙인다.
 */
export function primaryFirst(groups: readonly Group[]) {
  return [...groups].sort(
    (a, b) =>
      Number(b.policy_id === policy.policy_id) - Number(a.policy_id === policy.policy_id) ||
      Number(b.data_source === 'real') - Number(a.data_source === 'real') ||
      b.summary.valid_duration_ms - a.summary.valid_duration_ms,
  );
}

function sourceLabel(group: Group) {
  return group.data_source === 'real' ? '실제 기록' : '테스트 기록';
}

/**
 * 측정 방식마다 한 판정 기준의 기록만 남긴다: 이 앱의 판정 기준이 있으면 그것, 없으면 그 방식에서
 * 가장 최근 기준(추이 그래프와 같은 규칙). 이전 기준 기록은 비율을 합칠 수 없어 보여 주지 않는다.
 */
export function currentOnly(groups: readonly Group[]) {
  const kept = MODE_ORDER.flatMap((mode) => {
    const inMode = groups.filter((group) => group.active_mode === mode);
    const app = inMode.filter((group) => group.policy_id === policy.policy_id);
    if (app.length) return app;
    if (new Set(inMode.map((group) => group.policy_id)).size <= 1) return inMode;
    const latest = new Set(latestPolicyPerMode(inMode).map((group) => group.policy_id));
    return inMode.filter((group) => latest.has(group.policy_id));
  });
  return { current: kept, olderCount: groups.length - kept.length };
}

/**
 * 측정 방식별 통계. 접힌 상태에서는 방식 이름만 한 줄씩 보이고, 누르면 그 방식의
 * 자세 상태 막대·주요 수치·기간별 목록이 펼쳐진다. 기간을 누르면 그 기간의 상세 통계로 간다.
 * (예전 '자세 상태 분포' 도넛과 '표로 보기'를 대신함)
 */
export function ModeBreakdown({
  groups,
  unit,
  range,
  records = true,
}: {
  groups: Group[];
  unit: Unit;
  /** 조회한 전체 기간. 있으면 '이 방식 전체 상세' 링크를 보여 줌 */
  range?: { from: string; to: string };
  /**
   * 펼친 칸 안에 날짜별·다른 기록·전체 상세 링크까지 넣을지.
   * 통계·추이 화면은 이것들을 그래프 아래 표(ModeRecordsTable)로 따로 보여 줘서 끔.
   */
  records?: boolean;
}) {
  const { current } = currentOnly(groups);
  const modes = MODE_ORDER.map((mode) => ({
    mode,
    groups: primaryFirst(current.filter((group) => group.active_mode === mode)),
  })).filter((entry) => entry.groups.length > 0);
  // PC는 도넛, 휴대폰 앱 화면은 한 줄 막대
  const app = useAppLayout();
  const [open, setOpen] = useState<string | null>(modes.length === 1 ? modes[0]!.mode : null);
  if (!modes.length)
    return (
      <>
        <p className="service-note">기록 없음</p>
      </>
    );

  return (
    <>
      <ul className="mode-list">
        {modes.map(({ mode, groups: [primary] }) => {
          const expanded = open === mode;
          const Icon = modeIcon[mode];
          const { summary } = primary!;
          const buckets = sortedBuckets(primary!);
          const typeLine = postureTypeLine(summary);
          return (
            <li key={mode} className={`mode-item ${expanded ? 'is-open' : ''}`}>
              <button
                type="button"
                className="mode-row"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : mode)}
              >
                <span className="mode-row-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="mode-row-name">{modeLabel[mode]}</span>
                <ChevronDown size={18} className="mode-row-chevron" aria-hidden="true" />
              </button>

              {expanded && (
                <div className="mode-detail">
                  <p className="mode-source">{sourceLabel(primary!)}</p>
                  {app ? (
                    <StateBar metrics={summary} />
                  ) : (
                    <StateDonut title={`${modeLabel[mode]} 자세 상태`} metrics={summary} />
                  )}
                  {typeLine && (
                    <p className="mode-posture-types">
                      <span>주의 이상일 때</span> {typeLine}
                    </p>
                  )}
                  <dl className="mode-stats">
                    <div>
                      <dt>유효 측정 시간</dt>
                      <dd>{formatDuration(summary.valid_duration_ms)}</dd>
                    </div>
                    <div>
                      <dt>1차 알림</dt>
                      <dd>{summary.first_stage_alert_count}회</dd>
                    </div>
                    <div>
                      <dt>알림 후 자세 변화</dt>
                      <dd>{correctionRatio(summary) ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>평균 변화 시간</dt>
                      <dd>{meanCorrection(summary)}</dd>
                    </div>
                  </dl>

                  {records && buckets.length > 0 && (
                    <>
                      <h3 className="mode-periods-title">{unit === 'day' ? '날짜별' : '시간별'}</h3>
                      <PeriodList group={primary!} unit={unit} />
                    </>
                  )}

                  {records && range && (
                    <Link
                      to="/statistics/period"
                      search={{ from: range.from, to: range.to, mode }}
                      className="button button-secondary mode-all-link"
                    >
                      {modeLabel[mode]} 전체 상세 보기
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * 통계·추이 화면 아래쪽 표: 방식마다 대표 기록의 날짜(시간)별 줄을 한 표에 모아 최근 것부터.
 * 날짜를 누르면 그 기간의 상세 통계로 간다. 판정 기준·출처가 다른 기록은 비율을 합치지 않고
 * 아래 작은 표에 따로 둔다.
 */
export function ModeRecordsTable({
  groups,
  unit,
  range,
}: {
  groups: Group[];
  unit: Unit;
  range?: { from: string; to: string };
}) {
  const { current } = currentOnly(groups);
  const modes = MODE_ORDER.map((mode) => ({
    mode,
    groups: primaryFirst(current.filter((group) => group.active_mode === mode)),
  })).filter((entry) => entry.groups.length > 0);
  const rows = modes
    .flatMap(({ mode, groups: [primary] }) =>
      sortedBuckets(primary!).map((bucket) => ({ mode, group: primary!, bucket })),
    )
    .sort(
      (a, b) =>
        Date.parse(b.bucket.starts_at) - Date.parse(a.bucket.starts_at) ||
        MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode),
    );
  const label = unit === 'day' ? dayLabel : hourLabel;

  return (
    <>
      {rows.length ? (
        <div className="stats-table-wrap">
          <table className="stats-table">
            <thead>
              <tr>
                <th scope="col">{unit === 'day' ? '날짜' : '시간'}</th>
                <th scope="col">측정 방식</th>
                <th scope="col">유효 측정 시간</th>
                <th scope="col">정상 비율</th>
                <th scope="col" aria-label="상세 보기" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ mode, group, bucket }) => {
                const Icon = modeIcon[mode];
                return (
                  <tr key={`${mode}-${bucket.starts_at}`}>
                    <th scope="row">
                      <Link
                        to="/statistics/period"
                        search={{
                          from: bucket.starts_at,
                          to: bucket.ends_at,
                          mode: group.active_mode,
                        }}
                        className="mode-period"
                      >
                        {label.format(new Date(bucket.starts_at))}
                      </Link>
                    </th>
                    <td>
                      <span className="stats-table-mode">
                        <Icon size={14} aria-hidden="true" />
                        {modeLabel[mode]}
                      </span>
                    </td>
                    <td>{formatDuration(bucket.metrics.valid_duration_ms)}</td>
                    <td>
                      {normalShare(
                        bucket.metrics.valid_duration_ms,
                        bucket.metrics.normal_duration_ms,
                      )}
                    </td>
                    <td className="stats-table-go" aria-hidden="true">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="service-note">{unit === 'day' ? '날짜별' : '시간별'} 기록 없음</p>
      )}

      {range && modes.length > 0 && (
        <ul className="stats-all-links">
          {modes.map(({ mode }) => {
            const Icon = modeIcon[mode];
            return (
              <li key={mode}>
                <Link
                  to="/statistics/period"
                  search={{ from: range.from, to: range.to, mode }}
                  className="stats-all-link"
                  aria-label={`${modeLabel[mode]} 전체 상세 보기`}
                >
                  <span className="mode-row-icon" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <span>
                    <strong>{modeLabel[mode]}</strong>
                    <small>전체 기간 자세히 보기</small>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
