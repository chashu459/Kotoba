/**
 * Kotoba data model.
 *
 * Content is manually annotated for the MVP, but the shapes below are the
 * contract a real Japanese language pipeline would produce:
 *   - tokenization / readings  <- Sudachi or MeCab (morphological analysis)
 *   - dictionary entries       <- JMdict
 *   - chunk boundaries         <- bunsetsu segmentation from the analyzer
 * Swapping manual annotation for that pipeline means generating `Piece`
 * objects from it; the UI and learner-progress model do not change.
 */

export type CategoryId =
  | 'conversation'
  | 'slice-of-life'
  | 'mystery'
  | 'travel-culture'
  | 'articles';

export interface Category {
  id: CategoryId;
  label: string;
  labelJa: string;
}

/** One furigana segment: a base string and, for kanji, its reading. */
export interface RubyPart {
  base: string;
  reading?: string;
}

/**
 * A token as it appears in a sentence. Tokens concatenate (in order) to the
 * full sentence text. A token may link to a vocabulary entry; particles and
 * punctuation are plain tokens with no `vocabId`.
 */
export interface Token {
  /** Surface form exactly as printed, e.g. "行った". */
  surface: string;
  /** Full hiragana reading of the surface form, e.g. "いった". */
  reading?: string;
  /** Romaji for this token, e.g. "itta". */
  romaji?: string;
  /** Furigana segments; omit for kana-only tokens. */
  ruby?: RubyPart[];
  /** Links to a `VocabEntry.id` when this token is tappable vocabulary. */
  vocabId?: string;
  /**
   * What the word means *in this sentence*, when that differs from (or is
   * narrower than) the dictionary meaning. A word is not assumed to mean the
   * same thing in every context.
   */
  contextMeaning?: string;
}

export interface VocabExample {
  jp: string;
  en: string;
}

export interface VocabEntry {
  id: string;
  /** Dictionary headword as usually written, e.g. "行く". */
  word: string;
  reading: string;
  romaji: string;
  /** Core English meaning(s). */
  meaning: string;
  /** Dictionary form when the encountered form differs, e.g. 行った → 行く. */
  dictionaryForm?: string;
  partOfSpeech: string;
  /**
   * Set only for clear cases: 'slang' = casual/colloquial usage (spoken
   * intensifiers, abbreviations), 'expression' = multi-word set phrase
   * whose meaning isn't just the sum of its parts. Shown as a tag in the
   * word sheet and included in the wordlist export.
   */
  kind?: 'slang' | 'expression';
  /** Short, learner-friendly note on how the word is actually used. */
  usage: string;
  examples?: VocabExample[];
}

/** A meaningful grammatical/semantic chunk (bunsetsu-like), never arbitrary. */
export interface Chunk {
  jp: string;
  romaji: string;
  meaning: string;
}

export interface GrammarNote {
  pattern: string;
  explanation: string;
}

/**
 * A unique grammar point derived from the per-sentence GrammarNotes in
 * the content (see src/data/grammar.ts). `id` is the pattern itself —
 * patterns are the stable, human-meaningful key, and learner progress is
 * stored against them.
 */
export interface GrammarPoint {
  id: string;
  pattern: string;
  explanation: string;
  /** Casual/spoken register (contractions, spoken topic markers…). */
  casual?: boolean;
  examples: {
    pieceId: string;
    pieceTitle: string;
    sentenceId: string;
    sentence: string;
    translation: string;
  }[];
}

/**
 * Grammar knowledge, deliberately simpler than word familiarity: three
 * levels, no "encountered" — a pattern is either not marked yet, being
 * learned, familiar in reading, or mastered (could use it yourself).
 */
export type GrammarLevel = 'learning' | 'familiar' | 'mastered';

export const GRAMMAR_LEVELS: { id: GrammarLevel; label: string; hint: string }[] = [
  { id: 'learning', label: 'Learning', hint: 'Still need the note to parse it' },
  { id: 'familiar', label: 'Familiar', hint: 'Recognize it while reading' },
  { id: 'mastered', label: 'Mastered', hint: 'Could use it yourself' },
];

export interface GrammarProgress {
  level: GrammarLevel;
  updatedAt: number;
}

export interface Sentence {
  id: string;
  /** Speaker name as printed for conversations, e.g. "ゆい". */
  speaker?: string;
  /**
   * Character registry id (src/data/characters.ts) for who speaks this
   * line. Optional: when omitted, `speaker` is resolved through the
   * registry, and lines with no speaker are narration.
   */
  characterId?: string;
  tokens: Token[];
  /** Full-sentence romaji. */
  romaji: string;
  /** Natural English translation. */
  translation: string;
  chunks: Chunk[];
  grammar?: GrammarNote[];
}

/**
 * A character who can speak in pieces. Characters are recurring: the same
 * `id` reused in a later piece is the same person, and the learner's
 * configured Cast voice follows the id across stories.
 */
export interface Character {
  /** Stable id, e.g. "aoi". Never reuse an id for a different person. */
  id: string;
  /** Display name as printed, e.g. "葵" (or "語り手" for narration). */
  name: string;
  nameRomaji?: string;
  /** Short role description shown in the cast settings. */
  description: string;
  /** Personality traits, e.g. ["bright", "spontaneous"] — fits the default voice. */
  traits: string[];
  /** One-line personality summary; a writing/casting guide for future pieces. */
  personality: string;
  /** VOICEVOX voice id used in Cast mode unless the learner changes it. */
  defaultVoiceId: string;
  /** Printed `Sentence.speaker` labels that resolve to this character. */
  speakerLabels?: string[];
}

