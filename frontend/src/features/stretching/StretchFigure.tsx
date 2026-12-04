import type { StretchId } from '@ecolephant/ai';

/**
 * Side-view line drawings of the three stretches (facing right). The arrow shows the movement;
 * the dashed outline in the chin tuck is where the head starts. Drawings only, no measurement.
 */
const figures: Record<StretchId, { label: string; body: React.ReactNode }> = {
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
  neck_back_stretch: {
    label: '목 뒤 늘이기: 양손을 뒤통수에 대고 턱을 가슴 쪽으로 당겨요',
    body: (
      <>
        <circle cx="96" cy="74" r="18" />
        <path d="M108 86 L 110 93 L 105 92" />
        <path d="M84 88 L80 100" />
        <path d="M80 100 C 72 122, 72 150, 78 178" />
        <path d="M80 104 L 56 84 L 76 62" />
        <path className="stretch-figure-arrow" d="M120 56 C 130 70, 128 86, 118 96" />
        <path className="stretch-figure-arrow" d="M124 92 L 118 97 L 112 91" />
      </>
    ),
  },
  chest_opener: {
    label: '가슴 펴기: 등 뒤에서 깍지 끼고 어깨를 뒤로 모아요',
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
