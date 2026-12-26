/**
 * Character registry: who speaks in Kotoba's pieces, and which VOICEVOX
 * voice each character uses by default in Cast mode.
 *
 * Characters are recurring by design. A character has a stable `id`; pieces
 * list the characters in their cast (`Piece.cast`) and sentences name their
 * speaker (the printed `speaker` label, or `characterId` directly). Reusing
 * the same character id in a later piece keeps the character's identity —
 * and the learner's configured voice for them, which is stored per
 * character id, not per piece.
 *
 * Each character also carries a personality (traits + one line) that fits
 * their default voice. It is a casting/writing guide: recurring characters
 * should stay in character in future pieces, and it helps the learner pick
 * a voice that suits who the character is. It does not rewrite existing
 * stories — dialogue stays as written until reviewed.
 *
 * Only characters who already exist in the current pieces are registered
 * here. Adding a character later is: add an entry below, include the id in
 * the new piece's `cast`, and tag that character's lines with their
 * `speaker` label (or `characterId`). No existing piece needs to change.
 *
 * This module is pure data/helpers (no browser APIs).
 */
import type { Character, Piece, Sentence } from '../types';
import { VOICEVOX_VOICES } from './voicevoxVoices';

export const NARRATOR_ID = 'narrator';

export const CHARACTERS: Character[] = [
  {
    id: NARRATOR_ID,
    name: '語り手',
    nameRomaji: 'Narration',
    description: 'Narration and articles — lines with no speaker',
    traits: ['calm', 'observant', 'dry warmth'],
    personality: 'A quiet observer who notices small details and lets scenes breathe — never in a hurry, never over-explaining.',
    defaultVoiceId: 'metan',
  },
  {
    id: 'yui',
    name: 'ゆい',
    nameRomaji: 'Yui',
    description: 'Friend making weekend plans in 週末、映画でもどう？',
    traits: ['bright', 'energetic', 'spontaneous'],
    personality: 'The friend who makes the plans: upbeat, quick to suggest something fun, and hard to say no to.',
    defaultVoiceId: 'zundamon',
    speakerLabels: ['ゆい'],
  },
  {
    id: 'ren',
    name: 'れん',
    nameRomaji: 'Ren',
    description: 'Yui’s friend in 週末、映画でもどう？',
    traits: ['easygoing', 'dry', 'unhurried'],
    personality: 'Easygoing and a little dry — goes along with Yui’s energy, answers in fewer words, lands the quiet joke.',
    defaultVoiceId: 'kurono',
    speakerLabels: ['れん'],
  },
  {
    id: 'aoi',
    name: '葵',
    nameRomaji: 'Aoi',
    description: 'Night-shift clerk in 午前二時のコンビニ',
    traits: ['composed', 'observant', 'night owl'],
    personality: 'Composed and watchful on the night shift; she notices patterns in people long before she says anything about them.',
    defaultVoiceId: 'hau',
    speakerLabels: ['葵'],
  },
  {
    id: 'konbini-man',
    name: '男',
    nameRomaji: 'The man',
    description: 'The 2 a.m. regular in 午前二時のコンビニ',
    traits: ['reserved', 'quiet', 'routine-bound'],
    personality: 'Reserved and routine-bound: same time, same pudding, few words — what he doesn’t say carries the weight.',
    defaultVoiceId: 'kurono',
    speakerLabels: ['男'],
  },
  {
    id: 'cafe-owner',
    name: '店主',
    nameRomaji: 'Café owner',
    description: 'Owner of the café in 路地の奥の喫茶店',
    traits: ['warm', 'unhurried', 'welcoming'],
    personality: 'Warm and unhurried, the kind of owner who remembers your order and makes a small room feel like yours.',
    defaultVoiceId: 'suzumatsu',
    speakerLabels: ['店主'],
  },
];

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const BY_SPEAKER_LABEL = new Map<string, Character>();
for (const character of CHARACTERS) {
  BY_SPEAKER_LABEL.set(character.name, character);
  for (const label of character.speakerLabels ?? []) {
    BY_SPEAKER_LABEL.set(label, character);
  }
}

export function characterById(id: string): Character | undefined {
  return BY_ID.get(id);
}

/**
 * Which character speaks a sentence. Explicit `characterId` wins; otherwise
 * the printed `speaker` label is resolved through the registry; lines with
 * no (or an unknown) speaker are narration.
 */
export function characterForSentence(sentence: Sentence): Character {
  if (sentence.characterId && BY_ID.has(sentence.characterId)) {
    return BY_ID.get(sentence.characterId) as Character;
  }
  if (sentence.speaker) {
    const character = BY_SPEAKER_LABEL.get(sentence.speaker);
    if (character) return character;
  }
  return BY_ID.get(NARRATOR_ID) as Character;
}

/**
 * A piece's cast, in declared order. Pieces declare `cast` explicitly so a
 * recurring character can be part of a story's cast before they speak; if a
 * piece doesn't declare one, the cast is derived from its sentences
 * (narrator first when there is narration, then speakers in first-appearance
 * order). Unknown ids are ignored.
 */
export function castForPiece(piece: Piece): Character[] {
  if (piece.cast && piece.cast.length > 0) {
    return piece.cast
      .map((id) => BY_ID.get(id))
      .filter((c): c is Character => c !== undefined);
  }
  const seen = new Set<string>();
  const cast: Character[] = [];
  let hasNarration = false;
  for (const sentence of piece.sentences) {
    const character = characterForSentence(sentence);
    if (character.id === NARRATOR_ID) {
      hasNarration = true;
    } else if (!seen.has(character.id)) {
      seen.add(character.id);
      cast.push(character);
    }
  }
  if (hasNarration) cast.unshift(BY_ID.get(NARRATOR_ID) as Character);
  return cast;
}

/** Learner-configured cast voices: character id -> VOICEVOX voice id. */
export type CastVoiceOverrides = Record<string, string>;

/**
 * The VOICEVOX voice a character speaks with: the learner's configured
 * override when it names a real voice, otherwise the character's default.
 */
export function voiceIdForCharacter(
  character: Character,
  overrides?: CastVoiceOverrides,
): string {
  const override = overrides?.[character.id];
  if (override && VOICEVOX_VOICES.some((v) => v.id === override)) return override;
  return character.defaultVoiceId;
}
