import type { ReactNode } from 'react';
import type { StretchId } from '@ecolephant/ai';

/**
 * 스트레칭 그림: 로고의 파란 코끼리(흰 점무늬, 감은 눈, 말린 코)가 의자에 앉은 사람처럼
 * 똑바로 앉아 동작을 천천히 반복한다. 화살표·점선 대신 움직임으로 설명한다.
 * 앞뒤로 움직이는 동작은 오른쪽을 보는 옆모습, 목을 옆으로 기울이는 두 동작은 앞모습이며
 * 사용자의 카메라 화면처럼 거울로 그린다(사용자의 오른쪽이 화면 오른쪽).
 * 움직임은 CSS 애니메이션이고, 동작 줄이기 설정이면 목표 자세로 멈춰 있다.
 * 그림일 뿐 측정과는 관계없다.
 */

/** 굵은 선(코·팔)을 테두리가 있는 한 덩어리로: 진한 선 위에 몸 색 선 */
function Limb({ d }: { d: string }) {
  return (
    <>
      <path className="el-limb-edge" d={d} />
      <path className="el-limb" d={d} />
    </>
  );
}

/** 로고처럼 코끝에서 나오는 민트색 짧은 선 세 개 */
function Spark({ x, y }: { x: number; y: number }) {
  return (
    <path
      className="el-spark"
      d={`M${x} ${y - 9} l3 -7 M${x + 6} ${y - 3} l7 -3 M${x + 7} ${y + 5} l7 1`}
    />
  );
}

/* ── 앞모습 (머리 중심 80,84) ── */
const frontHead = (
  <>
    <ellipse className="el-ear" cx="50" cy="84" rx="21" ry="26" />
    <ellipse className="el-ear" cx="110" cy="84" rx="21" ry="26" />
    <circle className="el-body" cx="80" cy="84" r="28" />
    <path className="el-line" d="M66 80 q5 4 10 0 M84 80 q5 4 10 0" />
    <circle className="el-blush" cx="63" cy="93" r="4.5" />
    <circle className="el-blush" cx="97" cy="93" r="4.5" />
    <Limb d="M80 98 C80 114 77 124 82 136" />
  </>
);

const frontBody = (
  <>
    <ellipse className="el-body" cx="62" cy="193" rx="15" ry="7" />
    <ellipse className="el-body" cx="98" cy="193" rx="15" ry="7" />
    <path className="el-body" d="M50 192 C40 168 44 136 80 132 C116 136 120 168 110 192 Z" />
    {/* 로고의 흰 점무늬를 목걸이처럼 */}
    {[
      [62, 150],
      [70, 155],
      [80, 157],
      [90, 155],
      [98, 150],
    ].map(([cx, cy]) => (
      <circle key={cx} className="el-dot" cx={cx} cy={cy} r="2.6" />
    ))}
  </>
);

const frontLeftArm = <Limb d="M54 146 Q44 160 44 176" />;
const frontRightArm = <Limb d="M106 146 Q116 160 116 176" />;

/* ── 옆모습, 오른쪽을 봄 (머리 중심 92,82) ── */
const sideHead = (
  <>
    <circle className="el-body" cx="92" cy="82" r="28" />
    <ellipse className="el-ear" cx="78" cy="86" rx="14" ry="19" />
    <path className="el-line" d="M100 78 q4.5 3.5 9 0" />
    <circle className="el-blush" cx="106" cy="90" r="4" />
    <Limb d="M116 90 C130 98 132 114 126 122 C122 127 117 123 121 118" />
    <Spark x={130} y={112} />
  </>
);

const sideBody = (
  <>
    <ellipse className="el-body" cx="102" cy="190" rx="19" ry="8" />
    <path
      className="el-body"
      d="M60 194 C44 192 44 150 54 130 C62 114 78 110 92 112 C108 116 114 140 112 168 C110 188 100 194 88 194 Z"
    />
    {/* 로고처럼 등을 따라 흰 점무늬 */}
    {[
      [60, 128],
      [55, 138],
      [52, 149],
      [51, 160],
      [52, 171],
    ].map(([cx, cy]) => (
      <circle key={cy} className="el-dot" cx={cx} cy={cy} r="2.6" />
    ))}
  </>
);

const figures: Record<StretchId, { label: string; body: ReactNode }> = {
  neck_half_circle: {
    label: '목 반원 돌리기: 턱을 살짝 내리고 앞쪽 반원만 천천히 왕복해요',
    body: (
      <>
        {frontBody}
        {frontLeftArm}
        {frontRightArm}
        <g className="fig-move fig-half-circle">{frontHead}</g>
      </>
    ),
  },
  chin_tuck: {
    label: '턱 당기기: 고개를 숙이지 않고 턱을 뒤로 밀어요',
    body: (
      <>
        {sideBody}
        <Limb d="M88 132 Q100 148 98 166" />
        <g className="fig-move fig-chin-tuck">{sideHead}</g>
      </>
    ),
  },
  chest_opener: {
    label: '가슴 열고 날개뼈 모으기: 등 뒤에서 깍지 끼고 날개뼈를 가운데로 모아요',
    body: (
      <>
        {sideBody}
        {/* 팔이 어깨를 축으로 등 뒤로 젖혀짐 */}
        <g className="fig-move fig-chest-arm">
          <Limb d="M84 132 Q88 150 84 168" />
        </g>
        <g className="fig-move fig-chest-head">{sideHead}</g>
      </>
    ),
  },
  neck_side_stretch: {
    label:
      '목 옆·대각선 스트레칭: 한 손으로 의자를 잡고 다른 손으로 머리를 옆이나 대각선 아래로 당겨요',
    body: (
      <>
        {/* 머리를 당기는 팔은 몸 뒤에서 나와 머리와 같이 기울어짐 */}
        <g className="fig-move fig-side-tilt">
          <Limb d="M108 150 Q134 118 112 62" />
        </g>
        {frontBody}
        <Limb d="M54 146 Q42 164 36 184" />
        <path className="el-chair" d="M18 192 H56" />
        <g className="fig-move fig-side-tilt">
          {frontHead}
          <circle className="el-body" cx="110" cy="60" r="8" />
        </g>
      </>
    ),
  },
};

export function StretchFigure({ id, className = '' }: { id: StretchId; className?: string }) {
  const figure = figures[id];
  return (
    <svg
      className={`stretch-figure stretch-character ${className}`}
      viewBox="0 0 160 200"
      role="img"
      aria-label={figure.label}
    >
      {figure.body}
    </svg>
  );
}
