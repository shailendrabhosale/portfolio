/** Visitor's motion choice: an explicit toggle wins, otherwise the OS setting decides. */
export type MotionState = 'on' | 'off';
const KEY = 'motion';

export function resolveMotion(stored: string | null, osReduced: boolean): MotionState {
  if (stored === 'on' || stored === 'off') return stored;
  return osReduced ? 'off' : 'on';
}

/** Storage can throw (blocked cookies, private mode); the choice then lasts for this page view only. */
export function readStored(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export function store(state: MotionState): void {
  try { localStorage.setItem(KEY, state); } catch { /* not persisted */ }
}
