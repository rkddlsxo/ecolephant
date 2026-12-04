import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recommendStretch } from '@ecolephant/ai';
import { StretchGuide } from './StretchGuide';

let now = 0;

beforeEach(() => {
  now = 0;
  vi.useFakeTimers();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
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

describe('stretching guide', () => {
  it('shows the drawing, steps and caution, and closes with nothing recorded before starting', () => {
    const recommendation = recommendStretch('head_down')!;
    const onClose = vi.fn();
    render(<StretchGuide recommendation={recommendation} onClose={onClose} />);

    expect(screen.getByRole('heading', { name: /가슴 열고 날개뼈 모으기/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /가슴 열고 날개뼈 모으기/ })).toBeInTheDocument();
    expect(screen.getByText('이 자세를 따라 해 보세요')).toBeInTheDocument();
    expect(screen.getByText(recommendation.caution)).toBeInTheDocument();
    expect(screen.getByText(/카메라가 꺼져 있어도/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '나중에 할게요' }));
    expect(onClose).toHaveBeenCalledWith(null);
  });

  it('counts the hold and rest, then reports a completed attempt', () => {
    const recommendation = recommendStretch('chin_forward')!; // chin tuck: 5 s × 4
    const onClose = vi.fn();
    render(<StretchGuide recommendation={recommendation} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '시작' }));

    advance(1000);
    expect(screen.getByRole('timer')).toHaveTextContent('4초');
    expect(screen.getByRole('timer')).toHaveTextContent('유지 중 · 1/4회');
    advance(4500);
    expect(screen.getByRole('timer')).toHaveTextContent('쉬는 중 · 다음 2/4회');

    advance(40_000);
    expect(screen.getByRole('timer')).toHaveTextContent('다 했어요');
    fireEvent.click(screen.getByRole('button', { name: '측정 이어 가기' }));
    expect(onClose).toHaveBeenCalledWith({ id: 'chin_tuck', completed: true });
  });

  it('reports how long the hold lasted when stopped early', () => {
    const onClose = vi.fn();
    render(<StretchGuide recommendation={recommendStretch('head_down')!} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '시작' }));
    advance(7250);
    fireEvent.click(screen.getByRole('button', { name: '그만하기' }));
    expect(onClose).toHaveBeenCalledWith({
      id: 'chest_opener',
      completed: false,
      heldSeconds: 7,
    });
  });
});
