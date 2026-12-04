import { cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CameraFrame } from '@ecolephant/ai';
import { initialMeasurement, useMeasurement } from '../../state/measurement';
import { usePreferences } from '../../state/preferences';
import { headPositionOf, useHeadPosition } from './camera-pipeline';
import { TurtleFilter, turtlePlacement } from './TurtleFilter';

const head = {
  leftEar: { x: 0.6, y: 0.4 },
  rightEar: { x: 0.4, y: 0.4 },
  nose: { x: 0.5, y: 0.42 },
};
const latest = (level: 'normal' | 'high') =>
  ({ posture_level: level, posture_type: 'head_down' }) as never;

afterEach(() => {
  cleanup();
  useMeasurement.setState(initialMeasurement, true);
  useHeadPosition.setState({ head: null });
  usePreferences.setState({ turtleFilter: true });
});

function showRender() {
  const video = createRef<HTMLVideoElement>();
  return render(
    <>
      <video ref={video} />
      <TurtleFilter videoRef={video} />
    </>,
  );
}

describe('turtle filter', () => {
  it('sits between the ears, turned with the head and sized to the ear distance', () => {
    expect(turtlePlacement(head, 1000, 500)).toEqual({ x: 500, y: 200, angle: 0, scale: 2 });
    const tilted = turtlePlacement(
      { leftEar: { x: 0.4, y: 0.4 }, rightEar: { x: 0.5, y: 0.5 }, nose: null },
      1000,
      1000,
    );
    expect(tilted.angle).toBeCloseTo(45);
  });

  it('reads the head only from reliable ears', () => {
    const frame = (earConfidence: number): CameraFrame => ({
      timestampMs: 0,
      frameWidth: 640,
      frameHeight: 480,
      quality: 'valid',
      landmarks: {
        nose: { x: 0.5, y: 0.5, confidence: 0.2 },
        leftEar: { x: 0.6, y: 0.4, confidence: earConfidence },
        rightEar: { x: 0.4, y: 0.4, confidence: earConfidence },
        leftShoulder: null,
        rightShoulder: null,
      },
    });
    expect(headPositionOf(frame(0.9))).toEqual({
      leftEar: { x: 0.6, y: 0.4 },
      rightEar: { x: 0.4, y: 0.4 },
      nose: null,
    });
    expect(headPositionOf(frame(0.3))).toBeNull();
  });

  it('climbs on from the first alert and leaves when the posture is back', () => {
    useHeadPosition.setState({ head });
    useMeasurement.setState({ phase: 'active', alert: null, latest: latest('high') });
    showRender();
    expect(screen.queryByTestId('turtle-filter')).toBeNull(); // bad posture, no alert yet

    useMeasurement.setState({ alert: { key: 1, stage: 1, elapsedMs: 0 } });
    cleanup();
    showRender();
    expect(screen.getByTestId('turtle-filter')).toBeInTheDocument();

    useMeasurement.setState({ alert: { key: 1, stage: 2, elapsedMs: 0 } });
    cleanup();
    showRender();
    expect(screen.getByTestId('turtle-filter')).toBeInTheDocument();

    useMeasurement.setState({ latest: latest('normal') });
    cleanup();
    showRender();
    expect(screen.queryByTestId('turtle-filter')).toBeNull();
  });

  it('stays off when the user switched it off or the head is not found', () => {
    useMeasurement.setState({
      phase: 'active',
      alert: { key: 1, stage: 2, elapsedMs: 0 },
      latest: latest('high'),
    });
    showRender();
    expect(screen.queryByTestId('turtle-filter')).toBeNull(); // no head yet
    cleanup();

    useHeadPosition.setState({ head });
    usePreferences.setState({ turtleFilter: false });
    showRender();
    expect(screen.queryByTestId('turtle-filter')).toBeNull();
  });
});
