import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AirPodsDevStatus } from './AirPodsDevStatus';
import { airpodsLink, headAngleText, initialAirPodsView, useAirPods } from './airpods-link';

afterEach(() => {
  cleanup();
  useAirPods.setState(initialAirPodsView, true);
  vi.restoreAllMocks();
});

describe('AirPods helper section', () => {
  it('offers to connect when off, with nothing reported yet', () => {
    render(<AirPodsDevStatus />);
    const section = screen.getByRole('region', { name: 'AirPods 연결' });
    expect(within(section).getByRole('status')).toHaveTextContent('연결 안 됨');
    expect(section.querySelector('dl')).toBeNull();
    expect(within(section).getByText(/검증 전/)).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: '도우미 연결' })).toBeInTheDocument();
  });

  it('shows what the helper reports while streaming, and can recalibrate or disconnect', () => {
    useAirPods.setState({
      ...initialAirPodsView,
      status: 'streaming',
      sampleRateHz: 25,
      rttMs: 12,
      hasBaseline: true,
      flexionDeg: 0, // the judged flexion stays clamped at 0° when the head is lifted
      pitchChangeDeg: -5.4,
      gaps: 2,
    });
    const recalibrate = vi.spyOn(airpodsLink, 'beginCalibration').mockReturnValue(true);
    const disconnect = vi.spyOn(airpodsLink, 'disconnect').mockImplementation(() => {});
    render(<AirPodsDevStatus />);

    expect(screen.getByRole('status')).toHaveTextContent('머리 움직임 받는 중');
    const stats = [...document.querySelectorAll('.airpods-stats div')].map((d) => d.textContent);
    expect(stats).toEqual(['수신25Hz', '왕복12ms', '고개 듦5°', '빠진 값2개']);

    fireEvent.click(screen.getByRole('button', { name: '기준만 다시 잡기' }));
    expect(recalibrate).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '연결 끊기' }));
    expect(disconnect).toHaveBeenCalled();
  });

  it('names the direction of the head angle, so lifting the head is shown too', () => {
    expect(headAngleText(14.4)).toEqual({ label: '고개 숙임', value: '14°' });
    expect(headAngleText(-5.6)).toEqual({ label: '고개 듦', value: '6°' });
    expect(headAngleText(-0.4)).toEqual({ label: '고개 숙임', value: '0°' });
  });

  it('shows calibration progress and why it restarted', () => {
    useAirPods.setState({
      ...initialAirPodsView,
      status: 'streaming',
      calibrating: true,
      progress: 0.4,
      lastRestart: 'gap',
    });
    render(<AirPodsDevStatus />);
    expect(screen.getByRole('progressbar', { name: 'AirPods 기준 측정 진행' })).toBeInTheDocument();
    expect(screen.getByText('기준 측정 40%')).toBeInTheDocument();
    expect(screen.getByText('AirPods 신호가 끊겨 다시 측정해요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '기준만 다시 잡기' })).toBeNull();
  });
});
