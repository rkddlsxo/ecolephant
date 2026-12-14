import type { AuthConfig } from './config';
import { DEMO_ACCOUNTS } from './demo-accounts';

export type AuthKind = 'preview' | 'guest' | 'demo';

export interface AuthAdapter {
  kind: AuthKind;
  restore(): Promise<boolean>;
  /** 아이디·비밀번호가 맞지 않으면 throw */
  signIn(username: string, password: string): Promise<void>;
  getToken(): Promise<string | null>;
  getOwnerId(): Promise<string | null>;
  /** 헤더 프로필에 보일 이름(로그인 아이디). 없으면 화면이 대신 부름. */
  getDisplayName?(): Promise<string | null>;
  signOut(): Promise<void>;
}

export const GUEST_TOKEN_KEY = 'ecolephant.guest-token';
const GUEST_TOKEN = /^guest-[A-Za-z0-9_-]{43}$/;

function newGuestToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const base64 = btoa(String.fromCharCode(...bytes));
  return 'guest-' + base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads or creates this browser's device token. Falls back to memory when storage is blocked. */
export function guestToken(storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
  try {
    const saved = storage?.getItem(GUEST_TOKEN_KEY);
    if (saved && GUEST_TOKEN.test(saved)) return saved;
  } catch {
    // Storage can throw (privacy mode, blocked cookies); keep a token for this tab only.
  }
  const token = newGuestToken();
  try {
    storage?.setItem(GUEST_TOKEN_KEY, token);
  } catch {
    // Ignore: the token still works for this tab.
  }
  return token;
}

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const DEMO_USER_KEY = 'ecolephant.demo-user';

/** Same account id → same guest token, so the backend keeps each demo account's records apart. */
export async function demoToken(id: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode('ecolephant-demo:' + id),
  );
  const base64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return 'guest-' + base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * 로그인 페이지의 계정. `localToken`이 있으면(로컬 실행) 어느 계정으로 들어와도 서버엔 그
 * 토큰으로 붙고, 없으면(배포 dev 서버) 계정마다 다른 게스트 토큰으로 기록이 나뉜다.
 */
export function createDemoAdapter(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
  accounts: ReadonlyArray<{ id: string; password: string }> = DEMO_ACCOUNTS,
  localToken: string | null = null,
): AuthAdapter {
  let user: string | null = null;
  let token: string | null = null;
  const known = (id: string | null) => accounts.some((account) => account.id === id);
  const remember = (id: string | null) => {
    try {
      if (id) storage?.setItem(DEMO_USER_KEY, id);
      else storage?.removeItem(DEMO_USER_KEY);
    } catch {
      // Storage blocked: the login lasts for this tab only.
    }
  };
  const tokenFor = async (id: string) => localToken ?? (await demoToken(id));
  return {
    kind: 'demo',
    restore: async () => {
      let saved: string | null = null;
      try {
        saved = storage?.getItem(DEMO_USER_KEY) ?? null;
      } catch {
        saved = null;
      }
      if (!saved || !known(saved)) return false;
      user = saved;
      token = await tokenFor(saved);
      return true;
    },
    signIn: async (username, password) => {
      const account = accounts.find(
        (item) => item.id === username.trim() && item.password === password,
      );
      if (!account) throw new Error('Unknown demo account');
      user = account.id;
      token = await tokenFor(account.id);
      remember(account.id);
    },
    getToken: async () => token,
    getOwnerId: async () => (user ? 'demo:' + user : null),
    getDisplayName: async () => user,
    signOut: async () => {
      user = null;
      token = null;
      remember(null);
    },
  };
}

export async function createAuthAdapter(config: AuthConfig): Promise<AuthAdapter | null> {
  if (config.kind === 'unavailable') return null;
  if (config.kind === 'demo')
    return createDemoAdapter(browserStorage(), DEMO_ACCOUNTS, config.localToken);
  if (config.kind === 'guest') {
    const token = guestToken(browserStorage());
    return {
      kind: 'guest',
      restore: async () => true,
      signIn: async () => {
        throw new Error('Guest mode has no login');
      },
      getToken: async () => token,
      getOwnerId: async () => 'guest',
      signOut: async () => undefined,
    };
  }
  return {
    kind: 'preview',
    restore: async () => true,
    signIn: async () => {
      throw new Error('Preview has no login');
    },
    getToken: async () => null,
    getOwnerId: async () => 'preview',
    signOut: async () => undefined,
  };
}
