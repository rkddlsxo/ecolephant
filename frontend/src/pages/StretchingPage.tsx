import { useMemo, useState } from 'react';
import { chooseHourlyRoutine, type StretchAttempt } from '@ecolephant/ai';
import { measurement } from '../features/measurement/controller';
import { StretchGuide } from '../features/stretching/StretchGuide';
import { planFromRoutine, type GuidePlan } from '../features/stretching/plan';
import { useStretchHistory } from '../features/stretching/timer';
import { useStretchSession } from '../features/stretching/useStretchSession';
import { useMeasurement } from '../state/measurement';

const MEASURING = ['active', 'paused', 'recalibrating'];

/**
 * "스트레칭" tab: the guide is on the page right away. When the hourly routine is due it is the
 * routine chosen from that hour (ai `chooseHourlyRoutine`); otherwise, or without a
 * measurement, the common routine. Only pressing start pauses the measurement, and only
 * starting (or skipping) the hourly routine starts counting the next hour.
 */
export function StretchingPage() {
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
        ? planFromRoutine(chooseHourlyRoutine(measurement.hourWindowsSoFar(), attempts))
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
  const leftMinutes = Math.max(1, Math.ceil((every - collected) / 60_000));
  const hourly = running ? running.hourly : due;

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>스트레칭</h1>
          <p className="page-description">
            {hourly
              ? '지난 1시간 동안 측정한 자세에 맞춘 루틴이에요. 하는 동안 측정은 잠시 멈춰요.'
              : measuring
                ? `다음 1시간 루틴까지 약 ${leftMinutes}분 남았어요(일시정지 시간 제외). 그 전에도 공통 루틴을 할 수 있어요.`
                : '측정 중에는 실제 측정 1시간마다 그 자세에 맞춘 루틴으로 바뀌어요. 지금은 공통 루틴이에요.'}
          </p>
        </div>
      </div>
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
      <StretchGuide
        key={round}
        plan={plan}
        onStart={start}
        onClose={close}
        closeLabel={due ? '이번엔 건너뛸게요' : null}
      />
    </div>
  );
}
