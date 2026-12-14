import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { Metrics } from '../../api/client';
import { StateBar } from './StateBar';

const metrics: Metrics = {
  valid_duration_ms: 100000,
  normal_duration_ms: 60000,
  caution_duration_ms: 25000,
  high_duration_ms: 15000,
  forward_head_suspected_ms: 0,
  mean_display_angle_deg: 10,
  within_range_percent: 60,
  first_stage_alert_count: 0,
  corrected_alert_count: 0,
  unknown_correction_count: 0,
  mean_correction_ms: null,
};

afterEach(cleanup);

it('shows every state with its share and time without hovering', () => {
  render(<StateBar title="웹캠 · 테스트" metrics={metrics} />);
  expect(
    screen.getByRole('img', { name: /정상 60\.0%, 주의 25\.0%, 높음 15\.0%/ }),
  ).toBeInTheDocument();
  expect(screen.getByText('60.0%')).toBeInTheDocument();
  expect(screen.getByText('25.0%')).toBeInTheDocument();
  expect(screen.getByText('0분 15초')).toBeInTheDocument();
});

it('says so when there is no valid time', () => {
  render(<StateBar metrics={{ ...metrics, valid_duration_ms: 0 }} />);
  expect(screen.getByText('유효 측정 시간이 없어요.')).toBeInTheDocument();
});

it('highlights a state on tap and dims the others', () => {
  render(<StateBar metrics={metrics} />);
  const caution = screen.getByText('주의').closest('li')!;
  fireEvent.click(caution);
  expect(caution).toHaveClass('is-active');
  expect(screen.getByText('정상').closest('li')).toHaveClass('is-dimmed');
  fireEvent.click(caution);
  expect(caution).not.toHaveClass('is-active');
});
