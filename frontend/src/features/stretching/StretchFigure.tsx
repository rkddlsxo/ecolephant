import type { StretchId } from '@ecolephant/ai';

/**
 * Line drawings of the stretches. Forward/back movements are side views facing right; the two
 * sideways neck stretches are front views drawn as in a mirror, like the user's own camera
 * image behind them (the user's right is on the right). The arrow shows the movement; dashed
 * outlines are where the head starts or passes. Drawings only, no measurement.
 */

/** Front view: shoulders and upper body, shared by the two neck stretches. */
const frontBody = (
  <>
    <path d="M34 134 C 42 114, 118 114, 126 134" />
    <path d="M44 128 L 46 184" />
    <path d="M116 128 L 114 184" />
  </>
);

const figures: Record<StretchId, { label: string; body: React.ReactNode }> = {
  neck_half_circle: {
    label: '목 반원 돌리기: 턱을 살짝 내리고 앞쪽 반원만 천천히 왕복해요',
    body: (
      <>
        {frontBody}
        <circle className="stretch-figure-ghost" cx="56" cy="80" r="17" />
        <circle className="stretch-figure-ghost" cx="104" cy="80" r="17" />
        <circle cx="80" cy="72" r="18" />
        <path d="M74 84 Q 80 88, 86 84" />
        <path d="M80 90 V 116" />
        <path className="stretch-figure-arrow" d="M42 104 Q 80 132, 118 104" />
        <path className="stretch-figure-arrow" d="M40 113 L 42 104 L 51 104" />
        <path className="stretch-figure-arrow" d="M120 113 L 118 104 L 109 104" />
      </>
    ),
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
  neck_side_stretch: {
    label:
      '목 옆·대각선 스트레칭: 한 손으로 의자를 잡고 다른 손으로 머리를 옆이나 대각선 아래로 당겨요',
    body: (
      <>
        {frontBody}
        <circle className="stretch-figure-ghost" cx="80" cy="66" r="18" />
        <circle cx="98" cy="80" r="18" />
        <path d="M80 116 L 90 96" />
        <path d="M116 128 C 140 104, 138 66, 112 60" />
        <circle className="stretch-figure-hands" cx="106" cy="62" r="5" />
        <path d="M44 130 L 34 176" />
        <circle className="stretch-figure-hands" cx="33" cy="180" r="5" />
        <path d="M20 186 H 60" />
        <path className="stretch-figure-arrow" d="M122 84 Q 130 96, 126 108" />
        <path className="stretch-figure-arrow" d="M119 104 L 126 109 L 131 102" />
      </>
    ),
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
