import type { Familiarity, GrammarLevel, LearnerState } from '../types';
import { PIECES, VOCAB } from '../data/content';
import { GRAMMAR_POINTS } from '../data/grammar';

/**
 * Wordlist export, designed to be handed to an AI (e.g. Muse) to
 * generate new reading content calibrated to what the learner knows:
 * words grouped by familiarity, grammar by level, slang/expressions
 * flagged. JSON for attaching as a file, markdown for pasting into chat.
 */

export interface ExportedWord {
  word: string;
  reading: string;
  romaji: string;
  meaning: string;
  partOfSpeech: string;
  kind?: 'slang' | 'expression';
  familiarity: Familiarity;
  encounters: number;
  firstSeen?: string;
  lastSeen?: string;
  exampleSentence?: string;
}

export interface ExportedGrammar {
  pattern: string;
  explanation: string;
  casual?: boolean;
  /** 'unmarked' = in the app's content but learner hasn't rated it. */
  level: GrammarLevel | 'unmarked';
  /** Appears in a piece the learner has started reading. */
  seenInReadPiece: boolean;
  example: string;
  exampleTranslation: string;
}

export interface KotobaExport {
  exportedAt: string;
  app: 'kotoba';
  version: 1;
  summary: {
    totalWords: number;
    byFamiliarity: Record<Familiarity, number>;
    totalGrammarPoints: number;
    grammarByLevel: Record<GrammarLevel | 'unmarked', number>;
    readingTimeSeconds: number;
    piecesFinished: number;
    piecesStarted: { title: string; progress: number; completed: boolean }[];
  };
  words: ExportedWord[];
  grammar: ExportedGrammar[];
}

const FAMILIARITY_ORDER: Familiarity[] = ['mastered', 'familiar', 'recognized', 'encountered'];
const GRAMMAR_ORDER: (GrammarLevel | 'unmarked')[] = [
  'mastered',
  'familiar',
  'learning',
  'unmarked',
];

export function buildExport(state: LearnerState): KotobaExport {
  const words: ExportedWord[] = Object.entries(state.words)
    .filter(([id]) => VOCAB[id])
    .map(([id, progress]) => {
      const entry = VOCAB[id];
      const times = progress.encounters.map((e) => e.at);
      const last = progress.encounters[progress.encounters.length - 1];
      return {
        word: entry.word,
        reading: entry.reading,
        romaji: entry.romaji,
        meaning: entry.meaning,
        partOfSpeech: entry.partOfSpeech,
        kind: entry.kind,
        familiarity: progress.level,
        encounters: progress.encounters.length,
        firstSeen: times.length ? new Date(Math.min(...times)).toISOString() : undefined,
        lastSeen: progress.lastSeenAt
          ? new Date(progress.lastSeenAt).toISOString()
          : undefined,
        exampleSentence: last?.context,
      };
    })
    .sort(
      (a, b) =>
        FAMILIARITY_ORDER.indexOf(a.familiarity) -
          FAMILIARITY_ORDER.indexOf(b.familiarity) || b.encounters - a.encounters,
    );

  const byFamiliarity: Record<Familiarity, number> = {
    encountered: 0,
    recognized: 0,
    familiar: 0,
    mastered: 0,
  };
  for (const word of words) byFamiliarity[word.familiarity] += 1;

  const readPieceIds = new Set(
    Object.entries(state.pieces)
      .filter(([, p]) => p.progress > 0.01 || p.completed)
      .map(([id]) => id),
  );
  const grammar: ExportedGrammar[] = GRAMMAR_POINTS.map((point) => ({
    pattern: point.pattern,
    explanation: point.explanation,
    casual: point.casual,
    level: (state.grammar?.[point.id]?.level ?? 'unmarked') as GrammarLevel | 'unmarked',
    seenInReadPiece: point.examples.some((e) => readPieceIds.has(e.pieceId)),
    example: point.examples[0]?.sentence ?? '',
    exampleTranslation: point.examples[0]?.translation ?? '',
  })).sort(
    (a, b) => GRAMMAR_ORDER.indexOf(a.level) - GRAMMAR_ORDER.indexOf(b.level),
  );

  const grammarByLevel: Record<GrammarLevel | 'unmarked', number> = {
    learning: 0,
    familiar: 0,
    mastered: 0,
    unmarked: 0,
  };
  for (const point of grammar) grammarByLevel[point.level] += 1;

  const piecesStarted = PIECES.filter((p) => state.pieces[p.id]).map((p) => ({
    title: p.title,
    progress: Math.round((state.pieces[p.id]?.progress ?? 0) * 100) / 100,
    completed: state.pieces[p.id]?.completed ?? false,
  }));

  return {
    exportedAt: new Date().toISOString(),
    app: 'kotoba',
    version: 1,
    summary: {
      totalWords: words.length,
      byFamiliarity,
      totalGrammarPoints: grammar.length,
      grammarByLevel,
      readingTimeSeconds: Object.values(state.pieces).reduce((sum, p) => sum + p.seconds, 0),
      piecesFinished: piecesStarted.filter((p) => p.completed).length,
      piecesStarted,
    },
    words,
    grammar,
  };
}

export function exportToMarkdown(data: KotobaExport): string {
  const { summary } = data;
  const lines: string[] = [
    `# Kotoba wordlist (${data.exportedAt.slice(0, 10)})`,
    '',
    `${summary.totalWords} words met · ${summary.piecesFinished} pieces finished · ` +
      `grammar: ${summary.grammarByLevel.mastered} mastered, ${summary.grammarByLevel.familiar} familiar, ` +
      `${summary.grammarByLevel.learning} learning, ${summary.grammarByLevel.unmarked} unmarked`,
    '',
    'Familiarity = recognition while reading (judged by weaker of meaning/reading). ' +
      'Generate content mostly from Familiar/Mastered, recycle Recognized, introduce few Encountered/new.',
  ];

  for (const level of FAMILIARITY_ORDER) {
    const group = data.words.filter((w) => w.familiarity === level);
    lines.push('', `## Words — ${level} (${group.length})`, '');
    if (group.length === 0) lines.push('(none)');
    for (const w of group) {
      const tag = w.kind ? ` [${w.kind}]` : '';
      lines.push(`- ${w.word}（${w.reading}）= ${w.meaning}${tag}`);
    }
  }

  for (const level of GRAMMAR_ORDER) {
    const group = data.grammar.filter((g) => g.level === level);
    lines.push('', `## Grammar — ${level} (${group.length})`, '');
    if (group.length === 0) lines.push('(none)');
    if (level === 'unmarked') {
      // Compact: patterns only, these are "in the app, not yet rated".
      lines.push(group.map((g) => g.pattern).join('、'));
    } else {
      for (const g of group) {
        lines.push(`- ${g.pattern}${g.casual ? ' [casual]' : ''} — ${g.explanation}`);
      }
    }
  }

  return lines.join('\n');
}

export function downloadExport(data: KotobaExport): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kotoba-wordlist-${data.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the browser has had a chance to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Clipboard with a textarea fallback for older/mobile browsers. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
