import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setAuthFailureHandler, setTokenProvider } from '../../api/client';
import { Button, Loading, Notice } from '../../components/ui';
import { useMeasurement } from '../../state/measurement';
import { measurement } from '../measurement/controller';
import type { AuthAdapter } from './adapter';
import { AuthContext } from './AuthContext';

type Status = 'checking' | 'signed_out' | 'signed_in';

const RUNNING = ['starting', 'active', 'paused', 'recalibrating', 'ending'];

/**
 * 앱 앞의 로그인 문. 로그인 방식은 아이디·비밀번호 한 가지(데모 계정)이고, 로컬 실행이든
 * 배포 dev 서버든 같은 화면을 거친다. 미리보기·게스트 모드는 로그인 없이 바로 들어간다.
 */
export function AuthBoundary({
  adapter,
  children,
}: {
  adapter: AuthAdapter | null;
  children: ReactNode;
}) {
  const cache = useQueryClient();
  const phase = useMeasurement((state) => state.phase);
  const [status, setStatus] = useState<Status>('checking');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const owner = useRef<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const signingOut = useRef(false);
  const expired = useRef(false);
  const authFailure = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!RUNNING.includes(phase)) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase]);

  useEffect(() => {
    let active = true;
    if (!adapter) {
      setTokenProvider(null);
      setAuthFailureHandler(null);
      return;
    }
    setTokenProvider(() => adapter.getToken());
    // 서버가 토큰을 거부하면(401) 로그인으로 되돌린다. 진행 중인 측정은 그대로 두고,
    // 같은 계정으로 다시 들어오면 이어서 저장한다.
    authFailure.current = () => {
      if (!active || expired.current) return;
      expired.current = true;
      measurement.reset({ preservePendingStart: true });
      setTokenProvider(null);
      setUsername('');
      setPassword('');
      setError('로그인이 풀렸어요. 다시 로그인해 주세요.');
      setStatus('signed_out');
      setBusy(true);
      void cache.cancelQueries();
      cache.clear();
      void adapter
        .signOut()
        .catch(() => undefined)
        .finally(() => {
          if (active) setBusy(false);
        });
    };
    setAuthFailureHandler(adapter.kind === 'demo' ? authFailure.current : null);
    void (async () => {
      try {
        const signedIn = await adapter.restore();
        const identity = signedIn ? await adapter.getOwnerId() : null;
        const shown = signedIn ? await displayName(adapter) : null;
        if (active) {
          owner.current = identity;
          setName(shown);
          setStatus(signedIn && identity ? 'signed_in' : 'signed_out');
        }
      } catch {
        if (active) setStatus('signed_out');
      }
    })();
    return () => {
      active = false;
      setTokenProvider(null);
      setAuthFailureHandler(null);
    };
  }, [adapter, cache]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adapter || busy) return;
    setBusy(true);
    setError('');
    try {
      await adapter.signIn(username.trim(), password);
      const [token, identity] = await Promise.all([adapter.getToken(), adapter.getOwnerId()]);
      if (!token || !identity) throw new Error('Missing access token or owner');
      const running = RUNNING.includes(useMeasurement.getState().phase);
      // 측정 중에 다른 계정으로 바꾸면 기록이 섞이므로 같은 계정만 받는다.
      if (owner.current && owner.current !== identity && (running || !measurement.reset())) {
        await adapter.signOut();
        setPassword('');
        setError('측정을 시작한 같은 계정으로 로그인해 주세요.');
        return;
      }
      owner.current = identity;
      setName(await displayName(adapter));
      expired.current = false;
      setTokenProvider(() => adapter.getToken());
      setAuthFailureHandler(adapter.kind === 'demo' ? authFailure.current : null);
      setPassword('');
      setStatus('signed_in');
    } catch {
      setPassword('');
      setError('아이디나 비밀번호가 맞지 않아요. 다시 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!adapter || adapter.kind !== 'demo' || cache.isMutating() || signingOut.current) return;
    if (RUNNING.includes(useMeasurement.getState().phase)) return;
    if (!measurement.reset()) return;
    signingOut.current = true;
    setAuthFailureHandler(null);
    setTokenProvider(null);
    setBusy(true);
    setStatus('signed_out');
    setUsername('');
    setPassword('');
    setError('');
    try {
      const cancellation = cache.cancelQueries();
      cache.clear();
      await cancellation;
    } catch {
      cache.clear();
    }
    try {
      await adapter.signOut();
    } catch {
      /* Clear local access even if the network fails. */
    }
    owner.current = null;
    setName(null);
    expired.current = false;
    signingOut.current = false;
    setBusy(false);
  }

  if (!adapter)
    return (
      <main className="auth-page">
        <Notice kind="error">서버 설정을 확인해 주세요.</Notice>
      </main>
    );
  if (status === 'checking')
    return (
      <main className="auth-page">
        <Loading />
      </main>
    );
  if (status === 'signed_in') {
    return (
      <AuthContext.Provider value={{ kind: adapter.kind, owner: owner.current, name, signOut }}>
        {children}
      </AuthContext.Provider>
    );
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={(event) => void submit(event)}>
        <div className="auth-brand">
          <img src="/mascot.png" alt="" width={88} height={88} />
          <p className="auth-brand-name">
            모끼리 <span className="brand-latin">MOKKIRI</span>
          </p>
        </div>
        <h1>로그인</h1>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <label className="auth-field">
          <span>아이디</span>
          <input
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
        </label>
        <label className="auth-field">
          <span>비밀번호</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <Button className="auth-submit" disabled={busy}>
          로그인
        </Button>
      </form>
    </main>
  );
}

/** 프로필 이름은 보여 주기용이라 못 가져와도 로그인은 그대로 둔다. */
async function displayName(adapter: AuthAdapter) {
  try {
    return (await adapter.getDisplayName?.()) ?? null;
  } catch {
    return null;
  }
}
