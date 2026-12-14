import { useId, useState } from 'react';
import type { Metrics } from '../../api/client';
import { formatDuration } from '../../components/ui';
import { summaryView } from '../history/format';
import { CountUp } from '../../components/CountUp';
import { STATE_COLORS } from './StateBar';

export { STATE_COLORS };

const SIZE = 156;
const STROKE = 20;
/** 호버한 조각은 이만큼 두꺼워짐. 반지름을 그만큼 줄여 SVG 밖으로 잘리지 않게 함 */
const HOVER_EXTRA = 4;
const RADIUS = (SIZE - STROKE - HOVER_EXTRA) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** 조각 사이 틈: 하얀 바탕 고리가 비쳐 조각이 또렷하게 나뉨 */
const GAP = 3;

const percent = (ms: number, total: number) => `${((ms / total) * 100).toFixed(1)}%`;

/**
 * 유효 측정 시간 중 정상·주의·높음이 차지하는 비율 도넛. 가운데는 정상 비율.
 * 판단 불가 시간은 유효 시간이 아니라서 들어가지 않음.
 */
export function StateDonut({ title, metrics }: { title: string; metrics: Metrics }) {
  const { total, parts } = summaryView(metrics);
  const [hover, setHover] = useState<string | null>(null);
  const shown = parts.filter((part) => part.ms > 0);
  let offset = 0;
  const arcs = shown.map((part) => {
    const length = (part.ms / total) * CIRCUMFERENCE;
    const arc = {
      ...part,
      dash: Math.max(0.5, length - (shown.length > 1 ? GAP : 0)),
      offset,
    };
    offset += length;
    return arc;
  });
  const active = hover ? parts.find((part) => part.key === hover) : undefined;
  // 처음 보일 때 시계 방향으로 그려지는 마스크 (CSS state-donut-sweep)
  const maskId = `donut-sweep-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  /** 터치 화면: 누르면 고정, 다시 누르면 해제 */
  const toggle = (key: string) => setHover((current) => (current === key ? null : key));

  return (
    <figure className="state-donut">
      <figcaption>{title}</figcaption>
      {total > 0 ? (
        <div className="state-donut-body">
          <div className="state-donut-chart">
            <svg
              width={SIZE}
              height={SIZE}
              viewBox={`0 0 ${SIZE} ${SIZE}`}
              role="img"
              aria-label={`${title} 자세 상태 분포: ${parts
                .map((part) => `${part.label} ${percent(part.ms, total)}`)
                .join(', ')}`}
            >
              <circle
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke="white"
                strokeWidth={STROKE}
              />
              <defs>
                <mask id={maskId} maskUnits="userSpaceOnUse">
                  <circle
                    className="state-donut-sweep"
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={RADIUS}
                    fill="none"
                    stroke="white"
                    strokeWidth={STROKE + HOVER_EXTRA + 2}
                    strokeDasharray={CIRCUMFERENCE}
                    style={{ ['--donut-length' as string]: CIRCUMFERENCE }}
                    transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                  />
                </mask>
              </defs>
              <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} mask={`url(#${maskId})`}>
                {arcs.map((arc) => (
                  <circle
                    key={arc.key}
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={RADIUS}
                    fill="none"
                    stroke={STATE_COLORS[arc.key]}
                    strokeWidth={hover === arc.key ? STROKE + HOVER_EXTRA : STROKE}
                    strokeDasharray={`${arc.dash} ${CIRCUMFERENCE - arc.dash}`}
                    strokeDashoffset={-arc.offset}
                    opacity={hover && hover !== arc.key ? 0.45 : 1}
                    onPointerEnter={(event) => event.pointerType === 'mouse' && setHover(arc.key)}
                    onPointerLeave={(event) => event.pointerType === 'mouse' && setHover(null)}
                    onClick={() => toggle(arc.key)}
                    className="state-donut-arc"
                  />
                ))}
              </g>
            </svg>
            <div className="state-donut-center" aria-hidden="true">
              {(() => {
                const shownPart = active ?? parts[0];
                return (
                  <span
                    key={shownPart.key}
                    className="state-donut-center-value"
                    style={{ ['--state' as string]: STATE_COLORS[shownPart.key] }}
                  >
                    <strong>
                      <CountUp value={percent(shownPart.ms, total)} />
                    </strong>
                    <span>{active ? active.label : '정상'}</span>
                  </span>
                );
              })()}
            </div>
          </div>
          <ul className="state-donut-legend">
            {parts.map((part) => (
              <li
                key={part.key}
                className={hover === part.key ? 'is-active' : hover ? 'is-dimmed' : undefined}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setHover(part.key)}
                onPointerLeave={(event) => event.pointerType === 'mouse' && setHover(null)}
                onClick={() => toggle(part.key)}
              >
                <i style={{ background: STATE_COLORS[part.key] }} aria-hidden="true" />
                <span>{part.label}</span>
                <strong>{percent(part.ms, total)}</strong>
                <em>{formatDuration(part.ms)}</em>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="service-note">유효 측정 시간이 없어요.</p>
      )}
    </figure>
  );
}
