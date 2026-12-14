import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseHourlyRoutine, recommendStretch, stretches } from '@ecolephant/ai';
import { planFromRecommendation, planFromRoutine } from './plan';
import { StretchGuide } from './StretchGuide';
import { useLiveCamera } from '../camera/background-camera';
import { cameraPipeline } from '../measurement/camera-pipeline';

let now = 0;

beforeEach(() => {
  now = 0;
  vi.useFakeTimers();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  // The pose model is not loaded in tests.
  vi.spyOn(cameraPipeline, 'attach').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const advance = (ms: number) =>
  act(() => {
    now += ms;
    vi.advanceTimersByTime(ms);
  });

const single = (type: 'head_down' | 'chin_forward') =>
  planFromRecommendation(recommendStretch(type)!);

describe('stretching guide', () => {
  it('shows the drawing over the camera, steps and caution, and records nothing before starting', () => {
    const plan = single('head_down');
    const onClose = vi.fn();
    render(<StretchGuide plan={plan} onClose={onClose} />);

    expect(screen.getByRole('heading', { name: /가슴 열고 날개뼈 모으기/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /가슴 열고 날개뼈 모으기/ })).toBeInTheDocument();
    expect(screen.getByText('이 자세를 따라 해 보세요')).toBeInTheDocument();
    expect(screen.getByText(plan.caution)).toBeInTheDocument();
    expect(screen.getByText(/카메라가 꺼져 있어도/)).toBeInTheDocument();
    expect(screen.queryByText(/1시간 스트레칭 루틴/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '나중에 할게요' }));
    expect(onClose).toHaveBeenCalledWith([]);
  });

  it('counts the hold and rest, then reports a completed attempt', () => {
    const onClose = vi.fn();
    render(<StretchGuide plan={single('chin_forward')} onClose={onClose} />); // chin tuck: 5 s × 4
    fireEvent.click(screen.getByRole('button', { name: '시작' }));

    advance(1000);
    expect(screen.getByRole('timer')).toHaveTextContent('4초');
    expect(screen.getByRole('timer')).toHaveTextContent('유지 중 · 1/4회');
    advance(4500);
    expect(screen.getByRole('timer')).toHaveTextContent('쉬는 중 · 다음 2/4회');

    advance(40_000);
    expect(screen.getByRole('timer')).toHaveTextContent('다 했어요');
    fireEvent.click(screen.getByRole('button', { name: '마치기' }));
    expect(onClose).toHaveBeenCalledWith([{ id: 'chin_tuck', completed: true }]);
  });

  it('reports how long the hold lasted when stopped early', () => {
    const onClose = vi.fn();
    render(<StretchGuide plan={single('head_down')} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '시작' }));
    advance(7250);
    fireEvent.click(screen.getByRole('button', { name: '그만하기' }));
    expect(onClose).toHaveBeenCalledWith([
      { id: 'chest_opener', completed: false, heldSeconds: 7 },
    ]);
  });

  it('runs the hourly routine stretch by stretch with a pause between them', () => {
    // No windows: a good hour gives the common routine (4 stretches).
    const routine = chooseHourlyRoutine([]);
    const onClose = vi.fn();
    render(<StretchGuide plan={planFromRoutine(routine)} onClose={onClose} />);

    expect(screen.getByText('1시간 스트레칭 루틴')).toBeInTheDocument();
    expect(screen.getByText(/약 1분 25초/)).toBeInTheDocument();
    expect(screen.getByText(routine.message)).toBeInTheDocument();
    const order = screen.getByRole('list', { name: '루틴 순서' });
    expect(order.querySelectorAll('li')).toHaveLength(routine.steps.length);
    expect(screen.getByRole('heading', { name: /목 반원 돌리기/ })).toBeInTheDocument();

    // One track for the whole routine, an equal section per stretch, filled by the time spent.
    const sections = routine.steps.length;
    const fill = () =>
      parseFloat(document.querySelector<HTMLElement>('.stretch-track-fill')!.style.width);
    expect(fill()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: '시작' }));
    advance(5000); // half of the 10 s half circle
    expect(fill()).toBeCloseTo((0.5 / sections) * 100, 5); // half of the first section
    advance(5500); // half circle: 10 s × 1, then the change pause
    expect(screen.getByRole('timer')).toHaveTextContent('다음 동작 준비다음 · 턱 당기기');
    expect(screen.getByRole('heading', { name: /턱 당기기/ })).toBeInTheDocument();
    advance(5000);
    expect(screen.getByRole('timer')).toHaveTextContent('유지 중 · 1/3회');
    // Past the first stretch, inside the second.
    expect(fill()).toBeGreaterThan((1 / sections) * 100);
    expect(fill()).toBeLessThan((2 / sections) * 100);

    fireEvent.click(screen.getByRole('button', { name: '그만하기' }));
    expect(onClose).toHaveBeenCalledWith([
      { id: 'neck_half_circle', completed: true },
      { id: 'chin_tuck', completed: false, heldSeconds: 0 },
    ]);
  });

  it('finishes the whole routine at its estimated length', () => {
    const routine = chooseHourlyRoutine([]);
    const onClose = vi.fn();
    render(<StretchGuide plan={planFromRoutine(routine)} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '시작' }));
    advance(routine.totalSeconds * 1000);
    expect(screen.getByRole('timer')).toHaveTextContent('다 했어요');
    fireEvent.click(screen.getByRole('button', { name: '마치기' }));
    expect(onClose).toHaveBeenCalledWith(
      routine.steps.map((step) => ({ id: step.stretch.id, completed: true })),
    );
  });

  it('turns its own camera on and off without a measurement, asking only when pressed', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    render(<StretchGuide plan={single('head_down')} onClose={vi.fn()} />);
    expect(getUserMedia).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '카메라 켜기' }));
    await act(async () => {});
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(screen.queryByText(/카메라가 꺼져 있어도/)).toBeNull();
    // Same person-shaped guide as the standard posture page, analysed for framing only.
    expect(screen.getByTestId('guide-silhouette')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/점선 안에|AI 모델/);
    expect(cameraPipeline.attach).toHaveBeenCalled();
    expect(screen.getByRole('img', { name: /가슴 열고 날개뼈 모으기/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '카메라 끄기' }));
    expect(stop).toHaveBeenCalled();
    expect(screen.getByText(/카메라가 꺼져 있어도/)).toBeInTheDocument();
    expect(screen.queryByTestId('guide-silhouette')).toBeNull();
  });

  it('shows the measuring camera by default and only hides it, never stopping it', () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    useLiveCamera.setState({ stream });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    try {
      render(<StretchGuide plan={single('head_down')} onClose={vi.fn()} />);
      expect(screen.queryByText(/카메라가 꺼져 있어도/)).toBeNull();
      expect(screen.getByTestId('guide-silhouette')).toBeInTheDocument();
      // The measuring stream is already analysed elsewhere: the guide does not attach it.
      expect(cameraPipeline.attach).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '카메라 끄기' }));
      expect(screen.getByText(/카메라가 꺼져 있어도/)).toBeInTheDocument();
      expect(stop).not.toHaveBeenCalled();
    } finally {
      useLiveCamera.setState({ stream: null });
    }
  });

  it('switches the outline to the stretch being done once started, right then left for the side stretch', () => {
    const stream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
    useLiveCamera.setState({ stream });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const plan = {
      routine: null,
      steps: [{ stretch: stretches.neck_side_stretch, holdSeconds: 10, reps: 2, eased: false }],
      tip: null,
      caution: '아프면 멈춰요',
    };
    try {
      render(<StretchGuide plan={plan} onClose={vi.fn()} />);
      // Before starting: the standard posture outline with the framing check.
      expect(screen.getByTestId('guide-silhouette')).toBeInTheDocument();
      expect(screen.queryByTestId('stretch-silhouette')).toBeNull();
      expect(screen.getByRole('status')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '시작' }));
      const outline = () => screen.getByTestId('stretch-silhouette');
      expect(outline()).toHaveAttribute('data-pose', 'neck_side_stretch');
      expect(outline()).toHaveClass('side-right');
      expect(outline()).not.toHaveClass('is-fit');
      expect(screen.queryByRole('status')).toBeNull();

      advance(15_500); // 10 s hold, 5 s rest, into the second repetition
      expect(outline()).toHaveClass('side-left');
    } finally {
      useLiveCamera.setState({ stream: null });
    }
  });
});
