import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { chooseHourlyRoutine, type StretchAttempt } from '@ecolephant/ai';
import { api, type Metrics } from '../api/client';
import { Clock } from 'lucide-react';
import { Buddy } from '../components/Buddy';
import { formatDuration, Loading } from '../components/ui';
import { useReminder } from '../features/app/reminder';
import { useAppLayout } from '../features/app/useAppLayout';
import { useSeoulDayEnd } from '../features/history/useSeoulDayEnd';
import { measurement } from '../features/measurement/controller';
import { StateBar } from '../features/statistics/StateBar';
import { displayPostureLabel, POSTURE_TYPES, share } from '../features/statistics/posture-types';
import {
  distributionOf,
  personalPlan,
  postureFocus,
  type PostureDistribution,
  type PostureFocus,
} from '../features/stretching/personal';
import { durationLabel, StretchGuide } from '../features/stretching/StretchGuide';
import { planFromRoutine, type GuidePlan } from '../features/stretching/plan';
import { useStretchHistory } from '../features/stretching/timer';
import { useStretchSession } from '../features/stretching/useStretchSession';
import { useMeasurement } from '../state/measurement';
import { chooseRoutine, routineEveryLabel } from '../features/measurement/demo-timing';

const MEASURING = ['active', 'paused', 'recalibrating'];

/**
 * "스트레칭" tab: the guide is on the page right away. When the hourly routine is due it is the
 * routine chosen from that hour (ai `chooseHourlyRoutine`); otherwise, or without a
 * measurement, the common routine. Only pressing start pauses the measurement, and only
 * starting (or skipping) the hourly routine starts counting the next hour.
 */
export function StretchingPage() {
  return useAppLayout() ? <AppStretchingPage /> : <DesktopStretchingPage />;
}

function barMetrics(distribution: PostureDistribution): Metrics {
  return {
    valid_duration_ms: distribution.validMs,
    normal_duration_ms: distribution.normalMs,
    caution_duration_ms: distribution.cautionMs,
    high_duration_ms: distribution.highMs,
    forward_head_suspected_ms: distribution.forwardMs,
    mean_display_angle_deg: null,
    within_range_percent: null,
    first_stage_alert_count: 0,
    corrected_alert_count: 0,
    unknown_correction_count: 0,
    mean_correction_ms: null,
  };
}

const TYPE_COLORS = { head_down: '#346db3', chin_forward: '#8fb3e0' } as const;

/**
 * 최근 7일 주된 자세를 크게 보여 준다. 신체 부위·통증이 아니라 측정한 자세의 모양이다.
 */
