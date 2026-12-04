import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Mode } from '@ecolephant/ai';
interface Preferences {
  mode: Mode;
  muted: boolean;
  cardOrder: string[];
  /** Turtle drawn over the user's own picture while a posture alert is on and the posture is still bad. */
  turtleFilter: boolean;
  setTurtleFilter: (value: boolean) => void;
  setMode: (mode: Mode) => void;
  setMuted: (value: boolean) => void;
  setCardOrder: (order: string[]) => void;
}
export const usePreferences = create<Preferences>()(
  persist(
    (set) => ({
      mode: 'combined',
      muted: false,
      cardOrder: ['valid', 'range', 'alerts'],
      turtleFilter: true,
      setTurtleFilter: (turtleFilter) => set({ turtleFilter }),
      setMode: (mode) => set({ mode }),
      setMuted: (muted) => set({ muted }),
      setCardOrder: (cardOrder) => set({ cardOrder }),
    }),
    { name: 'ecolephant-preferences-v1' },
  ),
);
