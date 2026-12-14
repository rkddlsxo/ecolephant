export interface AuthEnvironment {
  DEV: boolean;
  VITE_AUTH_MODE?: string;
  VITE_LOCAL_TOKEN?: string;
  VITE_API_BASE_URL?: string;
}

/**
 * - preview: 개발 서버에 백엔드 토큰이 없을 때, 카메라 화면만 보는 미리보기 (로그인 없음)
 * - demo: 로그인 페이지(아이디·비밀번호). 로컬에선 로그인 뒤 로컬 토큰으로, 배포 dev 서버에선
 *   계정마다 만든 게스트 토큰으로 서버에 붙는다 (백엔드 AUTH_MODE=guest).
 * - guest: 로그인 없이 브라우저마다 기기 토큰 하나
 */
export type AuthConfig =
  | { kind: 'preview'; apiBaseUrl: string }
  | { kind: 'demo'; apiBaseUrl: string; localToken: string | null }
  | { kind: 'guest'; apiBaseUrl: string }
  | { kind: 'unavailable' };

function loopback(url: URL) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

function loopbackDestination(url: URL) {
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    /^127(?:\.\d{1,3}){3}$/.test(host) ||
    host === '0.0.0.0' ||
    host === '[::]' ||
    host === '[::1]' ||
    /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(host)
  );
}

function safeAddress(raw: string, origin: string) {
  try {
    const url = new URL(raw || '/', origin);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

export function resolveAuthConfig(env: AuthEnvironment, origin: string): AuthConfig {
  const unavailable: AuthConfig = { kind: 'unavailable' };
  const page = safeAddress('', origin);
  const apiBaseUrl = env.VITE_API_BASE_URL?.trim() ?? '';
  const api = safeAddress(apiBaseUrl, origin);
  if (!page || !api) return unavailable;

  const localToken = env.VITE_LOCAL_TOKEN?.trim() || null;
  const mode = env.VITE_AUTH_MODE || (env.DEV ? (localToken ? 'local' : 'preview') : '');
  if (mode === 'preview') {
    if (!env.DEV || !loopback(page) || !loopback(api)) return unavailable;
    return { kind: 'preview', apiBaseUrl };
  }
  // 로컬 백엔드(이 컴퓨터)에 붙을 때만 로컬 토큰을 쓴다. 원격 dev 서버면 계정별 토큰.
  const localServer = env.DEV && loopback(page) && loopback(api);
  if (mode === 'local' || (mode === 'demo' && localToken && localServer)) {
    // 로컬 실행: 로그인 페이지는 그대로 거치고, 서버에는 이 컴퓨터의 로컬 토큰으로 붙는다.
    if (!env.DEV || !localToken || !loopback(page) || !loopback(api)) return unavailable;
    return { kind: 'demo', apiBaseUrl, localToken };
  }
  if (mode === 'guest' || mode === 'demo') {
    // guest: each browser keeps its own random device token.
    // demo: fixed demo accounts, each mapped to its own guest token (backend runs AUTH_MODE=guest).
    if (!env.DEV && !apiBaseUrl) return unavailable;
    if (page.protocol !== 'https:' && !loopback(page)) return unavailable;
    if (loopbackDestination(api) && !loopback(page)) return unavailable;
    if (api.protocol !== 'https:' && !(env.DEV && loopback(page) && loopback(api)))
      return unavailable;
    return mode === 'demo'
      ? { kind: 'demo', apiBaseUrl, localToken: null }
      : { kind: 'guest', apiBaseUrl };
  }
  return unavailable;
}
