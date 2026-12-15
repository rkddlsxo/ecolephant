import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AirPodsHeadCard, headLevel } from './AirPodsHeadCard';
import { initialAirPodsView, useAirPods } from './airpods-link';

afterEach(() => {
  cleanup();
  useAirPods.setState(initialAirPodsView, true);
  sessionStorage.clear();
});

describe('AirPods head angle card', () => {
  it('stays hidden while the AirPods path is off for the tab', () => {
    render(<AirPodsHeadCard />);
    expect(screen.queryByTestId('airpods-head-card')).toBeNull();
  });

  it('shows the signed angle and its level while streaming with a baseline', () => {
    useAirPods.setState({
      ...initialAirPodsView,
      status: 'streaming',
      hasBaseline: true,
      pitchChangeDeg: 18.4,
    });
    render(<AirPodsHeadCard />);
    const card = screen.getByTestId('airpods-head-card');
    expect(card).toHaveTextContent('18°');
    expect(card).toHaveTextContent('고개 숙임');
    expect(card).toHaveTextContent('주의');
    expect(card).toHaveClass('level-caution');
  });

  it('says what is missing instead of drawing an angle', () => {
    useAirPods.setState({ ...initialAirPodsView, status: 'sensor_lost' });
    const { rerender } = render(<AirPodsHeadCard />);
    expect(screen.getByRole('status')).toHaveTextContent('AirPods 신호가 없어요');
    expect(document.querySelector('.head-live')).toBeNull();

    useAirPods.setState({ ...initialAirPodsView, status: 'streaming', pitchChangeDeg: 12 });
    rerender(<AirPodsHeadCard />);
    expect(screen.getByRole('status')).toHaveTextContent('기준을 잡으면');
    expect(document.querySelector('.head-live')).toBeNull();
  });

  it('treats lifting the head as normal and uses the policy bands', () => {
    expect(headLevel(-10)).toBe('normal');
    expect(headLevel(14.9)).toBe('normal');
    expect(headLevel(15)).toBe('caution');
    expect(headLevel(30)).toBe('high');
  });
});
