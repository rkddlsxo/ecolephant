import * as Dialog from '@radix-ui/react-dialog';
import * as Switch from '@radix-ui/react-switch';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

const button = cva('button', {
  variants: {
    variant: {
      primary: 'button-primary',
      secondary: 'button-secondary',
      ghost: 'button-ghost',
      danger: 'button-danger',
    },
  },
  defaultVariants: { variant: 'primary' },
});
export function Button({
  className = '',
  variant,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) {
  return <button className={button({ variant, className })} {...props} />;
}
export function Toggle({
  label,
  description,
  checked,
  disabled = false,
  onChange,
  icon,
  tone,
}: {
  label: string;
  /** 둥근 그림 칸에 넣을 아이콘 (친근한 카드 모양으로 바뀜) */
  icon?: ReactNode;
  /** 켜졌을 때 카드 색 */
  tone?: 'peanut' | 'sky' | 'mint';
  /** One short line under the label: what turning it on does, or why it is unavailable. */
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label
      className={`toggle-label ${disabled ? 'is-disabled' : ''} ${icon ? `has-icon tone-${tone ?? 'sky'}` : ''} ${checked ? 'is-on' : ''}`}
    >
      {icon && (
        <span className="toggle-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="toggle-text">
        <span className="toggle-name">{label}</span>
        {description && <span className="toggle-description">{description}</span>}
      </span>
      <Switch.Root
        className="switch"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-label={label}
      >
        <Switch.Thumb className="switch-thumb" />
      </Switch.Root>
    </label>
  );
}
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
          <Dialog.Close className="icon-button close-button" aria-label="닫기">
            <X size={19} />
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Notice({
  children,
  kind = 'info',
}: {
  children: ReactNode;
  kind?: 'info' | 'error';
}) {
  return (
    <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
/** 빈 화면의 작은 코끼리: 회색 상자 아이콘 대신, 다른 화면과 같은 얼굴 */
export function EmptyMascot({ size = 64 }: { size?: number }) {
  return <img className="empty-mascot" src="/mascot.png" alt="" width={size} height={size} />;
}
export function Loading() {
  return (
    <div className="empty-state" role="status">
      <span className="spinner" />
      기록을 불러오고 있어요.
    </div>
  );
}
export function ErrorState({ error, retry }: { error: string; retry: () => void }) {
  return (
    <Notice kind="error">
      {error}{' '}
      <button className="text-button" onClick={retry}>
        다시 시도
      </button>
    </Notice>
  );
}
export function formatDuration(ms: number) {
  if (ms > 0 && ms < 1000) return '1초 미만';
  const seconds = Math.floor(ms / 1000);
  return seconds >= 3600
    ? `${Math.floor(seconds / 3600)}시간 ${Math.floor((seconds % 3600) / 60)}분`
    : `${Math.floor(seconds / 60)}분 ${seconds % 60}초`;
}
export function formatDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Seoul',
  }).format(new Date(value));
}
export const modeLabel = {
  combined: '웹캠 + AirPods',
  webcam: '웹캠',
  airpods: 'AirPods',
  none: '센서 없음',
};
