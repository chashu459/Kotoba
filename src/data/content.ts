import type { Category, Piece } from '../types';
import { conversation } from './pieces/weekend-movie.ts';
import { mystery } from './pieces/konbini.ts';
import { article } from './pieces/forgetting.ts';
import { travel } from './pieces/kyoto-cafe.ts';
import { christmas } from './pieces/christmas-morning.ts';
import { dayAfterChristmas } from './pieces/christmas-next-day.ts';

export { VOCAB, sentenceText } from './vocab.ts';

export const CATEGORIES: Category[] = [
  { id: 'conversation', label: 'Everyday conversations', labelJa: '会話' },
  { id: 'slice-of-life', label: 'Slice of life', labelJa: '日常' },
  { id: 'mystery', label: 'Mystery & suspense', labelJa: 'ミステリー' },
  { id: 'travel-culture', label: 'Travel & culture', labelJa: '旅と文化' },
  { id: 'articles', label: 'Interesting articles', labelJa: '読みもの' },
];

/**
 * Library order, newest first. Each piece lives in its own file under
 * pieces/; the shared vocabulary dictionary and authoring helpers
 * (V/w/p/c/g/s) live in vocab.ts. To add a piece: create
 * pieces/<slug>.ts exporting a Piece, add any new vocabulary entries to
 * vocab.ts, then import it here and add it to PIECES.
 */
export const PIECES: Piece[] = [dayAfterChristmas, christmas, conversation, mystery, article, travel];

export function pieceVocabIds(piece: Piece): string[] {
  const ids = new Set<string>();
  for (const sentence of piece.sentences) {
    for (const token of sentence.tokens) {
      if (token.vocabId) ids.add(token.vocabId);
    }
  }
  return [...ids];
}
