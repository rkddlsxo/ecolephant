import { useEffect, useId, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { LogOut, UserRound } from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import type { AuthKind } from '../features/auth/adapter';

const kindLabel: Record<AuthKind, string> = {
  preview: '미리보기',
  guest: '게스트',
  demo: '데모 계정',
};

/**
 * 헤더 오른쪽 위 프로필: 코끼리 아바타를 누르면 이름·로그인 방식, 계정 설정, 로그아웃.
 * 로그인 정보에 사진이 없어서 아바타는 기본 프로필 그림(머리·어깨 실루엣)으로 둔다.
 */
export function ProfileMenu({ signOutDisabled = false }: { signOutDisabled?: boolean }) {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (auth.kind === 'preview') return null;
  const name = auth.name ?? '내 계정';
  const canSignOut = auth.kind === 'demo';

  return (
    <div className="profile-menu" ref={box}>
      <button
        type="button"
        className="profile-avatar"
        aria-label={`내 계정: ${name}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <DefaultAvatar />
      </button>
      {open && (
        <div className="profile-popover" id={menuId}>
          <div className="profile-who">
            <span className="profile-avatar is-large" aria-hidden="true">
              <DefaultAvatar />
            </span>
            <span className="profile-who-text">
              <strong>{name}</strong>
              <small>{kindLabel[auth.kind]}</small>
            </span>
          </div>
          <Link to="/settings/account" className="profile-item" onClick={() => setOpen(false)}>
            <UserRound size={16} aria-hidden="true" />
            개인정보·계정
          </Link>
          {canSignOut && (
            <button
              type="button"
              className="profile-item is-signout"
              disabled={signOutDisabled}
              onClick={() => {
                setOpen(false);
                void auth.signOut();
              }}
            >
              <LogOut size={16} aria-hidden="true" />
              로그아웃
            </button>
          )}
          {canSignOut && signOutDisabled && (
            <p className="profile-note">측정이나 저장이 끝나면 로그아웃할 수 있어요.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** 기본 프로필 그림: 연한 하늘색 동그라미 안 머리·어깨 실루엣 */
function DefaultAvatar() {
  return (
    <svg className="profile-default" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="15.5" r="7" />
      <path d="M6 38c0-8 6.3-13 14-13s14 5 14 13z" />
    </svg>
  );
}
