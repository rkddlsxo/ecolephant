import type { ReactNode } from 'react';
import { Mascot, type Mood } from './Mascot';

/**
 * 화면 맨 위에서 코끼리(서비스 마스코트)가 그 화면의 요점을 한두 문장으로 말해 준다.
 * 문장은 화면에 이미 있는 값만으로 만든다. 진단·효과처럼 들리는 말은 넣지 않는다.
 */
export function Buddy({
  children,
  aside,
  mood = 'calm',
  spray = 0,
}: {
  children: ReactNode;
  aside?: ReactNode;
  mood?: Mood;
  spray?: number;
}) {
  return (
    <section className="buddy" aria-label="모끼리의 한마디">
      <Mascot className="buddy-face" size={72} mood={mood} spray={spray} />
      <div className="buddy-bubble">{children}</div>
      {aside && <div className="buddy-aside">{aside}</div>}
    </section>
  );
}
