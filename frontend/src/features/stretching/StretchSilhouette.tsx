import { useEffect, useState, type RefObject } from 'react';
import type { StretchId } from '@ecolephant/ai';
import { silhouetteGeometry, useVideoSize } from '../measurement/GuideSilhouette';

/** Neck side stretch: how far the head leans (draft drawing value, not a measured angle). */
const SIDE_TILT_DEG = 28;

type Point = { x: number; y: number };
type Segment = [Point, Point, Point, Point];

/** Where the head is: lean (deg, frame space), bow (0..1, chin down), and a size change. */
interface Pose {
  roll: number;
  bow: number;
  scale: number;
  /** Shoulders and arms spread (chest opener). */
  spread: number;
  /** Head moved up (negative) or down, in head heights. */
  lift: number;
}

const still: Pose = { roll: 0, bow: 0, scale: 1, spread: 1, lift: 0 };

/** 0 → 1 → 0 over `period` ms each way, eased. */
function swing(t: number, period: number) {
  const u = (t % (period * 2)) / period;
  const v = u <= 1 ? u : 2 - u;
  return (1 - Math.cos(Math.PI * v)) / 2;
}

/** The head and shoulders `t` ms into the stretch (`t` null: the still pose for reduced motion). */
export function stretchPose(id: StretchId, side: 'right' | 'left', t: number | null): Pose {
  switch (id) {
    case 'neck_half_circle': {
      // Right shoulder → middle (chin down) → left shoulder and back, 5 s each way.
      const u = t === null ? 0.5 : swing(t, 5000);
      return { ...still, roll: -32 + 64 * u, bow: Math.sin(Math.PI * u) };
    }
    case 'chin_tuck': {
      const u = t === null ? 1 : swing(t, 1250);
      return { ...still, scale: 1 - 0.1 * u, lift: -0.08 * u };
    }
    case 'chest_opener': {
      const u = t === null ? 1 : swing(t, 1500);
      return { ...still, spread: 1 + 0.1 * u, lift: -0.05 * u };
    }
    case 'neck_side_stretch':
      // The user's right is the frame's left: mirrored like the video.
      return { ...still, roll: (side === 'right' ? -1 : 1) * SIDE_TILT_DEG, bow: 0.25 };
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Milliseconds since mount, every animation frame (null with reduced motion). */
function useClock(running: boolean) {
  const [t, setT] = useState<number | null>(() => (prefersReducedMotion() ? null : 0));
  useEffect(() => {
    if (!running || prefersReducedMotion()) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      setT(now - start);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running]);
  return t;
}

function cubic([a, b, c, d]: Segment, u: number): Point {
  const v = 1 - u;
  return {
    x: v * v * v * a.x + 3 * v * v * u * b.x + 3 * v * u * u * c.x + u * u * u * d.x,
    y: v * v * v * a.y + 3 * v * v * u * b.y + 3 * v * u * u * c.y + u * u * u * d.y,
  };
}

const f = (p: Point) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;

/**
 * An arm as a closed outline of the given width around its centre line, so it is drawn like the
 * body (translucent fill, dashed edge) and not as a bare line.
 */
function limb(segments: Segment[], width: number) {
  const points: Point[] = [segments[0][0]];
  for (const segment of segments) for (let k = 1; k <= 12; k++) points.push(cubic(segment, k / 12));
  const left: Point[] = [];
  const right: Point[] = [];
  points.forEach((point, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (-(b.y - a.y) / length) * (width / 2);
    const ny = ((b.x - a.x) / length) * (width / 2);
    left.push({ x: point.x + nx, y: point.y + ny });
    right.push({ x: point.x - nx, y: point.y - ny });
  });
  const r = (width / 2).toFixed(1);
  return [
    `M ${f(left[0])}`,
    ...left.slice(1).map((p) => `L ${f(p)}`),
    `A ${r} ${r} 0 0 1 ${f(right[right.length - 1])}`,
    ...right
      .slice(0, -1)
      .reverse()
      .map((p) => `L ${f(p)}`),
    'Z',
  ].join(' ');
}

/**
 * The person-shaped dashed outline of the standard posture page, posed like the stretch to
 * follow and drawn the same way (one outline for neck, shoulders and body, an ellipse for the
 * head, translucent fill and a dashed edge). The neck bends with the head; bowing flattens the
 * head a little, as a head tipping toward the camera does. Arms a stretch uses are outlined
 * limbs. A guide to copy only: nothing is judged from it, so it never turns green. Drawn in
 * original-frame pixels and mirrored like the video ("right" is the user's right).
 */
export function StretchSilhouette({
  videoRef,
  id,
  side,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  id: StretchId;
  /** Neck side stretch: the first repetition goes right, the second left. */
  side: 'right' | 'left';
}) {
  const { width, height } = useVideoSize(videoRef);
  const t = useClock(id !== 'neck_side_stretch');
  const pose = stretchPose(id, side, t);
  const { cx, sw, shoulderY, rx, ry, headY, neck, neckTop, drop, half } = silhouetteGeometry(
    width,
    height,
  );
  const base: Point = { x: cx, y: shoulderY - drop };
  const angle = (pose.roll * Math.PI) / 180;
  // Bowing brings the head a little lower; lift moves it up or down.
  const sink = pose.bow * ry * 0.22 + pose.lift * ry * 2;
  const turn = (x: number, y: number): Point => {
    const dx = x - base.x;
    const dy = y - base.y + sink;
    return {
      x: base.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: base.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  };
  const head = turn(cx, headY);
  const headRx = rx * pose.scale;
  const headRy = ry * pose.scale * (1 - 0.12 * Math.max(0, pose.bow));
  const sx = (x: number) => cx + (x - cx) * pose.spread;

  // Same outline as the standard posture page, with the top of the neck following the head.
  const body = [
    `M ${f(turn(cx - neck * pose.scale, neckTop))}`,
    `L ${f({ x: cx - neck, y: base.y })}`,
    `C ${f({ x: sx(cx - neck - sw * 0.1), y: shoulderY - drop * 0.5 })} ${f({ x: sx(cx - half), y: shoulderY - drop * 0.6 })} ${f({ x: sx(cx - half - sw * 0.02), y: shoulderY + drop * 0.4 })}`,
    `L ${f({ x: sx(cx - half - sw * 0.06), y: height + 4 })}`,
    `L ${f({ x: sx(cx + half + sw * 0.06), y: height + 4 })}`,
    `L ${f({ x: sx(cx + half + sw * 0.02), y: shoulderY + drop * 0.4 })}`,
    `C ${f({ x: sx(cx + half), y: shoulderY - drop * 0.6 })} ${f({ x: sx(cx + neck + sw * 0.1), y: shoulderY - drop * 0.5 })} ${f({ x: cx + neck, y: base.y })}`,
    `L ${f(turn(cx + neck * pose.scale, neckTop))}`,
  ].join(' ');

  const armWidth = sw * 0.1;
  const behind: string[] = [];
  const front: string[] = [];
  let hand: Point | null = null;
  if (id === 'neck_side_stretch') {
    const s = side === 'right' ? -1 : 1;
    // Up beside the head, over its top, the hand on the far side pulling; the other hand holds
    // the chair so that shoulder stays down.
    const shoulder = { x: cx + s * half * 0.88, y: shoulderY - drop * 0.1 };
    const elbow = turn(cx + s * rx * 1.5, headY - ry * 0.3);
    hand = turn(cx - s * rx * 0.5, headY - ry * 0.75);
    front.push(
      limb(
        [
          [
            shoulder,
            { x: shoulder.x + s * sw * 0.08, y: shoulder.y - sw * 0.2 },
            turn(cx + s * rx * 1.8, headY + ry * 0.2),
            elbow,
          ],
          [
            elbow,
            turn(cx + s * rx * 1.2, headY - ry * 1.2),
            turn(cx + s * rx * 0.2, headY - ry * 1.55),
            hand,
          ],
        ],
        armWidth,
      ),
    );
    const chair = { x: cx - s * half, y: shoulderY + drop * 0.2 };
    behind.push(
      limb(
        [
          [
            chair,
            { x: chair.x - s * sw * 0.06, y: shoulderY + sw * 0.15 },
            { x: chair.x - s * sw * 0.1, y: shoulderY + sw * 0.35 },
            { x: chair.x - s * sw * 0.1, y: height + armWidth },
          ],
        ],
        armWidth,
      ),
    );
  } else if (id === 'chest_opener') {
    // Hands clasped behind the back: elbows flare out a little, forearms go behind the body.
    for (const d of [1, -1]) {
      const top = { x: sx(cx + d * (half - sw * 0.02)), y: shoulderY + drop * 0.1 };
      const elbowAt = { x: sx(cx + d * (half + sw * 0.14)), y: shoulderY + sw * 0.34 };
      behind.push(
        limb(
          [
            [
              top,
              { x: top.x + d * sw * 0.1, y: top.y + sw * 0.06 },
              { x: elbowAt.x + d * sw * 0.02, y: elbowAt.y - sw * 0.14 },
              elbowAt,
            ],
            [
              elbowAt,
              { x: elbowAt.x - d * sw * 0.02, y: elbowAt.y + sw * 0.1 },
              { x: sx(cx + d * (half - sw * 0.02)), y: shoulderY + sw * 0.55 },
              { x: sx(cx + d * (half - sw * 0.08)), y: shoulderY + sw * 0.62 },
            ],
          ],
          armWidth,
        ),
      );
    }
  }

  return (
    <svg
      className={`guide-silhouette mirrored stretch-silhouette pose-${id} side-${side}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      data-testid="stretch-silhouette"
      data-pose={id}
    >
      {behind.map((d, i) => (
        <path key={`behind-${i}`} d={d} />
      ))}
      <path d={body} />
      <ellipse
        cx={head.x}
        cy={head.y}
        rx={headRx}
        ry={headRy}
        transform={`rotate(${pose.roll.toFixed(2)} ${f(head)})`}
      />
      {front.map((d, i) => (
        <path key={`front-${i}`} d={d} />
      ))}
      {hand && <circle cx={hand.x} cy={hand.y} r={armWidth * 0.7} />}
    </svg>
  );
}
