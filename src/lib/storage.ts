import type { LearnerState } from '../types';
import { ASSISTANCE_PRESETS } from '../types';

const KEY = 'kotoba-learner-v1';

export const defaultState: LearnerState = {
  version: 1,
  assistance: { level: 'light', ...ASSISTANCE_PRESETS.light },
  speechRate: 0.85,
  audioSource: 'voicevox',
  voicevoxSelection: 'cast',
  castVoices: {},
  hideFamiliarFurigana: true,
  pieces: {},
  words: {},
  grammar: {},
};

export function loadState(): LearnerState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<LearnerState>;
    if (parsed.version !== 1) return defaultState;
    return {
      ...defaultState,
      ...parsed,
      assistance: { ...defaultState.assistance, ...(parsed.assistance ?? {}) },
      pieces: parsed.pieces ?? {},
      words: parsed.words ?? {},
      grammar: parsed.grammar ?? {},
      castVoices: parsed.castVoices ?? {},
    };
  } catch {
    return defaultState;
  }
}

export function saveState(state: LearnerState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full/blocked: reading still works, progress just won't persist.
  }
}

export function formatMinutes(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
