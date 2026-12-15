import type { Mode } from '@ecolephant/ai';
import { formatDuration } from '../../components/ui';
import {
  CELL_MIN_MS,
  HEATMAP_DAYS,
  WEEKDAY_LABELS,
  hourLabel,
  useHeatmap,
  type HeatCell,
} from './insights';

/* ────────────── 무너지는 시간대 ────────────── */

const BANDS = [
  { max: 10, label: '10% 미만' },
  { max: 25, label: '10–25%' },
  { max: 50, label: '25–50%' },
  { max: Infinity, label: '50% 이상' },
] as const;
const band = (share: number) => BANDS.findIndex((b) => share < b.max);

/** 요일 × 시간 격자: 칸마다 판단할 수 있던 시간 중 '높음'이었던 비율 */
export function HeatmapCard({ mode }: { mode: Mode | '' }) {
  const { heatmap, isLoading, isError } = useHeatmap(mode);
  if (isLoading || isError || !heatmap || !heatmap.hours.length) return null;
  const first = heatmap.hours[0]!;
  const lastHour = heatmap.hours.at(-1)!;
  const hours = Array.from({ length: lastHour - first + 1 }, (_, i) => first + i);
  const { peak } = heatmap;

  return (
    <section className="panel stats-heatmap" aria-labelledby="heatmap-title">
      <div className="heatmap-head">
        <h2 id="heatmap-title" className="history-section-title">
          자세가 무너지는 시간대
        </h2>
        <span className="heatmap-range">최근 {HEATMAP_DAYS / 7}주</span>
      </div>
      <p className="heatmap-lead">
        {peak
          ? `${WEEKDAY_LABELS[peak.weekday]}요일 ${hourLabel(peak.hour)}대에 높음이 가장 많았어요.`
          : '아직 높음이 쌓인 시간대가 없어요.'}
      </p>
      <div
        className="heatmap"
        role="table"
        aria-label="요일과 시간대별 높음 비율"
        style={{ ['--hours' as string]: hours.length }}
      >
        <div className="heatmap-row heatmap-axis" role="row">
          <span role="columnheader" />
          {hours.map((hour) => (
            <span
              key={hour}
              role="columnheader"
              className={`heatmap-hour ${hour % 6 === 0 ? 'is-six' : ''}`}
            >
              {hour % 3 === 0 || hours.length <= 8 ? hour : ''}
            </span>
          ))}
        </div>
        {heatmap.cells.map((row, weekday) => (
          <div key={weekday} className="heatmap-row" role="row">
            <span role="rowheader" className="heatmap-day">
              {WEEKDAY_LABELS[weekday]}
            </span>
            {hours.map((hour) => (
              <Cell key={hour} cell={row[hour]!} peak={peak === row[hour]} />
            ))}
          </div>
        ))}
      </div>
      <div className="heatmap-legend" aria-hidden="true">
        <span>
          <i className="heat-none" />
          기록 적음
        </span>
        {BANDS.map((b, i) => (
          <span key={b.label}>
            <i className={`heat-${i}`} />
            {b.label}
          </span>
        ))}
      </div>
      <p className="stats-note">
        칸마다 판단할 수 있었던 시간 중 높음이었던 비율이에요. {CELL_MIN_MS / 60000}분보다 짧게 잰
        칸은 비워 뒀어요.
      </p>
    </section>
  );
}

function Cell({ cell, peak }: { cell: HeatCell; peak: boolean }) {
  const name = `${WEEKDAY_LABELS[cell.weekday]}요일 ${hourLabel(cell.hour)}`;
  const text =
    cell.share == null
      ? cell.valid > 0
        ? `${name}: 기록 적음 (${formatDuration(cell.valid)})`
        : `${name}: 기록 없음`
      : `${name}: 높음 ${cell.share.toFixed(0)}% · 판단한 시간 ${formatDuration(cell.valid)}`;
  const tone =
    cell.share == null ? (cell.valid > 0 ? 'heat-none' : 'heat-empty') : `heat-${band(cell.share)}`;
  return (
    <span
      role="cell"
      className={`heatmap-cell ${tone} ${peak ? 'is-peak' : ''}`}
      title={text}
      aria-label={text}
    />
  );
}