function PostureFocusCard({ focus }: { focus: PostureFocus }) {
  const { main, time, badMs, reason } = focus;
  const typed = time.head_down + time.chin_forward;
  if (!main)
    return (
      <div className="posture-focus">
        <p className="posture-focus-label">최근 7일 주된 자세</p>
        <p className="posture-focus-none">주의 이상 자세가 거의 없었어요</p>
      </div>
    );
  return (
    <div className="posture-focus">
      <p className="posture-focus-label">최근 7일 주된 자세</p>
      <p className="posture-focus-type">{displayPostureLabel[main]}</p>
      <p className="posture-focus-sub">
        {reason === 'both'
          ? '두 자세가 비슷하게 보였어요'
          : `주의 이상 시간의 ${share(time[main], badMs)}% · ${formatDuration(time[main])}`}
      </p>
      <div
        className="posture-focus-track"
        role="img"
        aria-label={POSTURE_TYPES.map(
          (type) => `${displayPostureLabel[type]} ${share(time[type], typed)}%`,
        ).join(', ')}
      >
        {POSTURE_TYPES.map((type) =>
          time[type] > 0 ? (
            <span key={type} style={{ flexGrow: time[type], background: TYPE_COLORS[type] }} />
          ) : null,
        )}
      </div>
      <ul className="posture-focus-legend">
        {POSTURE_TYPES.map((type) => (
          <li key={type}>
            <i style={{ background: TYPE_COLORS[type] }} aria-hidden="true" />
            <span>{displayPostureLabel[type]}</span>
            <em>{formatDuration(time[type])}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 휴대폰 앱의 스트레칭: 최근 7일 내 자세 분포를 보여 주고, 그에 맞춘 루틴을 카메라 없이
 * 그림만 보고 따라 한다. 이 기기에서는 측정하지 않으므로 측정을 멈추는 일도 없다.
 */
function AppStretchingPage() {
  const dayEnd = useSeoulDayEnd();
  const attempts = useStretchHistory((value) => value.attempts);
  const addAttempt = useStretchHistory((value) => value.add);
  const markStretched = useReminder((state) => state.markStretched);
  const [round, setRound] = useState(0);
  const stats = useQuery({
    queryKey: ['statistics', 'app-stretching', dayEnd],
    queryFn: () =>
      api.statistics({
        from: new Date(dayEnd - 7 * 86400000).toISOString(),
        to: new Date(dayEnd).toISOString(),
        group_by: 'day',
        timezone: 'Asia/Seoul',
        include_active: 'true',
      }),
  });
  const distribution = useMemo(() => distributionOf(stats.data), [stats.data]);
  const focus = useMemo(() => postureFocus(distribution), [distribution]);
  /** 시작하면 루틴을 고정해, 하는 도중 통계가 새로 와도 바뀌지 않게 함 */
  const [running, setRunning] = useState<GuidePlan | null>(null);
  const ready = useMemo(() => personalPlan(distribution, attempts), [distribution, attempts]);

  return (
    <div className="app-stretching">
      <section className="app-card" aria-label="최근 7일 내 자세 분포">
        {stats.isPending ? (
          <Loading />
        ) : distribution ? (
          <>
            {focus && <PostureFocusCard focus={focus} />}
            <StateBar title="최근 7일 내 자세" metrics={barMetrics(distribution)} />
          </>
        ) : (
          <Buddy>
            {stats.isError ? (
              <>
                <p>자세 기록을 불러오지 못했어요.</p>
                <p className="buddy-sub">아래 공통 루틴으로 같이 풀어 봐요.</p>
              </>
            ) : (
              <>
                <p>아직 측정 기록이 없어요.</p>
                <p className="buddy-sub">
                  컴퓨터에서 측정하면 여기에 내 자세 분포가 쌓여요. 그때부터 내 자세에 맞춘 루틴을
                  골라 드려요.
                </p>
              </>
            )}
          </Buddy>
        )}
      </section>
      <StretchGuide
        key={round}
        plan={running ?? ready}
        camera={false}
        closeLabel={null}
        onStart={() => {
          setRunning(ready);
          markStretched();
        }}
        onClose={(done) => {
          done.forEach(addAttempt);
          setRunning(null);
          setRound((value) => value + 1);
        }}
      />
    </div>
  );
}

function DesktopStretchingPage() {
  const phase = useMeasurement((state) => state.phase);
  const routineDue = useMeasurement((state) => state.routineDue);
  const collected = useMeasurement((state) => state.routineMs);
  const attempts = useStretchHistory((value) => value.attempts);
  const session = useStretchSession();
  const measuring = MEASURING.includes(phase);
  const due = measuring && routineDue;

  const ready = useMemo<GuidePlan>(
    () =>
      due
        ? planFromRoutine(chooseRoutine(measurement.hourWindowsSoFar(), attempts))
        : // Without the hour's windows the rule gives the common routine; its "good hour" line
          // does not apply here.
          planFromRoutine(chooseHourlyRoutine([], attempts), {
            title: '공통 스트레칭 루틴',
            message: '목과 어깨를 가볍게 풀어 볼까요?',
          }),
    [due, attempts],
  );
  /** Kept while running, so a routine becoming due does not swap the stretches mid-way. */
  const [running, setRunning] = useState<{ plan: GuidePlan; hourly: boolean } | null>(null);
  /** A new guide (timer back to the start) after each close. */
  const [round, setRound] = useState(0);
  const plan = running?.plan ?? ready;

  const start = () => {
    if (due) measurement.takeHourWindows();
    setRunning({ plan: ready, hourly: due });
    session.start();
  };
  const close = (done: StretchAttempt[]) => {
    // Closing the due routine before starting skips it: the next hour counts from here.
    if (!running && due) measurement.takeHourWindows();
    session.close(done);
    setRunning(null);
    setRound((value) => value + 1);
  };

  const every = measurement.routineEveryMs;
  const share = Math.min(1, collected / every);
  const leftMs = Math.max(0, every - collected);
  const leftLabel =
    leftMs < 60_000
      ? `${Math.max(1, Math.ceil(leftMs / 1000))}초`
      : `${Math.ceil(leftMs / 60_000)}분`;
  const hourly = running ? running.hourly : due;

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>스트레칭</h1>
          <p className="page-description">
            {plan.routine && (
              <>
                <span>{plan.routine.title}</span>으로{' '}
              </>
            )}
            목과 어깨를 풀어요. 그림 속 코끼리를 보며 천천히 따라 해 보세요.
          </p>
        </div>
      </div>
      {/* 코끼리가 루틴을 소개함: 루틴 제목·한마디·길이는 여기서만 (가이드에는 순서만) */}
      {plan.routine && (
        <div className="stretching-buddy">
          <Buddy>
            <p>{plan.routine.message}</p>
            <span className="buddy-corner">
              <Clock size={14} aria-hidden="true" />약 {durationLabel(plan.routine.totalSeconds)}
            </span>
            <p className="buddy-sub">
              {hourly
                ? '하는 동안 측정은 잠시 멈춰요'
                : measuring
                  ? `다음 맞춤 루틴까지 약 ${leftLabel} 남았어요`
                  : `측정 중에는 ${routineEveryLabel}마다 내 자세에 맞춘 루틴으로 바뀌어요`}
            </p>
            {measuring && !hourly && (
              <div
                className="stretching-progress"
                role="progressbar"
                aria-label="다음 루틴까지"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(share * 100)}
              >
                <span style={{ width: `${share * 100}%` }} />
              </div>
            )}
          </Buddy>
        </div>
      )}
      <StretchGuide
        key={round}
        plan={plan}
        titleOutside
        onStart={start}
        onClose={close}
        closeLabel={due ? '이번엔 건너뛸게요' : null}
      />
    </div>
  );
}
