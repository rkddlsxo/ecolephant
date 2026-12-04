import type { RefObject } from 'react';
import { useMeasurement } from '../../state/measurement';
import { usePreferences } from '../../state/preferences';
import { useHeadPosition, type HeadPosition } from './camera-pipeline';
import { useVideoSize } from './GuideSilhouette';

/**
 * Turtle filter: from the first posture alert (stage 1) a small turtle climbs onto the
 * user's head in their own picture (mini window and "자세 확인"), and leaves as soon as the
 * posture is back to normal. A playful nudge, not a diagnosis.
 *
 * Drawn in the browser from the head position of the analysed frame; nothing is recorded or sent.
 * Switched off in the measure page settings (`turtleFilter`).
 */

/** Drawing units: the ear distance is 100. */
const UNIT = 100;

/**
 * Where the turtle sits, in video pixels: centred between the ears, turned with the head tilt,
 * scaled to the ear distance.
 */
export function turtlePlacement(head: HeadPosition, width: number, height: number) {
  const a = { x: head.leftEar.x * width, y: head.leftEar.y * height };
  const b = { x: head.rightEar.x * width, y: head.rightEar.y * height };
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  const distance = Math.hypot(right.x - left.x, right.y - left.y);
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
    angle: (Math.atan2(right.y - left.y, right.x - left.x) * 180) / Math.PI,
    scale: distance / UNIT,
  };
}

export function useTurtleShown() {
  const on = usePreferences((value) => value.turtleFilter);
  return useMeasurement(
    (state) =>
      on &&
      state.phase === 'active' &&
      state.alert !== null &&
      state.latest !== null &&
      state.latest.posture_level !== 'normal',
  );
}

export function TurtleFilter({
  videoRef,
  mirrored = true,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  mirrored?: boolean;
}) {
  const shown = useTurtleShown();
  const head = useHeadPosition((value) => value.head);
  const { width, height } = useVideoSize(videoRef);
  if (!shown || !head) return null;
  const place = turtlePlacement(head, width, height);

  return (
    <svg
      className={`turtle-filter ${mirrored ? 'mirrored' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="거북이가 머리 위에 올라왔어요. 고개를 들면 내려가요"
      data-testid="turtle-filter"
    >
      <g
        className="turtle-filter-body"
        style={{
          transform: `translate(${place.x}px, ${place.y}px) rotate(${place.angle}deg) scale(${place.scale})`,
        }}
      >
        {/* front view: a turtle sitting on the head, looking at the camera like the user */}
        {/* front legs hanging over the sides of the head */}
        <path
          className="turtle-skin"
          d="M-78 -92 C -98 -88, -104 -70, -94 -62 C -86 -56, -74 -66, -68 -80 Z"
        />
        <path
          className="turtle-skin"
          d="M78 -92 C 98 -88, 104 -70, 94 -62 C 86 -56, 74 -66, 68 -80 Z"
        />
        {/* shell dome seen from the front */}
        <path className="turtle-shell" d="M-90 -88 C -90 -160, 90 -160, 90 -88 Z" />
        <path
          className="turtle-plate"
          d="M-20 -96 L -26 -124 L 0 -140 L 26 -124 L 20 -96 Z M-26 -124 L -62 -116 M26 -124 L 62 -116 M-20 -96 L -56 -94 M20 -96 L 56 -94"
        />
        <path className="turtle-rim" d="M-94 -88 Q 0 -78, 94 -88" />
        {/* face peeking out over the forehead */}
        <ellipse className="turtle-skin" cx="0" cy="-82" rx="26" ry="22" />
        <circle className="turtle-eye-white" cx="-10" cy="-88" r="7" />
        <circle className="turtle-eye-white" cx="10" cy="-88" r="7" />
        <circle className="turtle-eye" cx="-9" cy="-87" r="4" />
        <circle className="turtle-eye" cx="11" cy="-87" r="4" />
        <circle className="turtle-cheek" cx="-17" cy="-76" r="4" />
        <circle className="turtle-cheek" cx="17" cy="-76" r="4" />
        <path className="turtle-smile" d="M-7 -75 Q 0 -69, 7 -75" />
      </g>
    </svg>
  );
}
