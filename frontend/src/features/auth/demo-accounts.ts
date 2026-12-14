/**
 * 시연용 계정 목록. 사람마다 하나씩 나눠 주고, 필요하면 여기서 추가·수정합니다.
 *
 * 주의: 이 목록은 빌드된 JS에 그대로 들어가므로 누구나 볼 수 있습니다.
 * 실제 개인정보 보호용 인증이 아니라 "계정별로 기록이 나뉘는 시연"용입니다.
 * 기록은 아이디 기준으로 나뉘므로, 비밀번호만 바꾸면 기존 기록이 유지되고
 * 아이디를 바꾸면 새 계정처럼 빈 기록에서 시작합니다.
 */
export const DEMO_ACCOUNTS: ReadonlyArray<{ id: string; password: string }> = [
  { id: 'demo1', password: 'eco1234!' },
  { id: 'demo2', password: 'eco1234!' },
  { id: 'demo3', password: 'eco1234!' },
  { id: 'demo4', password: 'eco1234!' },
  { id: 'demo5', password: 'eco1234!' },
];
