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
 *   VOICEVOX:玄野武宏(CV:ガロ) / VOICEVOX:雀松朱司 / VOICEVOX:雨晴はう /
 *   VOICEVOX:波音リツ / VOICEVOX:九州そら
 *
 * The second four （雀松朱司 adult male, 雨晴はう soft female, 波音リツ
 * strong/cool female, 九州そら gentle/warm female) were added as extra
 * selector options; cast defaults are unchanged. 東北きりたん was tried
 * and dropped (vibrato/static timbre); 波音リツ is generated extra-gentle
 * (intonationScale 0.65) for the same reason. All eight are
 * credit-only under the official VOICEVOX VVM terms (commercial and
 * non-commercial use allowed with credit, no prior confirmation).
 * 青山龍星 / もち子さん / 後鬼 were passed over: their terms require
 * prior confirmation for corporate-involved use.
 *
 * 四国めたん is the designated narrator voice (isNarrator): calm and
 * observant, she reads narration and articles by default. She remains
 * selectable for characters, but is labeled as the narration voice.
 *
 * 春日部つむぎ was sampled but is not included: her terms prohibit
 * secondary redistribution (二次配布) of generated audio, which is exactly
 * what committing MP3s to a public repo would be. 東北ずん子 (same
 * 東北ずん子プロジェクト terms as ずんだもん/四国めたん: credit = OK)
 * takes her slot in the cast. 九州そら speaks ~60% slower than the rest
 * of the cast at the same speedScale, so she carries a speedScale
 * override (1.35) to match the cast pace.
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
  /** Personality/vibe label, to help match a voice to a character. */
  vibe: string;
  /** The designated narration voice (calm, for narration/articles). */
  isNarrator?: boolean;
  /** Required credit line. */
  credit: string;
  /**
   * Per-voice generation speedScale override for voices that naturally
   * speak much faster/slower than the cast. Unset = script default (0.92);
   * all current voices measured within the existing pace range at 0.92.
   */
  speedScale?: number;
  /**
   * Per-voice generation intonationScale override. Unset = script default
   * (0.8, the "gentle" setting). 波音リツ uses 0.65 ("extra-gentle"): at
   * 0.8 her vibrato/static edge was too much.
   */
  intonationScale?: number;
}

export const VOICEVOX_VOICES: VoicevoxVoice[] = [
  {
    id: 'metan',
    name: '四国めたん',
    speakerId: 2,
    description: 'Calm female',
    vibe: 'Calm, observant — the narrator',
    isNarrator: true,
    credit: 'VOICEVOX:四国めたん',
  },
  {
    id: 'zundamon',
    name: 'ずんだもん',
    speakerId: 3,
    description: 'Bright female',
    vibe: 'Bright, energetic, cheerful',
    credit: 'VOICEVOX:ずんだもん',
  },
  {
    id: 'zunko',
    name: '東北ずん子',
    speakerId: 107,
    description: 'Warm female',
    vibe: 'Warm, composed, gentle',
    credit: 'VOICEVOX:東北ずん子',
  },
  {
    id: 'kurono',
    name: '玄野武宏',
    speakerId: 11,
    description: 'Male',
    vibe: 'Reserved, steady, understated',
    credit: 'VOICEVOX:玄野武宏(CV:ガロ)',
  },
  {
    id: 'suzumatsu',
    name: '雀松朱司',
    speakerId: 52,
    description: 'Adult male',
    vibe: 'Mature, grounded, dependable',
    credit: 'VOICEVOX:雀松朱司',
  },
  {
    id: 'hau',
    name: '雨晴はう',
    speakerId: 10,
    description: 'Soft female',
    vibe: 'Soft, gentle, soothing',
    credit: 'VOICEVOX:雨晴はう',
  },
  {
    id: 'ritsu',
    name: '波音リツ',
    speakerId: 9,
    description: 'Strong female',
    vibe: 'Strong, cool, confident',
    credit: 'VOICEVOX:波音リツ',
    intonationScale: 0.65,
  },
  {
    id: 'sora',
    name: '九州そら',
    speakerId: 16,
    description: 'Gentle female',
    vibe: 'Gentle, warm, soothing',
    credit: 'VOICEVOX:九州そら',
    speedScale: 1.35,
  },
];

/** The designated narrator voice: narration/articles default to her.
 * Still selectable for a character, but presented as the narration voice,
 * distinct from the character voices. */
export const NARRATOR_VOICE_ID =
  VOICEVOX_VOICES.find((v) => v.isNarrator)?.id ?? 'metan';

/** Sentence whose pre-generated file previews a single voice. */
export const VOICEVOX_PREVIEW_SENTENCE_ID = 'wm-3';

/** Two dialogue lines (ゆい → れん) that preview Cast mode as a conversation. */
export const CAST_PREVIEW_SENTENCE_IDS = ['wm-1', 'wm-2'];
