import type { StretchId } from '@ecolephant/ai';

/**
 * Side-view line drawings of the stretches (facing right). The arrow shows the movement;
 * the dashed outline in the chin tuck is where the head starts. Drawings only, no measurement.
 */
/** Temporary frame for stretches whose drawing is not made yet: head and shoulders, front view. */
function placeholder(name: string): React.ReactNode {
  return (
    <>
      <rect className="stretch-figure-ghost" x="12" y="12" width="136" height="176" rx="12" />
      <circle cx="80" cy="70" r="20" />
      <path d="M80 90 V 104" />
      <path d="M44 128 C 52 110, 108 110, 116 128" />
      <text x="80" y="160" textAnchor="middle" fontSize="12" stroke="none" fill="currentColor">
        {name}
      </text>
      <text x="80" y="176" textAnchor="middle" fontSize="10" stroke="none" fill="currentColor">
        그림 준비 중
      </text>
    </>
  );
}

const figures: Record<StretchId, { label: string; body: React.ReactNode }> = {
  // TEMP (2026-12-04, AI 파트): placeholder until the front-end drawing replaces it.
  neck_half_circle: {
    label: '목 반원 돌리기: 턱을 살짝 내리고 앞쪽 반원만 천천히 왕복해요 (그림 준비 중)',
    body: placeholder('목 반원 돌리기'),
  },
  chin_tuck: {
    label: '턱 당기기: 고개를 숙이지 않고 턱을 뒤로 밀어요',
    body: (
      <>
        <circle className="stretch-figure-ghost" cx="100" cy="62" r="18" />
        <circle cx="86" cy="62" r="18" />
        <path d="M104 60 L 109 65 L 104 67" />
        <path d="M84 80 L82 98" />
        <path d="M82 98 C 74 120, 74 150, 80 178" />
        <path d="M82 104 C 96 118, 104 132, 106 146" />
        <path className="stretch-figure-arrow" d="M124 66 H 108" />
        <path className="stretch-figure-arrow" d="M113 61 L 107 66 L 113 71" />
      </>
    ),
  },
  chest_opener: {
    label: '가슴 열고 날개뼈 모으기: 등 뒤에서 깍지 끼고 날개뼈를 가운데로 모아요',
    body: (
      <>
        <circle cx="86" cy="58" r="18" />
        <path d="M104 56 L 109 61 L 104 63" />
        <path d="M84 76 L82 94" />
        <path d="M82 94 C 96 112, 92 150, 80 178" />
        <path d="M80 98 L 64 124 L 66 150" />
        <circle className="stretch-figure-hands" cx="66" cy="154" r="5" />
        <path className="stretch-figure-arrow" d="M108 112 H 124" />
        <path className="stretch-figure-arrow" d="M119 107 L 125 112 L 119 117" />
        <path className="stretch-figure-arrow" d="M70 96 H 54" />
        <path className="stretch-figure-arrow" d="M59 91 L 53 96 L 59 101" />
      </>
    ),
  },
  // TEMP (2026-12-04, AI 파트): placeholder until the front-end drawing replaces it.
  neck_side_stretch: {
    label:
      '목 옆·대각선 스트레칭: 어깨를 고정하고 머리를 옆이나 대각선 아래로 당겨요 (그림 준비 중)',
    body: placeholder('목 옆·대각선'),
  },
};

export function StretchFigure({ id, className = '' }: { id: StretchId; className?: string }) {
  const figure = figures[id];
  return (
    <svg
      className={`stretch-figure ${className}`}
      viewBox="0 0 160 200"
      role="img"
      aria-label={figure.label}
    >
      {figure.body}
    </svg>
  );
}
