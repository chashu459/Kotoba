import type { GrammarPoint } from '../types';
import { PIECES, sentenceText } from './content';

/**
 * Grammar registry, derived from the per-sentence grammar notes in the
 * content rather than authored separately: notes sharing a pattern are
 * the same point, their explanations are merged, and every sentence the
 * pattern appears in becomes an example. Adding a grammar note to a
 * sentence automatically adds/extends a point here — no second list to
 * keep in sync, and story text is never rewritten for tracking's sake.
 */

/** Patterns that are casual/spoken register — the grammar-side slang. */
const CASUAL_PATTERNS = new Set([
  '〜って', // spoken topic marker
  '〜んだけど', // spoken background-setting
  '〜ちゃった', // contraction of 〜てしまった
  '〜かも', // short for かもしれない
  '〜けど', // trailing-off softener
  '〜たいな', // thinking-aloud wish
]);

function deriveGrammarPoints(): GrammarPoint[] {
  const byPattern = new Map<string, GrammarPoint>();
  for (const piece of PIECES) {
    for (const sentence of piece.sentences) {
      for (const note of sentence.grammar ?? []) {
        let point = byPattern.get(note.pattern);
        if (!point) {
          point = {
            id: note.pattern,
            pattern: note.pattern,
            explanation: note.explanation,
            casual: CASUAL_PATTERNS.has(note.pattern) || undefined,
            examples: [],
          };
          byPattern.set(note.pattern, point);
        } else if (!point.explanation.includes(note.explanation)) {
          // Same pattern, different angle in another piece — keep both.
          point.explanation = `${point.explanation} ${note.explanation}`;
        }
        point.examples.push({
          pieceId: piece.id,
          pieceTitle: piece.title,
          sentenceId: sentence.id,
          sentence: sentenceText(sentence),
          translation: sentence.translation,
        });
      }
    }
  }
  return [...byPattern.values()];
}

export const GRAMMAR_POINTS: GrammarPoint[] = deriveGrammarPoints();

export const GRAMMAR_BY_ID: Record<string, GrammarPoint> = Object.fromEntries(
  GRAMMAR_POINTS.map((point) => [point.id, point]),
);