export interface Piece {
  id: string;
  title: string;
  titleRomaji: string;
  description: string;
  category: CategoryId;
  /** Rough level label shown in the library, e.g. "N4-ish". */
  level: string;
  estimatedMinutes: number;
  /** Series label for serialized stories, e.g. "連載 · 第1話". */
  series?: string;
  /**
   * This story's cast: character ids from the registry, in display order
   * (include "narrator" when the piece has narration). Declaring the cast
   * lets a recurring character belong to a story before they speak. When
   * omitted, the cast is derived from the sentences' speakers.
   */
  cast?: string[];
  sentences: Sentence[];
}

/* ---------------- Learner progress (persisted in localStorage) ---------------- */

/**
 * Reading familiarity — how well the learner recognizes the word *while
 * reading*. Deliberately not flashcard/SRS states; recall-and-use is a
 * separate skill this MVP does not track.
 */
export type Familiarity = 'encountered' | 'recognized' | 'familiar' | 'mastered';

export const FAMILIARITY_LEVELS: {
  id: Familiarity;
  label: string;
  hint: string;
  definition: string;
}[] = [
  {
    id: 'encountered',
    label: 'Encountered',
    hint: 'Context only — still guessing',
    definition:
      'Seen it, but the meaning only comes from context or guessing — or you don’t really know it yet.',
  },
  {
    id: 'recognized',
    label: 'Recognized',
    hint: 'Meaning yes, reading shaky',
    definition:
      'You know what it means when you see it, but the reading/pronunciation or recall is shaky.',
  },
  {
    id: 'familiar',
    label: 'Familiar',
    hint: 'Meaning + reading come quickly',
    definition:
      'Meaning and reading both come quickly, without needing the sentence to figure it out. Recognizing a compound as a whole word counts — this is per word, not per kanji. Furigana fades for Familiar words (toggle in reading controls).',
  },
  {
    id: 'mastered',
    label: 'Mastered',
    hint: 'Read & use it without thinking',
    definition:
      'You could read it aloud and use it yourself without thinking. Furigana fades for Mastered words too.',
  },
];

export interface WordEncounter {
  pieceId: string;
  sentenceId: string;
  /** The sentence text where the word was met, preserved as context. */
  context: string;
  at: number;
}

export interface WordProgress {
  level: Familiarity;
  encounters: WordEncounter[];
  lastSeenAt: number;
}

export interface PieceProgress {
  /** 0..1 furthest scroll progress through the piece. */
  progress: number;
  /** Scroll offset to restore when reopening. */
  scrollY: number;
  /** Index of the last sentence the learner interacted with / reached. */
  lastSentenceIndex: number;
  lastReadAt: number;
  /** Approximate seconds spent reading this piece. */
  seconds: number;
  completed: boolean;
}

export type AssistanceLevel = 'independent' | 'light' | 'guided';

export interface AssistanceSettings {
  level: AssistanceLevel;
  furigana: boolean;
  romaji: boolean;
  translation: boolean;
  chunked: boolean;
}

export interface LearnerState {
  version: 1;
  assistance: AssistanceSettings;
  /** Playback rate multiplier for TTS (1 = normal, 0.75 = slower). */
  speechRate: number;
  /**
   * Chosen Japanese TTS voice (SpeechSynthesisVoice.voiceURI). Undefined =
   * auto-pick the best-sounding Japanese voice on this device. Voice URIs
   * are device/browser-specific, so a saved choice that doesn't exist here
   * falls back to the auto-pick.
   */
  speechVoiceURI?: string;
  /**
   * Sentence/passage audio source: pre-generated VOICEVOX files (default)
   * or device text-to-speech. VOICEVOX falls back to device TTS per
   * sentence when a file is missing or fails.
   */
  audioSource?: 'voicevox' | 'device';
  /**
   * VOICEVOX selection: 'cast' (default — distinct voice per character,
   * calm narration voice) or a single voice id from VOICEVOX_VOICES.
   */
  voicevoxSelection?: string;
  /**
   * Learner-configured Cast voices: character id -> VOICEVOX voice id.
   * Stored per character (not per piece), so a recurring character keeps
   * their voice in every story. Missing entry = the character's default.
   */
  castVoices?: Record<string, string>;
  /**
   * Hide furigana for words marked Familiar/Mastered in Light/Guided, so
   * known words stop carrying training wheels. Default on (undefined =
   * on); tapping the word still shows its reading in the sheet.
   */
  hideFamiliarFurigana?: boolean;
  pieces: Record<string, PieceProgress>;
  words: Record<string, WordProgress>;
  /** Grammar progress keyed by pattern (GrammarPoint.id). Unmarked = absent. */
  grammar?: Record<string, GrammarProgress>;
  /** Most recently opened piece, for "continue reading". */
  lastPieceId?: string;
}

export const ASSISTANCE_PRESETS: Record<AssistanceLevel, Omit<AssistanceSettings, 'level'>> = {
  // Japanese only; help is one tap away but nothing is shown automatically.
  independent: { furigana: false, romaji: false, translation: false, chunked: false },
  // Furigana on kanji; translation and chunks on demand.
  light: { furigana: true, romaji: false, translation: false, chunked: false },
  // Romaji + translation visible, chunks one toggle away.
  guided: { furigana: true, romaji: true, translation: true, chunked: false },
};
