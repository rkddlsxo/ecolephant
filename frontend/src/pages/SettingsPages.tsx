import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useIsMutating } from '@tanstack/react-query';
import { Bell, Camera, Headphones, ShieldCheck, UserRound } from 'lucide-react';
import { Button, Modal, Notice, Toggle } from '../components/ui';
import { Select } from '../components/Select';
import { REMINDER_INTERVALS, useReminder, type ReminderInterval } from '../features/app/reminder';
import { useAppLayout } from '../features/app/useAppLayout';
import { useAuth } from '../features/auth/AuthContext';
import { useBackgroundCamera, useLiveCamera } from '../features/camera/background-camera';
import { useDeleteAllSessions } from '../features/history/useDeleteAllSessions';
import { AirPodsDevStatus } from '../features/measurement/airpods/AirPodsDevStatus';
import {
  airpodsHelperEnabled,
  airpodsStatusLabel,
  useAirPods,
} from '../features/measurement/airpods/airpods-link';
import { systemAlert, type SystemAlertPermission } from '../features/measurement/system-alert';
import { useMeasurement } from '../state/measurement';
import { usePreferences } from '../state/preferences';

const RUNNING = ['starting', 'active', 'paused', 'recalibrating', 'ending'];

function SettingsSection({
  icon,
  title,
  plain = false,
  children,
}: {
  icon: ReactNode;
  title: string;
  /** No card: the section sits straight on the page. */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={plain ? 'settings-section is-plain' : 'panel settings-section'}>
      <h2 className="settings-section-title">
        <span className="settings-section-icon" aria-hidden="true">
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Label / value rows. */
function InfoRows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="settings-rows">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ───────────────────────── 알림 ───────────────────────── */

const permissionText: Record<SystemAlertPermission, string> = {
  granted: '허용됨',
  denied: '차단됨',
  default: '아직 묻지 않음',
  unsupported: '이 브라우저에서는 쓸 수 없음',
};

function useNotifyPermission() {
  const [permission, setPermission] = useState(() => systemAlert.permission());
  useEffect(() => {
    const refresh = () => setPermission(systemAlert.permission());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const ask = () => {
    // Browsers only show the prompt from a click.
    if (systemAlert.permission() === 'default')
      void systemAlert.requestPermission().then(setPermission);
  };
  return { permission, ask };
}

export function NotificationSettingsPage() {
  const muted = usePreferences((state) => state.muted);
  const setMuted = usePreferences((state) => state.setMuted);
  const turtleFilter = usePreferences((state) => state.turtleFilter);
  const setTurtleFilter = usePreferences((state) => state.setTurtleFilter);
  const { permission, ask } = useNotifyPermission();
  const app = useAppLayout();
  const reminder = useReminder();

  const permissionSection = (
    <SettingsSection plain icon={<Bell size={18} />} title="브라우저 알림">
      <InfoRows rows={[['알림 권한', permissionText[permission]]]} />
      {permission === 'default' && (
        <div className="button-row settings-actions">
          <Button variant="secondary" onClick={ask}>
            알림 권한 요청
          </Button>
        </div>
      )}
      {permission === 'denied' && (
        <Notice>
          {app
            ? '휴대폰 설정이나 브라우저의 사이트 설정에서 알림을 허용해 주세요.'
            : '주소창 왼쪽의 사이트 설정에서 알림을 허용하면, 다른 창을 보고 있을 때도 알려 드려요.'}
        </Notice>
      )}
      {permission === 'unsupported' && app && (
        <Notice>
          아이폰은 공유 버튼에서 '홈 화면에 추가'로 설치한 뒤 열어야 알림을 받을 수 있어요.
        </Notice>
      )}
      <p className="service-note">
        알림 문구에는 각도 같은 자세 수치를 넣지 않아요. 운영체제의 집중 모드에서는 알림이 보이지
        않을 수 있어요.
      </p>
    </SettingsSection>
  );

  if (app)
    return (
      <div>
        <div className="page-heading">
          <h1>알림 설정</h1>
        </div>
        <SettingsSection plain icon={<Bell size={18} />} title="스트레칭 알림">
          <div className="settings-toggles">
            <Toggle
              label="알림 받기"
              checked={reminder.enabled}
              onChange={(on) => {
                if (on) ask();
                reminder.setEnabled(on);
              }}
            />
          </div>
          {reminder.enabled && (
            <div className="settings-reminder-interval">
              <Select<`${ReminderInterval}`>
                label="알림 간격"
                value={`${reminder.intervalMin}`}
                options={REMINDER_INTERVALS.map((minutes) => ({
                  value: `${minutes}` as `${ReminderInterval}`,
                  label:
                    minutes < 60
                      ? `${minutes}분마다`
                      : minutes === 60
                        ? '1시간마다'
                        : '1시간 30분마다',
                }))}
                onChange={(value) => reminder.setInterval(Number(value) as ReminderInterval)}
              />
            </div>
          )}
          <p className="service-note">
            앱을 열어 두는 동안 알려 드려요. 앱을 완전히 닫으면 알림이 오지 않아요.
          </p>
        </SettingsSection>

        <SettingsSection plain icon={<Bell size={18} />} title="컴퓨터 측정 알림">
          <div className="settings-toggles">
            <Toggle label="휴대폰으로 받기" checked={false} disabled onChange={() => undefined} />
          </div>
          <p className="service-note">
            준비 중이에요. 컴퓨터에서 측정하다 자세 알림이 뜨면 휴대폰으로도 알려 드릴 예정이에요.
          </p>
        </SettingsSection>

        {permissionSection}
      </div>
    );

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>알림 설정</h1>
          <p className="page-description">
            측정 화면의 알림 스위치와 같은 설정이에요. 여기서 바꾸면 측정 화면에도 반영돼요.
          </p>
        </div>
      </div>

      <SettingsSection plain icon={<Bell size={18} />} title="자세 알림">
        <div className="settings-toggles">
          <Toggle
            label="알림"
            checked={!muted}
            onChange={(on) => {
              if (on) ask();
              setMuted(!on);
            }}
          />
          <Toggle label="거북이 필터" checked={turtleFilter} onChange={setTurtleFilter} />
        </div>
      </SettingsSection>

      {permissionSection}
    </div>
  );
}

/* ───────────────────────── 장치·센서 ───────────────────────── */

type CameraPermission = PermissionState | 'unknown';

const cameraPermissionText: Record<CameraPermission, string> = {
  granted: '허용됨',
  denied: '차단됨',
  prompt: '사용할 때 물어봄',
  unknown: '확인할 수 없음',
};

function useCameraInfo() {
  const [permission, setPermission] = useState<CameraPermission>('unknown');
  const [devices, setDevices] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    let status: PermissionStatus | null = null;
    const listDevices = () =>
      navigator.mediaDevices
        ?.enumerateDevices()
        .then((all) => {
          if (!active) return;
          const cameras = all.filter((device) => device.kind === 'videoinput');
          // Labels stay empty until camera permission is given.
          setDevices(cameras.map((device, index) => device.label || `카메라 ${index + 1}`));
        })
        .catch(() => undefined);
    void navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((result) => {
        if (!active) return;
        status = result;
        setPermission(result.state);
        result.onchange = () => {
          setPermission(result.state);
          void listDevices();
        };
      })
      .catch(() => undefined);
    void listDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', listDevices);
    return () => {
      active = false;
      if (status) status.onchange = null;
      navigator.mediaDevices?.removeEventListener?.('devicechange', listDevices);
    };
  }, []);
  return { permission, devices };
}

export function DeviceSettingsPage() {
  const { permission, devices } = useCameraInfo();
  const liveStream = useLiveCamera((state) => state.stream);
  const background = useBackgroundCamera((state) => state.on);
  const airpods = useAirPods();
  const helper = airpodsHelperEnabled();

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>장치·센서</h1>
          <p className="page-description">자세를 살피는 데 쓰는 장치의 연결 상태예요.</p>
        </div>
      </div>

      <SettingsSection plain icon={<Camera size={18} />} title="웹캠">
        <InfoRows
          rows={[
            ['카메라 권한', cameraPermissionText[permission]],
            ['지금 상태', liveStream ? (background ? '다른 화면에서 분석 중' : '켜짐') : '꺼짐'],
            [
              '찾은 카메라',
              devices.length === 0 ? (
                '없음'
              ) : (
                <ul className="settings-list">
                  {devices.map((name, index) => (
                    <li key={`${name}-${index}`}>{name}</li>
                  ))}
                </ul>
              ),
            ],
          ]}
        />
        {permission === 'denied' && (
          <Notice>주소창 왼쪽의 사이트 설정에서 카메라를 허용해 주세요.</Notice>
        )}
        <div className="button-row settings-actions">
          <Link to="/" className="button button-secondary">
            자세 확인 화면에서 카메라 켜기
          </Link>
        </div>
        <p className="service-note">
          카메라 영상과 관절점은 이 브라우저 안에서만 분석하고 서버로 보내지 않아요.
        </p>
      </SettingsSection>

      <SettingsSection plain icon={<Headphones size={18} />} title="AirPods (시험 기능)">
        {helper ? (
          <AirPodsDevStatus />
        ) : (
          <>
            <InfoRows rows={[['연결 상태', airpodsStatusLabel[airpods.status]]]} />
            <p className="service-note">
              AirPods 머리 기울기 측정은 아직 시험 중인 기능이에요. Mac에서 AirPods 도우미를
              실행하고 주소 끝에 <code>?airpods=helper</code>를 붙여 열면 여기서 연결할 수 있어요.
            </p>
          </>
        )}
      </SettingsSection>
    </div>
  );
}

