import type { Mode } from '@ecolephant/ai';
import { Camera, Headphones, Layers } from 'lucide-react';
import type { Metrics } from '../../api/client';
import { modeLabel } from '../../components/ui';
import { useAppLayout } from '../app/useAppLayout';
import { summaryView } from '../history/format';
import { StateBar } from './StateBar';
import { StateDonut } from './StateDonut';

const modeIcon = { webcam: Camera, airpods: Headphones, combined: Layers } as const;

/**
 * 한 측정 방식의 요약 카드: 왼쪽 자세 상태 도넛(휴대폰은 막대), 오른쪽 수치 칸.
 * 통계·추이의 펼친 칸, 기간 상세, 세션 상세가 같은 모양이라 화면을 오가도 읽는 법이 같다.
 */
export function ModeSummary({
  mode,
  metrics,
  title,
  sub,
}: {
  mode: Mode;
  metrics: Metrics;
  /** 카드 제목 (예: '요약', '웹캠') */
  title: string;
  /** 제목 옆 작은 글 (예: '웹캠 · 테스트 기록') */
  sub?: string;
}) {
  const app = useAppLayout();
  const view = summaryView(metrics);
  const Icon = modeIcon[mode];
  const cells: [string, string][] = [
    ...view.tiles.map((tile) => [tile.label, tile.value] as [string, string]),
    ...view.details.map(([label, value]) => [label, value] as [string, string]),
    // 정상 비율은 도넛·막대가 이미 크게 보여 줘서 칸에서는 뺌
  ].filter(([label]) => label !== '정상 비율');
  return (
    <section className="panel period-summary">
      <h2 className="period-summary-title">
        <span className="mode-row-icon" aria-hidden="true">
          <Icon size={18} />
        </span>
        {title}
        {sub && <small>{sub}</small>}
      </h2>
      <div className="period-summary-body">
        {app ? (
          <StateBar metrics={metrics} />
        ) : (
          <StateDonut title={`${modeLabel[mode]} 자세 상태`} metrics={metrics} />
        )}
        <dl className="mode-stats period-stats">
          {cells.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
