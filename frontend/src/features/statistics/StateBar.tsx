import { useState } from 'react';
import type { Metrics } from '../../api/client';
import { formatDuration } from '../../components/ui';
import { CountUp } from '../../components/CountUp';
import { summaryView } from '../history/format';

/**
 * 자세 상태 색: 신호등처럼 진한 색 대신 브랜드에 맞춘 민트·노랑·코랄 (세션 타임라인과 같은 색).
 * 색만으로 구분하지 않도록 이름·비율·시간을 함께 씀
 */
export const STATE_COLORS = { normal: '#3dbb8a', caution: '#f4b740', high: '#f07878' } as const;

const percent = (ms: number, total: number) => `${((ms / total) * 100).toFixed(1)}%`;

/**
 * 유효 측정 시간 중 정상·주의·높음 비율을 한 줄 막대와 목록으로 보여 준다.
 * (도넛은 마우스를 올려야 값이 보이고 휴대폰에서 읽기 어려워 막대로 바꿈)
 * 판단 불가 시간은 유효 시간이 아니라서 들어가지 않는다.
 */
export function StateBar({ title, metrics }: { title?: string; metrics: Metrics }) {
  const { total, parts } = summaryView(metrics);
  /** 마우스를 올리거나 누른 상태: 그 조각만 진하게, 나머지는 흐리게 */
  const [focus, setFocus] = useState<string | null>(null);
  const toggle = (key: string) => setFocus((current) => (current === key ? null : key));
  const state = (key: string) => (focus === key ? 'is-active' : focus ? 'is-dimmed' : undefined);
  return (
    <figure className="state-bar">
      {title && <figcaption>{title}</figcaption>}
      {total > 0 ? (
        <>
          <div
            className="state-bar-track"
            role="img"
            aria-label={`${title ? `${title} ` : ''}자세 상태 분포: ${parts
              .map((part) => `${part.label} ${percent(part.ms, total)}`)
              .join(', ')}`}
          >
            {parts
              .filter((part) => part.ms > 0)
              .map((part) => (
                <span
                  key={part.key}
                  className={state(part.key)}
                  onPointerEnter={(event) => event.pointerType === 'mouse' && setFocus(part.key)}
                  onPointerLeave={(event) => event.pointerType === 'mouse' && setFocus(null)}
                  onClick={() => toggle(part.key)}
                  style={{
                    width: `${(part.ms / total) * 100}%`,
                    background: STATE_COLORS[part.key],
                  }}
                />
              ))}
          </div>
          <ul className="state-bar-legend">
            {parts.map((part) => (
              <li
                key={part.key}
                className={state(part.key)}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setFocus(part.key)}
                onPointerLeave={(event) => event.pointerType === 'mouse' && setFocus(null)}
                onClick={() => toggle(part.key)}
              >
                <i style={{ background: STATE_COLORS[part.key] }} aria-hidden="true" />
                <span>{part.label}</span>
                <strong>
                  <CountUp value={percent(part.ms, total)} />
                </strong>
                <em>{formatDuration(part.ms)}</em>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="service-note">유효 측정 시간이 없어요.</p>
      )}
    </figure>
  );
}
