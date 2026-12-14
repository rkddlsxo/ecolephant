import { useEffect, useState } from 'react';
import { useMeasurement } from '../state/measurement';

/**
 * 표정이 바뀌는 코끼리. 그림은 그대로 두고 눈 자리만 같은 파랑으로 덮은 뒤 새 눈을 그린다.
 * - calm: 원래 그림 (감은 눈 미소)
 * - happy: 웃는 눈 + 볼
 * - curious: 뜬 눈 + 살짝 올라간 눈썹 (주의)
 * - worried: 뜬 눈 + 처진 눈썹 (높음)
 * `spray`가 바뀔 때마다 코로 물을 한 번 뿜는다 (칭찬).
 */
export type Mood = 'calm' | 'happy' | 'curious' | 'worried';

const BODY = '#4182c0';
const INK = '#0d4f8e';

export function Mascot({
  size,
  mood = 'calm',
  spray = 0,
  className = '',
  src = '/mascot.png',
}: {
  size: number;
  mood?: Mood;
  /** 0이면 가만히, 값이 바뀔 때마다 물 뿜기 한 번 */
  spray?: number;
  className?: string;
  src?: string;
}) {
  return (
    <span
      className={`mascot mood-${mood} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <img src={src} alt="" width={size} height={size} />
      <svg viewBox="0 0 192 192" className="mascot-face">
        {mood !== 'calm' && <ellipse cx="132" cy="112" rx="10" ry="7.5" fill={BODY} />}
        {mood === 'happy' && (
          <>
            <path
              d="M125 114 Q132 105 139 114"
              fill="none"
              stroke={INK}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <ellipse cx="141" cy="123" rx="5" ry="3" fill="#f7a8b8" opacity="0.75" />
          </>
        )}
        {mood === 'curious' && (
          <>
            <circle cx="132" cy="112" r="4.4" fill={INK} />
            <circle cx="133.5" cy="110.5" r="1.4" fill="white" />
            <path
              d="M125 102 Q131 98.5 138 101"
              fill="none"
              stroke={INK}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </>
        )}
        {mood === 'worried' && (
          <>
            <circle cx="132" cy="113" r="4.4" fill={INK} />
            <circle cx="133.5" cy="111.5" r="1.4" fill="white" />
            <path
              d="M125 101 Q131 101 138 105"
              fill="none"
              stroke={INK}
              strokeWidth="2.6"
              strokeLinecap="round"
              transform="rotate(-14 131 103)"
            />
            {/* 땀 한 방울 */}
            <path d="M151 92 Q147 99 151 101.5 Q155 99 151 92 Z" fill="#9ccdfc" />
          </>
        )}
      </svg>
      {spray > 0 && <Spray key={spray} />}
    </span>
  );
}

/** 코 끝에서 물방울 세 개가 위로 튀었다 사라진다 (약 1초). */
function Spray() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), 1300);
    return () => clearTimeout(id);
  }, []);
  if (!on) return null;
  return (
    <svg viewBox="0 0 192 192" className="mascot-spray">
      <circle className="drop drop-1" cx="172" cy="96" r="5" />
      <circle className="drop drop-2" cx="176" cy="102" r="4" />
      <circle className="drop drop-3" cx="168" cy="100" r="3.5" />
    </svg>
  );
}

/** 측정 중 마지막 판정으로 고른 표정. 측정 전·일시정지·판단 불가는 원래 표정. */
export function useMeasurementMood(): Mood {
  const phase = useMeasurement((state) => state.phase);
  const level = useMeasurement((state) => state.latest?.posture_level ?? null);
  if (phase !== 'active') return 'calm';
  if (level === 'normal') return 'happy';
  if (level === 'caution') return 'curious';
  if (level === 'high') return 'worried';
  return 'calm';
}

/** 알림 뒤 자세가 돌아온 횟수. 바뀔 때마다 칭찬 한 번. */
export function useCheer() {
  return useMeasurement((state) => state.cheer);
}

/** 헤더 로고 자리의 코끼리: 측정 중 자세에 따라 표정이 바뀌고, 자세가 돌아오면 물을 뿜는다. */
export function HeaderMascot({ size }: { size: number }) {
  const mood = useMeasurementMood();
  const cheer = useCheer();
  return <Mascot size={size} mood={mood} spray={cheer} />;
}
