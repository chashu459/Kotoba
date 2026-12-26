/**
 * VOICEVOX voices pre-generated for Kotoba. Which character speaks with
 * which voice (the cast, and the learner's per-character configuration)
 * lives in src/data/characters.ts.
 *
 * This module is pure data (no browser APIs) so both the app and
 * scripts/generate-audio.mjs can import it.
 *
 * Credits (required by the VOICEVOX / voice-library terms; shown in the
 * voice sheet footer and the README):
 *   VOICEVOX:四国めたん / VOICEVOX:ずんだもん / VOICEVOX:東北ずん子 /
 *   VOICEVOX:玄野武宏(CV:ガロ)
 *
 * 春日部つむぎ was sampled but is not included: her terms prohibit
 * secondary redistribution (二次配布) of generated audio, which is exactly
 * what committing MP3s to a public repo would be. 東北ずん子 (same
 * 東北ずん子プロジェクト terms as ずんだもん/四国めたん: credit = OK)
 * takes her slot in the cast. (九州そら was tried first but speaks ~60%
 * slower than the rest of the cast at the same speedScale.)
 */

export interface VoicevoxVoice {
  /** Directory name under public/audio/. */
  id: string;
  /** Character name, e.g. 四国めたん. */
  name: string;
  /** VOICEVOX ENGINE speaker/style id (ノーマル style). */
  speakerId: number;
  /** Short learner-facing description of the voice. */
  description: string;
  /** Required credit line. */
  credit: string;
}

export const VOICEVOX_VOICES: VoicevoxVoice[] = [
  {
    id: 'metan',
    name: '四国めたん',
    speakerId: 2,
    description: 'Calm female',
    credit: 'VOICEVOX:四国めたん',
  },
  {
    id: 'zundamon',
    name: 'ずんだもん',
    speakerId: 3,
    description: 'Bright female',
    credit: 'VOICEVOX:ずんだもん',
  },
  {
    id: 'zunko',
    name: '東北ずん子',
    speakerId: 107,
    description: 'Warm female',
    credit: 'VOICEVOX:東北ずん子',
  },
  {
    id: 'kurono',
    name: '玄野武宏',
    speakerId: 11,
    description: 'Male',
    credit: 'VOICEVOX:玄野武宏(CV:ガロ)',
  },
];

/** Sentence whose pre-generated file previews a single voice. */
export const VOICEVOX_PREVIEW_SENTENCE_ID = 'wm-3';

/** Two dialogue lines (ゆい → れん) that preview Cast mode as a conversation. */
export const CAST_PREVIEW_SENTENCE_IDS = ['wm-1', 'wm-2'];
