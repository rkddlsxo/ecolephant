import { createContext, useContext } from 'react';
import type { AuthKind } from './adapter';

export interface AuthContextValue {
  kind: AuthKind;
  /** Who is signed in: 'demo:<id>' after login, or the mode name for guest/preview. */
  owner: string | null;
  /** 헤더 프로필에 보일 이름. 데모 아이디나 로그인 이메일, 모르면 null. */
  name: string | null;
  signOut(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('Auth boundary is missing.');
  return value;
}