/* ───────────────────────── 개인정보·계정 ───────────────────────── */

function accountName(kind: string, owner: string | null) {
  if (kind === 'demo') return owner?.replace(/^demo:/, '') ?? '-';
  if (kind === 'guest') return '게스트 (이 브라우저 전용)';
  return '미리보기';
}

const kindText: Record<string, string> = {
  demo: '아이디 로그인',
  guest: '게스트',
  preview: '미리보기',
};

const PREFERENCES_KEY = 'ecolephant-preferences-v1';

export function AccountSettingsPage() {
  const auth = useAuth();
  const phase = useMeasurement((state) => state.phase);
  const running = RUNNING.includes(phase);
  const mutations = useIsMutating();
  const deleteAll = useDeleteAllSessions();
  const deleting = deleteAll.state.status === 'deleting';
  const [resetDone, setResetDone] = useState(false);
  const canSignOut = auth.kind === 'demo';
  const hasServer = auth.kind !== 'preview';

  const resetPreferences = () => {
    try {
      window.localStorage.removeItem(PREFERENCES_KEY);
    } catch {
      // Storage blocked: nothing saved to clear.
    }
    usePreferences.setState({
      mode: 'combined',
      muted: false,
      cardOrder: ['valid', 'range', 'alerts'],
      turtleFilter: true,
    });
    setResetDone(true);
  };

  const state = deleteAll.state;
  const dialogText =
    state.status === 'counting'
      ? '기록을 세는 중이에요.'
      : state.status === 'ready'
        ? state.targets.length === 0
          ? '지울 기록이 없어요.'
          : `측정 기록 ${state.targets.length}개를 모두 지울까요? 지운 기록은 되돌릴 수 없어요.`
        : state.status === 'deleting'
          ? `지우는 중이에요. (${state.done}/${state.total})`
          : state.status === 'done'
            ? `기록 ${state.deleted}개를 지웠어요.`
            : state.status === 'error'
              ? `${state.total}개 중 ${state.deleted}개를 지우고 멈췄어요.`
              : '';

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>개인정보·계정</h1>
          <p className="page-description">로그인 정보와 내 기록을 관리해요.</p>
        </div>
      </div>

      <SettingsSection plain icon={<UserRound size={18} />} title="계정">
        <InfoRows
          rows={[
            ['로그인 방식', kindText[auth.kind] ?? auth.kind],
            ['계정', accountName(auth.kind, auth.owner)],
          ]}
        />
        {auth.kind === 'demo' && (
          <p className="service-note">
            시연용 계정이라 비밀번호 변경은 지원하지 않아요. 기록은 계정마다 따로 저장돼요.
          </p>
        )}
        {canSignOut && (
          <div className="button-row settings-actions">
            <Button
              variant="secondary"
              disabled={running || mutations > 0}
              onClick={() => void auth.signOut()}
            >
              로그아웃
            </Button>
          </div>
        )}
        {canSignOut && running && (
          <p className="service-note">측정을 끝낸 뒤 로그아웃할 수 있어요.</p>
        )}
      </SettingsSection>

      <SettingsSection plain icon={<ShieldCheck size={18} />} title="어떤 정보가 저장되나요">
        <ul className="settings-bullets">
          <li>
            <strong>서버에 저장:</strong> 측정 시간, 일정 구간마다 계산한 자세 단계·추정 각도 같은
            요약값, 알림 기록
          </li>
          <li>
            <strong>저장하지 않음:</strong> 카메라 영상·사진, 관절점 좌표, AirPods 원본 센서값. 이
            정보는 브라우저 안에서만 분석해요.
          </li>
          <li>
            <strong>이 브라우저에만 저장:</strong> 알림·필터 같은 화면 설정
            {auth.kind === 'demo' && ', 로그인한 시연 계정 아이디'}
          </li>
        </ul>
        <p className="service-note">
          자세 수치는 습관을 돌아보기 위한 추정값이며, 의료 진단 결과가 아니에요.
        </p>
      </SettingsSection>

      <SettingsSection plain icon={<ShieldCheck size={18} />} title="데이터 관리">
        <div className="settings-manage">
          <div>
            <strong>이 브라우저의 화면 설정 초기화</strong>
            <p className="service-note">알림·거북이 필터 같은 설정을 처음 상태로 되돌려요.</p>
          </div>
          <Button variant="secondary" onClick={resetPreferences}>
            설정 초기화
          </Button>
        </div>
        {resetDone && <Notice>화면 설정을 처음 상태로 되돌렸어요.</Notice>}
        {hasServer && (
          <div className="settings-manage">
            <div>
              <strong>내 측정 기록 모두 지우기</strong>
              <p className="service-note">
                서버에 저장된 이 계정의 기록을 지워요. 지금 진행 중인 측정은 빼고 지워요.
              </p>
            </div>
            <Button
              variant="danger"
              disabled={state.status !== 'idle'}
              onClick={() => void deleteAll.prepare()}
            >
              기록 모두 지우기
            </Button>
          </div>
        )}
      </SettingsSection>

      <Modal
        open={state.status !== 'idle'}
        onOpenChange={(open) => {
          if (!open && !deleting) deleteAll.reset();
        }}
        title="기록 모두 지우기"
        description={dialogText}
      >
        {state.status === 'error' && <Notice kind="error">{state.message}</Notice>}
        <div className="button-row modal-actions">
          {state.status === 'ready' && state.targets.length > 0 ? (
            <>
              <Button variant="secondary" onClick={deleteAll.reset}>
                취소
              </Button>
              <Button variant="danger" onClick={() => void deleteAll.run()}>
                지우기
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              disabled={deleting || state.status === 'counting'}
              onClick={deleteAll.reset}
            >
              닫기
            </Button>
          )}
        </div>
      </Modal>
    </div>
  );
}
