import { useEffect, useRef, useState } from 'react';

const PERCENT = /^(\d+(?:\.\d+)?)%$/;

/**
 * "22.3%" 같은 비율을 앞 값에서 새 값까지 0.5초 동안 굴려 보여 준다. 비율이 아닌 글자는 그대로.
 * 동작 줄이기를 켠 사람에게는 바로 새 값을 보여 준다.
 */
export function CountUp({ value }: { value: string }) {
  const match = PERCENT.exec(value);
  const target = match ? Number(match[1]) : null;
  const digits = match?.[1].split('.')[1]?.length ?? 0;
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    if (target === null) return;
    const start = from.current ?? 0;
    from.current = target;
    const still =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || start === target || typeof requestAnimationFrame !== 'function') {
      setShown(target);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 500);
      const eased = 1 - (1 - t) ** 3;
      setShown(start + (target - start) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  if (target === null || shown === null) return <>{value}</>;
  return <>{`${shown.toFixed(digits)}%`}</>;
}
