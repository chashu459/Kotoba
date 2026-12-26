import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AssistanceLevel,
  Character,
  Chunk,
  Familiarity,
  GrammarLevel,
  LearnerState,
  Piece,
  Sentence,
  Token,
  VocabEntry,
  WordEncounter,
} from './types';
import { ASSISTANCE_PRESETS, FAMILIARITY_LEVELS, GRAMMAR_LEVELS } from './types';
import { CATEGORIES, PIECES, VOCAB, pieceVocabIds, sentenceText } from './data/content';
import { GRAMMAR_POINTS } from './data/grammar';
import { buildExport, copyText, downloadExport, exportToMarkdown } from './lib/export';
import { formatMinutes, loadState, saveState } from './lib/storage';
import {
  VOICE_PREVIEW_TEXT,
  resolveVoice,
  speak,
  stopSpeaking,
  subscribeVoices,
  ttsSupported,
} from './lib/tts';
import {
  DEFAULT_AUDIO_SOURCE,
  DEFAULT_VOICEVOX_SELECTION,
  playAudioFile,
  playSentenceAudio,
  preloadSentenceAudio,
  voiceIdForSentence,
  type AudioSource,
  type PlaybackController,
} from './lib/audio';
import {
  CAST_PREVIEW_SENTENCE_IDS,
  VOICEVOX_PREVIEW_SENTENCE_ID,
  VOICEVOX_VOICES,
} from './data/voicevoxVoices';
import {
  CHARACTERS,
  castForPiece,
  characterForSentence,
  voiceIdForCharacter,
  type CastVoiceOverrides,
} from './data/characters';

const audioSourceOf = (state: LearnerState): AudioSource =>
  state.audioSource ?? DEFAULT_AUDIO_SOURCE;
const voicevoxSelectionOf = (state: LearnerState): string =>
  state.voicevoxSelection ?? DEFAULT_VOICEVOX_SELECTION;
const castVoicesOf = (state: LearnerState): CastVoiceOverrides => state.castVoices ?? {};

/** Japanese voices on this device, best first; updates as voices load. */
function useJapaneseVoices(): { voices: SpeechSynthesisVoice[]; loaded: boolean } {
  const [result, setResult] = useState<{ voices: SpeechSynthesisVoice[]; loaded: boolean }>({
    voices: [],
    loaded: false,
  });
  useEffect(
    () =>
      subscribeVoices((voices, loaded) =>
        setResult((prev) =>
          prev.loaded === loaded &&
          prev.voices.length === voices.length &&
          prev.voices.every((v, i) => v.voiceURI === voices[i].voiceURI)
            ? prev
            : { voices, loaded },
        ),
      ),
    [],
  );
  return result;
}

type View = { kind: 'library' } | { kind: 'reader'; pieceId: string } | { kind: 'words' };

type Sheet =
  | {
      type: 'word';
      vocabId: string;
      surface?: string;
      contextMeaning?: string;
      contextSentence?: string;
    }
  | { type: 'sentence'; piece: Piece; sentence: Sentence; index: number }
  | { type: 'voice' }
  | null;

function viewFromHash(): View {
  const hash = window.location.hash;
  const match = hash.match(/^#\/read\/(.+)$/);
  if (match && PIECES.some((p) => p.id === match[1])) return { kind: 'reader', pieceId: match[1] };
  if (hash === '#/words') return { kind: 'words' };
  return { kind: 'library' };
}

function hashForView(view: View): string {
  if (view.kind === 'reader') return `#/read/${view.pieceId}`;
  if (view.kind === 'words') return '#/words';
  return '#/';
}

/** Tap that does not fire while scrolling: small movement, short duration. */
function useTap(onTap: () => void) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const moved = Math.hypot(e.clientX - s.x, e.clientY - s.y);
      if (moved < 12 && Date.now() - s.t < 600) {
        e.stopPropagation();
        onTap();
      }
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onTap();
      }
    },
  };
}

function RubyToken({ token, furigana }: { token: Token; furigana: boolean }) {
  if (!furigana || !token.ruby) return <>{token.surface}</>;
  return (
    <>
      {token.ruby.map((part, i) =>
        part.reading ? (
          <ruby key={i}>
            {part.base}
            <rt>{part.reading}</rt>
          </ruby>
        ) : (
          <span key={i}>{part.base}</span>
        ),
      )}
    </>
  );
}

function WordToken({
  token,
  furigana,
  level,
  onTap,
}: {
  token: Token;
  furigana: boolean;
  level?: Familiarity;
  onTap: () => void;
}) {
  const tap = useTap(onTap);
  return (
    <span
      className={`token token-word${level ? ` fam-${level}` : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`${token.surface} — word details`}
      {...tap}
    >
      <RubyToken token={token} furigana={furigana} />
    </span>
  );
}

export default function App() {
  const [state, setState] = useState<LearnerState>(loadState);
  const [view, setView] = useState<View>(viewFromHash);
  const [sheet, setSheet] = useState<Sheet>(null);

  const update = useCallback((fn: (prev: LearnerState) => LearnerState) => {
    setState((prev) => {
      const next = fn(prev);
      saveState(next);
      return next;
    });
  }, []);

  const navigate = useCallback((next: View) => {
    stopSpeaking();
    setSheet(null);
    setView(next);
    const hash = hashForView(next);
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    if (next.kind !== 'reader') window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => {
      stopSpeaking();
      setSheet(null);
      setView(viewFromHash());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.body.style.overflow = sheet ? 'hidden' : '';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheet(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [sheet]);

  const openPiece = useCallback(
    (pieceId: string) => {
      update((prev) => ({
        ...prev,
        lastPieceId: pieceId,
        pieces: {
          ...prev.pieces,
          [pieceId]: {
            ...(prev.pieces[pieceId] ?? {
              progress: 0,
              scrollY: 0,
              lastSentenceIndex: 0,
              seconds: 0,
              completed: false,
            }),
            lastReadAt: Date.now(),
          },
        },
      }));
      navigate({ kind: 'reader', pieceId });
    },
    [navigate, update],
  );

  const recordEncounter = useCallback(
    (vocabId: string, piece: Piece, sentence: Sentence) => {
      update((prev) => {
        const existing = prev.words[vocabId];
        const context = sentenceText(sentence);
        const already = existing?.encounters.some(
          (e) => e.pieceId === piece.id && e.sentenceId === sentence.id,
        );
        const encounters = already
          ? (existing?.encounters ?? [])
          : [
              ...(existing?.encounters ?? []),
              { pieceId: piece.id, sentenceId: sentence.id, context, at: Date.now() },
            ].slice(-20);
        return {
          ...prev,
          words: {
            ...prev.words,
            [vocabId]: {
              level: existing?.level ?? 'encountered',
              encounters,
              lastSeenAt: Date.now(),
            },
          },
        };
      });
    },
    [update],
  );

  const openWord = useCallback(
    (vocabId: string, piece?: Piece, sentence?: Sentence, token?: Token) => {
      if (piece && sentence) recordEncounter(vocabId, piece, sentence);
      setSheet({
        type: 'word',
        vocabId,
        surface: token?.surface,
        contextMeaning: token?.contextMeaning,
        contextSentence: sentence ? sentenceText(sentence) : undefined,
      });
    },
    [recordEncounter],
  );

  const setFamiliarity = useCallback(
    (vocabId: string, level: Familiarity) => {
      update((prev) => ({
        ...prev,
        words: {
          ...prev.words,
          [vocabId]: {
            ...(prev.words[vocabId] ?? { encounters: [], lastSeenAt: Date.now() }),
            level,
          },
        },
      }));
    },
    [update],
  );

  const setGrammarLevel = useCallback(
    (pattern: string, level: GrammarLevel) => {
      update((prev) => ({
        ...prev,
        grammar: {
          ...(prev.grammar ?? {}),
          [pattern]: { level, updatedAt: Date.now() },
        },
      }));
    },
    [update],
  );

  const setSpeechVoice = useCallback(
    (voiceURI: string | undefined) => {
      update((prev) => ({ ...prev, speechVoiceURI: voiceURI }));
    },
    [update],
  );

  const setAudioSource = useCallback(
    (audioSource: AudioSource) => {
      update((prev) => ({ ...prev, audioSource }));
    },
    [update],
  );

  const setVoicevoxSelection = useCallback(
    (voicevoxSelection: string) => {
      update((prev) => ({ ...prev, voicevoxSelection, audioSource: 'voicevox' }));
    },
    [update],
  );

  // Per-character Cast voice; stored by character id so a recurring
  // character keeps their voice in every story. Choosing the character's
  // default voice clears the override.
  const setCastVoice = useCallback(
    (character: Character, voiceId: string) => {
      update((prev) => {
        const castVoices = { ...(prev.castVoices ?? {}) };
        if (voiceId === character.defaultVoiceId) delete castVoices[character.id];
        else castVoices[character.id] = voiceId;
        return { ...prev, castVoices, audioSource: 'voicevox', voicevoxSelection: 'cast' };
      });
    },
    [update],
  );

  const resetCastVoices = useCallback(() => {
    update((prev) => ({ ...prev, castVoices: {} }));
  }, [update]);

  const currentPiece =
    view.kind === 'reader' ? PIECES.find((p) => p.id === view.pieceId) : undefined;

  return (
    <div className="app">
      {view.kind === 'library' && (
        <Library state={state} onOpen={openPiece} onWords={() => navigate({ kind: 'words' })} />
      )}
      {view.kind === 'words' && (
        <WordsView
          state={state}
          onBack={() => navigate({ kind: 'library' })}
          onOpenPiece={openPiece}
          onOpenWord={(vocabId) => openWord(vocabId)}
          onSetGrammarLevel={setGrammarLevel}
        />
      )}
      {view.kind === 'reader' && currentPiece && (
        <Reader
          key={currentPiece.id}
          piece={currentPiece}
          state={state}
          update={update}
          onBack={() => navigate({ kind: 'library' })}
          onWords={() => navigate({ kind: 'words' })}
          onOpenWord={openWord}
          onOpenSentence={(sentence, index) =>
            setSheet({ type: 'sentence', piece: currentPiece, sentence, index })
          }
          onOpenVoice={() => setSheet({ type: 'voice' })}
        />
      )}

      {sheet?.type === 'word' && (
        <WordSheet
          sheet={sheet}
          state={state}
          onClose={() => setSheet(null)}
          onSetFamiliarity={setFamiliarity}
        />
      )}
      {sheet?.type === 'sentence' && (
        <SentenceSheet
          sheet={sheet}
          state={state}
          onClose={() => setSheet(null)}
          onOpenWord={openWord}
          onSetGrammarLevel={setGrammarLevel}
        />
      )}
      {sheet?.type === 'voice' && (
        <VoiceSheet
          state={state}
          piece={currentPiece}
          onClose={() => {
            stopSpeaking();
            setSheet(null);
          }}
          onSelectVoice={setSpeechVoice}
          onSelectAudioSource={setAudioSource}
          onSelectVoicevox={setVoicevoxSelection}
          onSetCastVoice={setCastVoice}
          onResetCastVoices={resetCastVoices}
        />
      )}
    </div>
  );
}

/* ---------------- Library ---------------- */

function Library({
  state,
  onOpen,
  onWords,
}: {
  state: LearnerState;
  onOpen: (pieceId: string) => void;
  onWords: () => void;
}) {
  const [category, setCategory] = useState<string>('all');
  const lastPiece = state.lastPieceId
    ? PIECES.find((p) => p.id === state.lastPieceId)
    : undefined;
  const lastProgress = lastPiece ? state.pieces[lastPiece.id] : undefined;
  const wordCount = Object.keys(state.words).length;
  const visible =
    category === 'all' ? PIECES : PIECES.filter((p) => p.category === category);

  return (
    <main className="page library">
      <header className="hero">
        <div className="hero-top">
          <p className="brand">
            言葉 <span>Kotoba</span>
          </p>
          <button type="button" className="nav-button" onClick={onWords}>
            Words &amp; progress
            {wordCount > 0 && <span className="badge">{wordCount}</span>}
          </button>
        </div>
        <h1>Read Japanese you actually want to finish.</h1>
        <p className="hero-sub">
          Interesting stories, conversations, and articles — with furigana, romaji, and
          explanations one tap away, and assistance you can fade as reading gets easier.
          Ten quiet minutes is enough.
        </p>
      </header>

      {lastPiece && lastProgress && !lastProgress.completed && lastProgress.progress > 0.01 && (
        <button type="button" className="continue-card" onClick={() => onOpen(lastPiece.id)}>
          <span className="continue-label">Continue reading</span>
          <span className="continue-title">{lastPiece.title}</span>
          <span className="progress-track" aria-hidden="true">
            <span
              className="progress-fill"
              style={{ width: `${Math.round(lastProgress.progress * 100)}%` }}
            />
          </span>
          <span className="continue-meta">
            {Math.round(lastProgress.progress * 100)}% · {formatMinutes(lastProgress.seconds)} so
            far
          </span>
        </button>
      )}

      <nav className="category-chips" aria-label="Categories">
        <button
          type="button"
          className={category === 'all' ? 'chip active' : 'chip'}
          onClick={() => setCategory('all')}
        >
          All
        </button>
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={category === cat.id ? 'chip active' : 'chip'}
            onClick={() => setCategory(cat.id)}
          >
            {cat.labelJa} · {cat.label}
          </button>
        ))}
      </nav>

      <section className="piece-grid">
        {visible.map((piece) => {
          const progress = state.pieces[piece.id];
          const cat = CATEGORIES.find((c) => c.id === piece.category);
          return (
            <article key={piece.id} className="piece-card">
              <p className="piece-eyebrow">
                {cat?.labelJa} · {cat?.label}
                {piece.series ? ` · ${piece.series}` : ''}
              </p>
              <h2 className="piece-title">{piece.title}</h2>
              <p className="piece-romaji">{piece.titleRomaji}</p>
              <p className="piece-desc">{piece.description}</p>
              <p className="piece-meta">
                {piece.level} · ~{piece.estimatedMinutes} min · {piece.sentences.length} sentences
                · {pieceVocabIds(piece).length} tappable words
              </p>
              {progress && progress.progress > 0.01 && (
                <span className="progress-track" aria-hidden="true">
                  <span
                    className="progress-fill"
                    style={{ width: `${Math.round(progress.progress * 100)}%` }}
                  />
                </span>
              )}
              <button type="button" className="primary-button" onClick={() => onOpen(piece.id)}>
                {progress?.completed
                  ? 'Read again'
                  : progress && progress.progress > 0.01
                    ? `Continue · ${Math.round(progress.progress * 100)}%`
                    : 'Start reading'}
              </button>
            </article>
          );
        })}
        {visible.length === 0 && (
          <p className="empty-note">
            Nothing here yet — this category is waiting for its first piece. The library grows
            one good text at a time.
          </p>
        )}
      </section>

      <footer className="library-footer">
        <p>
          Assistance fades with you: <strong>Independent</strong> (Japanese only),{' '}
          <strong>Light</strong> (furigana), <strong>Guided</strong> (romaji + translation).
          Tap any underlined word, or a whole sentence, whenever you want help.
        </p>
      </footer>
    </main>
  );
}

/* ---------------- Reader ---------------- */

const ASSISTANCE_LABELS: { id: AssistanceLevel; label: string; ja: string }[] = [
  { id: 'independent', label: 'Independent', ja: '自力' },
  { id: 'light', label: 'Light', ja: '少し' },
  { id: 'guided', label: 'Guided', ja: 'ガイド' },
];

function Reader({
  piece,
  state,
  update,
  onBack,
  onWords,
  onOpenWord,
  onOpenSentence,
  onOpenVoice,
}: {
  piece: Piece;
  state: LearnerState;
  update: (fn: (prev: LearnerState) => LearnerState) => void;
  onBack: () => void;
  onWords: () => void;
  onOpenWord: (vocabId: string, piece: Piece, sentence: Sentence, token: Token) => void;
  onOpenSentence: (sentence: Sentence, index: number) => void;
  onOpenVoice: () => void;
}) {
  const settings = state.assistance;
  const [scrollProgress, setScrollProgress] = useState(
    () => state.pieces[piece.id]?.progress ?? 0,
  );
  const [dockVisible, setDockVisible] = useState(true);
  const [revealedTranslations, setRevealedTranslations] = useState<Set<string>>(new Set());
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const { voices, loaded: voicesLoaded } = useJapaneseVoices();
  const playToken = useRef(0);
  const controllerRef = useRef<PlaybackController | null>(null);
  const playingRef = useRef(false);
  useEffect(() => {
    playingRef.current = playingIndex !== null;
    if (playingIndex !== null) setDockVisible(true);
  }, [playingIndex]);
  const lastScrollY = useRef(0);
  const saveTimer = useRef<number | null>(null);

  const audioSource = audioSourceOf(state);
  const voicevoxSelection = voicevoxSelectionOf(state);
  const castVoices = castVoicesOf(state);
  // Read through a ref inside playback queues so changing a character's
  // voice takes effect on the next line, even mid-passage.
  const castVoicesRef = useRef(castVoices);
  castVoicesRef.current = castVoices;
  // VOICEVOX files need no device voice; device source does.
  const audioAvailable = audioSource === 'voicevox' || (ttsSupported() && voices.length > 0);

  // Restore reading position.
  useEffect(() => {
    const saved = state.pieces[piece.id]?.scrollY ?? 0;
    const raf = requestAnimationFrame(() => window.scrollTo({ top: saved }));
    lastScrollY.current = saved;
    return () => cancelAnimationFrame(raf);
    // Only on mount for this piece.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece.id]);

  // Track scroll progress + persist position (throttled); dock hides on scroll down.
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      setScrollProgress(progress);
      if (!playingRef.current && y > lastScrollY.current + 24 && y > 160) setDockVisible(false);
      if (y < lastScrollY.current - 8 || y < 160) setDockVisible(true);
      lastScrollY.current = y;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        update((prev) => {
          const existing = prev.pieces[piece.id];
          if (!existing) return prev;
          return {
            ...prev,
            pieces: {
              ...prev.pieces,
              [piece.id]: {
                ...existing,
                scrollY: y,
                progress: Math.max(existing.progress, progress),
                completed: existing.completed || progress > 0.92,
                lastReadAt: Date.now(),
              },
            },
          };
        });
      }, 350);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [piece.id, update]);

  // Approximate reading time while the reader is open and visible.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      update((prev) => {
        const existing = prev.pieces[piece.id];
        if (!existing) return prev;
        return {
          ...prev,
          pieces: {
            ...prev.pieces,
            [piece.id]: { ...existing, seconds: existing.seconds + 5 },
          },
        };
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [piece.id, update]);

  const stopPlayback = useCallback(() => {
    playToken.current += 1;
    controllerRef.current?.stop();
    controllerRef.current = null;
    stopSpeaking();
    setPlayingIndex(null);
    setPaused(false);
  }, []);

  useEffect(() => stopPlayback, [stopPlayback]);

  const playFrom = useCallback(
    (index: number) => {
      if (!audioAvailable) return;
      const token = ++playToken.current;
      controllerRef.current?.stop();
      stopSpeaking();
      setPaused(false);
      const speakAt = (i: number) => {
        if (playToken.current !== token) return;
        if (i >= piece.sentences.length) {
          controllerRef.current = null;
          setPlayingIndex(null);
          return;
        }
        setPlayingIndex(i);
        document
          .getElementById(`sentence-${piece.sentences[i].id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        controllerRef.current = playSentenceAudio(piece.sentences[i], {
          source: audioSource,
          voicevoxSelection,
          castVoices: castVoicesRef.current,
          rate: state.speechRate,
          deviceVoiceURI: state.speechVoiceURI,
          onEnd: () => speakAt(i + 1),
        });
        // Preload the next line while this one plays, so dialogue flows
        // line to line without a fetch gap between speakers.
        const next = piece.sentences[i + 1];
        if (next) preloadSentenceAudio(next, audioSource, voicevoxSelection, castVoicesRef.current);
      };
      speakAt(index);
    },
    [audioAvailable, audioSource, voicevoxSelection, piece, state.speechRate, state.speechVoiceURI],
  );

  const playSentence = useCallback(
    (sentence: Sentence, index: number) => {
      if (!audioAvailable) return;
      const token = ++playToken.current;
      controllerRef.current?.stop();
      stopSpeaking();
      setPaused(false);
      setPlayingIndex(index);
      controllerRef.current = playSentenceAudio(sentence, {
        source: audioSource,
        voicevoxSelection,
        castVoices: castVoicesRef.current,
        rate: state.speechRate,
        deviceVoiceURI: state.speechVoiceURI,
        onEnd: () => {
          if (playToken.current === token) {
            controllerRef.current = null;
            setPlayingIndex(null);
          }
        },
      });
    },
    [audioAvailable, audioSource, voicevoxSelection, state.speechRate, state.speechVoiceURI],
  );

  const setLevel = (level: AssistanceLevel) => {
    update((prev) => ({
      ...prev,
      assistance: { level, ...ASSISTANCE_PRESETS[level] },
    }));
  };

  const toggleSetting = (key: 'furigana' | 'romaji' | 'translation' | 'chunked') => {
    update((prev) => ({
      ...prev,
      assistance: { ...prev.assistance, [key]: !prev.assistance[key] },
    }));
  };

  const cycleRate = () => {
    const rates = [0.7, 0.85, 1];
    const next = rates[(rates.indexOf(state.speechRate) + 1) % rates.length] ?? 0.85;
    update((prev) => ({ ...prev, speechRate: next }));
  };

  const toggleInSet = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    key: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <main className="page reader">
      <header className="reader-header">
        <button type="button" className="icon-button" onClick={onBack} aria-label="Back to library">
          ←
        </button>
        <div className="reader-header-title">
          <p className="reader-title-ja">{piece.title}</p>
          <p className="reader-title-meta">
            {piece.series ? `${piece.series} · ` : ''}
            {Math.round(scrollProgress * 100)}% read
          </p>
        </div>
        <button type="button" className="icon-button wide" onClick={onWords}>
          Words
        </button>
        <span className="reader-progress" aria-hidden="true">
          <span style={{ width: `${scrollProgress * 100}%` }} />
        </span>
      </header>

      <article className="reading-column">
        <h1 className="reading-title">{piece.title}</h1>
        <p className="reading-subtitle">{piece.titleRomaji}</p>
        <p className="reading-intro">{piece.description}</p>
        <p className="reading-cast">
          登場人物 · Cast: {castForPiece(piece).map((c) => c.name).join(' · ')}
          <span className="reading-cast-hint"> — voices in 声 settings</span>
        </p>
        {audioSource === 'device' && ttsSupported() && voicesLoaded && voices.length === 0 && (
          <div className="audio-note">
            <p>
              No Japanese voice was found on this device, so device-voice playback is
              unavailable here. VOICEVOX voices in 声 Voice settings work without one.
            </p>
            <VoiceDownloadGuidance />
            <button type="button" className="audio-note-button" onClick={onOpenVoice}>
              声 Voice settings
            </button>
          </div>
        )}
        {audioSource === 'device' && !ttsSupported() && (
          <p className="audio-note">
            This browser does not support speech playback. VOICEVOX voices in 声 Voice
            settings still work; reading works fully without audio either way.
          </p>
        )}

        {piece.sentences.map((sentence, index) => {
          const showTranslation =
            settings.translation || revealedTranslations.has(sentence.id);
          return (
            <section
              key={sentence.id}
              id={`sentence-${sentence.id}`}
              className={`sentence-block${playingIndex === index ? ' playing' : ''}`}
            >
              {sentence.speaker && <p className="speaker">{sentence.speaker}</p>}
              {settings.chunked ? (
                <ChunkList chunks={sentence.chunks} showRomaji={settings.romaji} />
              ) : (
                <SentenceText
                  sentence={sentence}
                  furigana={settings.furigana}
                  hideFamiliarFurigana={state.hideFamiliarFurigana !== false}
                  state={state}
                  onOpenWord={(token) =>
                    token.vocabId && onOpenWord(token.vocabId, piece, sentence, token)
                  }
                  onOpenSentence={() => onOpenSentence(sentence, index)}
                />
              )}
              {settings.romaji && !settings.chunked && (
                <p className="sentence-romaji">{sentence.romaji}</p>
              )}
              {showTranslation && !settings.chunked && <p className="sentence-translation">{sentence.translation}</p>}
              <div className="sentence-actions">
                <ListenIconButton
                  label="Listen to this sentence"
                  disabled={!audioAvailable}
                  playing={playingIndex === index}
                  onClick={() => playSentence(sentence, index)}
                />
                {!settings.translation && !settings.chunked && (
                  <button
                    type="button"
                    className="sentence-action"
                    onClick={() => toggleInSet(setRevealedTranslations, sentence.id)}
                  >
                    {revealedTranslations.has(sentence.id) ? 'Hide translation' : '訳 Translation'}
                  </button>
                )}
                <button
                  type="button"
                  className="sentence-action"
                  onClick={() => onOpenSentence(sentence, index)}
                >
                  解説 Explain
                </button>
              </div>
            </section>
          );
        })}

        <footer className="reading-end">
          <p>— おわり —</p>
          <p className="reading-end-note">
            You met {pieceVocabIds(piece).length} tappable words in this piece. Words you tapped
            are waiting in Words &amp; progress, with the sentences you met them in.
          </p>
          <button type="button" className="primary-button" onClick={onWords}>
            See words &amp; progress
          </button>
          <button type="button" className="ghost-button" onClick={onBack}>
            Back to library
          </button>
        </footer>
      </article>

      {!dockVisible && (
        <button
          type="button"
          className="dock-handle"
          onClick={() => setDockVisible(true)}
          aria-label="Show reading controls"
        >
          読み方 · Controls
        </button>
      )}
      <div className={`dock${dockVisible ? '' : ' dock-hidden'}`}>
        <div className="segmented" role="group" aria-label="Assistance level">
          {ASSISTANCE_LABELS.map(({ id, label, ja }) => (
            <button
              key={id}
              type="button"
              className={settings.level === id ? 'segment active' : 'segment'}
              aria-pressed={settings.level === id}
              onClick={() => setLevel(id)}
            >
              <span className="segment-ja">{ja}</span>
              {label}
            </button>
          ))}
        </div>
        <div className="dock-row">
          <button
            type="button"
            className={settings.furigana ? 'dock-toggle active' : 'dock-toggle'}
            aria-pressed={settings.furigana}
            onClick={() => toggleSetting('furigana')}
          >
            ふりがな
          </button>
          <button
            type="button"
            className={state.hideFamiliarFurigana !== false ? 'dock-toggle active' : 'dock-toggle'}
            aria-pressed={state.hideFamiliarFurigana !== false}
            aria-label="Hide furigana for familiar words"
            title="Hide furigana for words marked Familiar or Mastered"
            onClick={() =>
              update((prev) => ({
                ...prev,
                hideFamiliarFurigana: prev.hideFamiliarFurigana === false,
              }))
            }
          >
            Familiar: no ふりがな
          </button>
          <button
            type="button"
            className={settings.romaji ? 'dock-toggle active' : 'dock-toggle'}
            aria-pressed={settings.romaji}
            onClick={() => toggleSetting('romaji')}
          >
            Romaji
          </button>
          <button
            type="button"
            className={settings.translation ? 'dock-toggle active' : 'dock-toggle'}
            aria-pressed={settings.translation}
            onClick={() => toggleSetting('translation')}
          >
            訳
          </button>
          <button
            type="button"
            className={settings.chunked ? 'dock-toggle active' : 'dock-toggle'}
            aria-pressed={settings.chunked}
            onClick={() => toggleSetting('chunked')}
          >
            Chunks
          </button>
          {playingIndex === null ? (
            <button
              type="button"
              className="dock-toggle play"
              disabled={!audioAvailable}
              aria-label="Play whole passage"
              title={audioAvailable ? 'Play whole passage' : 'No Japanese voice available'}
              onClick={() => playFrom(0)}
            >
              ▶
            </button>
          ) : (
            <>
              <button
                type="button"
                className="dock-toggle play"
                onClick={() => {
                  if (paused) {
                    controllerRef.current?.resume();
                    setPaused(false);
                  } else {
                    controllerRef.current?.pause();
                    setPaused(true);
                  }
                }}
              >
                {paused ? '▶ Resume' : '❚❚ Pause'}
              </button>
              <button type="button" className="dock-toggle" onClick={stopPlayback}>
                ■ Stop
              </button>
            </>
          )}
          <button
            type="button"
            className="dock-toggle"
            onClick={onOpenVoice}
            aria-label="Choose Japanese voice"
            title="Choose Japanese voice"
          >
            声
          </button>
          <button
            type="button"
            className="dock-toggle"
            onClick={cycleRate}
            aria-label="Playback speed"
            title="Playback speed"
          >
            {state.speechRate}×
          </button>
        </div>
      </div>
    </main>
  );
}

function SentenceText({
  sentence,
  furigana,
  hideFamiliarFurigana,
  state,
  onOpenWord,
  onOpenSentence,
}: {
  sentence: Sentence;
  furigana: boolean;
  /** Fade furigana on Familiar/Mastered words (training wheels off). */
  hideFamiliarFurigana: boolean;
  state: LearnerState;
  onOpenWord: (token: Token) => void;
  onOpenSentence: () => void;
}) {
  const tap = useTap(onOpenSentence);
  return (
    <p
      className="sentence-text"
      role="button"
      tabIndex={0}
      aria-label="Sentence — tap for explanation"
      {...tap}
    >
      {sentence.tokens.map((token, i) =>
        token.vocabId ? (
          <WordToken
            key={i}
            token={token}
            furigana={
              furigana &&
              !(
                hideFamiliarFurigana &&
                (state.words[token.vocabId]?.level === 'familiar' ||
                  state.words[token.vocabId]?.level === 'mastered')
              )
            }
            level={state.words[token.vocabId]?.level}
            onTap={() => onOpenWord(token)}
          />
        ) : (
          <span key={i} className="token">
            <RubyToken token={token} furigana={furigana} />
          </span>
        ),
      )}
    </p>
  );
}

/* ---------------- Bottom sheets ---------------- */

function SheetShell({
  title,
  onClose,
  header,
  headerActions,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Optional sticky header (e.g. the phrase in the sentence sheet). */
  header?: React.ReactNode;
  /** Optional icon buttons shown in line with the close button. */
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const closeButton = (
    <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
      ×
    </button>
  );
  const actions = (
    <div className="sheet-header-actions">
      {headerActions}
      {closeButton}
    </div>
  );
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {header ? (
          <div className="sheet-sticky-header">
            <div className="sheet-handle" aria-hidden="true" />
            {actions}
            {header}
          </div>
        ) : (
          <>
            <div className="sheet-handle" aria-hidden="true" />
            {actions}
          </>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/**
 * Interlinear chunk list: Japanese first, then romaji (when enabled) and the
 * English meaning directly beneath — always visible, no tap-to-reveal.
 * Shared by the reader's chunk mode and the sentence sheet.
 */
function ChunkList({ chunks, showRomaji }: { chunks: Chunk[]; showRomaji: boolean }) {
  return (
    <ol className="chunk-list" aria-label="Sentence in chunks">
      {chunks.map((chunk, i) => (
        <li key={i} className="chunk-item">
          <span className="chunk-jp" lang="ja">{chunk.jp}</span>
          <span className="chunk-meta">
            {showRomaji && <span className="chunk-romaji">{chunk.romaji}</span>}
            <span className="chunk-meaning">{chunk.meaning}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Icon-only speaker button, sized and shaped like the sheet close button. */
function ListenIconButton({
  label,
  disabled,
  playing,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  playing?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`sheet-icon-button listen-icon-button${playing ? ' playing' : ''}`}
      disabled={disabled}
      aria-label={label}
      title={disabled ? 'No Japanese voice available on this device' : label}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M11 5 6.5 9H3v6h3.5L11 19z" fill="currentColor" stroke="none" />
        <path d="M14.5 9.5a3.5 3.5 0 0 1 0 5" />
        <path d="M17 7a7 7 0 0 1 0 10" />
      </svg>
    </button>
  );
}

/**
 * Surface forms worth highlighting for a vocab entry, longest first:
 * the form as met in this sentence, dictionary form, the entry word,
 * common する conjugations, then the stem (見る → 見) as a fallback so
 * inflected occurrences in examples still get marked.
 */
function highlightCandidates(entry: VocabEntry, surface?: string): string[] {
  const forms: string[] = [];
  const add = (form?: string) => {
    if (form && !forms.includes(form)) forms.push(form);
  };
  add(surface);
  add(entry.dictionaryForm);
  add(entry.word);
  if (entry.word.endsWith('する')) {
    const base = entry.word.slice(0, -2);
    for (const ending of ['している', 'していた', 'しました', 'しない', 'しよう', 'した', 'して', 'します', 'する']) {
      add(base + ending);
    }
    add(base);
  } else if (
    entry.word.length > 1 &&
    /(verb|adjective)/.test(entry.partOfSpeech)
  ) {
    add(entry.word.slice(0, -1));
  }
  return forms.sort((a, b) => b.length - a.length);
}

/** Plain text with the longest matching candidate form highlighted. */
function HighlightedText({ text, candidates }: { text: string; candidates: string[] }) {
  const match = candidates.find((candidate) => candidate && text.includes(candidate));
  if (!match) return <>{text}</>;
  const parts = text.split(match);
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && <mark className="word-highlight">{match}</mark>}
        </span>
      ))}
    </>
  );
}

/**
 * Encounter sentence with the met word highlighted. Prefer the actual
 * annotated sentence so the exact token surface (e.g. 予約した for
 * 予約する) is marked; fall back to string matching for stale records.
 */
function EncounterContext({
  encounter,
  entry,
  candidates,
}: {
  encounter: WordEncounter;
  entry: VocabEntry;
  candidates: string[];
}) {
  const piece = PIECES.find((p) => p.id === encounter.pieceId);
  const sentence = piece?.sentences.find((s) => s.id === encounter.sentenceId);
  if (sentence && sentence.tokens.some((t) => t.vocabId === entry.id)) {
    return (
      <>
        {sentence.tokens.map((token, i) =>
          token.vocabId === entry.id ? (
            <mark key={i} className="word-highlight">
              {token.surface}
            </mark>
          ) : (
            <span key={i}>{token.surface}</span>
          ),
        )}
      </>
    );
  }
  return <HighlightedText text={encounter.context} candidates={candidates} />;
}

type UsagePart =
  | { kind: 'pattern'; pattern: string; gloss: string }
  | { kind: 'note'; text: string };

/**
 * Light presentation-only parse of usage text: segments of the form
 * "pattern = gloss" (separated by ';' or '. ') become pattern rows,
 * everything else stays as prose notes. Content is preserved verbatim.
 */
function parseUsage(usage: string): UsagePart[] {
  const parts: UsagePart[] = [];
  for (const rawSegment of usage.split(/(?<=[.;])\s+/)) {
    const segment = rawSegment.replace(/[.;]\s*$/, '').trim();
    if (!segment) continue;
    const eq = segment.indexOf(' = ');
    if (eq === -1) {
      parts.push({ kind: 'note', text: segment });
      continue;
    }
    let pattern = segment.slice(0, eq).trim();
    const gloss = segment.slice(eq + 3).trim();
    // "Softer than stating a fact: 〜気がする = …" — prose lead-in, then pattern.
    const colon = pattern.lastIndexOf(': ');
    if (colon !== -1) {
      const lead = pattern.slice(0, colon).trim();
      const rest = pattern.slice(colon + 2).trim();
      if (lead && lead !== 'Pattern' && /[〜\u3040-\u30ff\u4e00-\u9fff[]/.test(rest)) {
        parts.push({ kind: 'note', text: lead });
        pattern = rest;
      } else if (lead === 'Pattern') {
        pattern = rest;
      }
    }
    if (pattern.length > 64) {
      parts.push({ kind: 'note', text: segment });
    } else {
      parts.push({ kind: 'pattern', pattern, gloss });
    }
  }
  return parts;
}

function UsageText({ usage }: { usage: string }) {
  const parts = parseUsage(usage);
  if (!parts.some((part) => part.kind === 'pattern')) {
    return <p>{usage}</p>;
  }
  return (
    <div className="usage-list">
      {parts.map((part, i) =>
        part.kind === 'pattern' ? (
          <div key={i} className="usage-pattern-row">
            <span className="usage-pattern">{part.pattern}</span>
            <span className="usage-gloss">{part.gloss}</span>
          </div>
        ) : (
          <p key={i} className="usage-note">
            {part.text}
          </p>
        ),
      )}
    </div>
  );
}

function WordSheet({
  sheet,
  state,
  onClose,
  onSetFamiliarity,
}: {
  sheet: Extract<Sheet, { type: 'word' }>;
  state: LearnerState;
  onClose: () => void;
  onSetFamiliarity: (vocabId: string, level: Familiarity) => void;
}) {
  const entry = VOCAB[sheet.vocabId];
  const { voices } = useJapaneseVoices();
  const voiceReady = voices.length > 0;
  const [playing, setPlaying] = useState(false);
  if (!entry) return null;
  const progress = state.words[entry.id];
  const dictionaryForm = entry.dictionaryForm ?? entry.word;
  const showDictionaryForm = sheet.surface && sheet.surface !== dictionaryForm;
  const candidates = highlightCandidates(entry, sheet.surface);

  return (
    <SheetShell
      title={entry.word}
      onClose={onClose}
      headerActions={
        <ListenIconButton
          label="Listen"
          disabled={!ttsSupported() || !voiceReady}
          playing={playing}
          onClick={() =>
            speak(entry.word, {
              rate: state.speechRate,
              voiceURI: state.speechVoiceURI,
              onStart: () => setPlaying(true),
              onEnd: () => setPlaying(false),
            })
          }
        />
      }
      header={
        <div className="word-header">
          <div className="word-header-main">
            <p className="word-surface">{entry.word}</p>
            <p className="word-header-sub">
              <span className="word-reading">
                {entry.reading} · {entry.romaji}
              </span>
              <span className="word-header-sep" aria-hidden="true"> — </span>
              <span className="word-meaning">{entry.meaning}</span>
            </p>
          </div>
        </div>
      }
    >
      <p className="word-meta">
        <span className="meta-chip">{entry.partOfSpeech}</span>
        {entry.kind && <span className="meta-chip kind-chip">{entry.kind}</span>}
        {showDictionaryForm && (
          <span className="meta-chip">
            {sheet.surface} → dictionary form {dictionaryForm}
          </span>
        )}
      </p>

      {sheet.contextMeaning && (
        <div className="sheet-section highlight">
          <h3>In this sentence</h3>
          <p>{sheet.contextMeaning}</p>
          {sheet.contextSentence && (
            <p className="context-sentence">
              <HighlightedText text={sheet.contextSentence} candidates={candidates} />
            </p>
          )}
        </div>
      )}

      <div className="sheet-section">
        <h3>How it is used</h3>
        <UsageText usage={entry.usage} />
      </div>

      {entry.examples && entry.examples.length > 0 && (
        <div className="sheet-section">
          <h3>Example</h3>
          {entry.examples.map((example, i) => (
            <div key={i} className="example">
              <p className="example-jp">
                <HighlightedText text={example.jp} candidates={candidates} />
              </p>
              <p className="example-en">{example.en}</p>
            </div>
          ))}
        </div>
      )}

      <div className="sheet-section">
        <h3>How well do you recognize it while reading?</h3>
        <div className="familiarity-grid" role="group" aria-label="Word familiarity">
          {FAMILIARITY_LEVELS.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              className={`familiarity-option${progress?.level === id ? ' active' : ''}`}
              aria-pressed={progress?.level === id}
              onClick={() => onSetFamiliarity(entry.id, id)}
            >
              <span className="familiarity-label">{label}</span>
              <span className="familiarity-hint">{hint}</span>
            </button>
          ))}
        </div>
        <FamiliarityGuide />
      </div>

      {progress && progress.encounters.length > 0 && (
        <div className="sheet-section">
          <h3>Where you have met it</h3>
          <ul className="encounter-list">
            {[...progress.encounters].reverse().slice(0, 4).map((encounter, i) => {
              const piece = PIECES.find((p) => p.id === encounter.pieceId);
              return (
                <li key={i}>
                  <span className="encounter-context">
                    <EncounterContext
                      encounter={encounter}
                      entry={entry}
                      candidates={candidates}
                    />
                  </span>
                  {piece && <span className="encounter-piece">{piece.title}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </SheetShell>
  );
}

/** Learning / Familiar / Mastered selector for one grammar pattern. */
function GrammarLevelSelector({
  pattern,
  level,
  onSetGrammarLevel,
}: {
  pattern: string;
  level?: GrammarLevel;
  onSetGrammarLevel: (pattern: string, level: GrammarLevel) => void;
}) {
  return (
    <div className="grammar-levels" role="group" aria-label={`Grammar level for ${pattern}`}>
      {GRAMMAR_LEVELS.map(({ id, label, hint }) => (
        <button
          key={id}
          type="button"
          className={`grammar-level-option${level === id ? ' active' : ''}`}
          aria-pressed={level === id}
          title={hint}
          onClick={() => onSetGrammarLevel(pattern, id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function SentenceSheet({
  sheet,
  state,
  onClose,
  onOpenWord,
  onSetGrammarLevel,
}: {
  sheet: Extract<Sheet, { type: 'sentence' }>;
  state: LearnerState;
  onClose: () => void;
  onOpenWord: (vocabId: string, piece: Piece, sentence: Sentence, token: Token) => void;
  onSetGrammarLevel: (pattern: string, level: GrammarLevel) => void;
}) {
  const { piece, sentence } = sheet;
  const { voices } = useJapaneseVoices();
  const audioSource = audioSourceOf(state);
  const voiceReady = audioSource === 'voicevox' || voices.length > 0;
  const sheetController = useRef<PlaybackController | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => sheetController.current?.stop(), []);
  const vocabTokens = sentence.tokens.filter((t) => t.vocabId);

  return (
    <SheetShell
      title="Sentence explanation"
      onClose={onClose}
      headerActions={
        <ListenIconButton
          label="Listen to this sentence"
          disabled={!voiceReady}
          playing={playing}
          onClick={() => {
            sheetController.current?.stop();
            stopSpeaking();
            setPlaying(true);
            sheetController.current = playSentenceAudio(sentence, {
              source: audioSource,
              voicevoxSelection: voicevoxSelectionOf(state),
              castVoices: castVoicesOf(state),
              rate: state.speechRate,
              deviceVoiceURI: state.speechVoiceURI,
              onEnd: () => setPlaying(false),
            });
          }}
        />
      }
      header={
        <>
          <p className="sheet-eyebrow">Sentence {sheet.index + 1} · {piece.title}</p>
          <p className="sheet-sentence">
            {sentence.tokens.map((token, i) => (
              <span key={i}>
                <RubyToken token={token} furigana />
              </span>
            ))}
          </p>
        </>
      }
    >
      <p className="sentence-romaji">{sentence.romaji}</p>
      <p className="sheet-translation">{sentence.translation}</p>

      <div className="sheet-section">
        <h3>Chunk by chunk</h3>
        <ChunkList chunks={sentence.chunks} showRomaji />
      </div>

      {vocabTokens.length > 0 && (
        <div className="sheet-section">
          <h3>Vocabulary in this sentence</h3>
          <div className="vocab-chips">
            {vocabTokens.map((token, i) => {
              const entry = VOCAB[token.vocabId as string];
              if (!entry) return null;
              return (
                <button
                  key={i}
                  type="button"
                  className="vocab-chip"
                  onClick={() => onOpenWord(entry.id, piece, sentence, token)}
                >
                  <span className="vocab-chip-word">{token.surface}</span>
                  <span className="vocab-chip-meaning">
                    {token.contextMeaning ?? entry.meaning}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {sentence.grammar && sentence.grammar.length > 0 && (
        <div className="sheet-section">
          <h3>Grammar notes</h3>
          {sentence.grammar.map((note, i) => (
            <div key={i} className="grammar-note">
              <p className="grammar-pattern">{note.pattern}</p>
              <p>{note.explanation}</p>
              <GrammarLevelSelector
                pattern={note.pattern}
                level={state.grammar?.[note.pattern]?.level}
                onSetGrammarLevel={onSetGrammarLevel}
              />
            </div>
          ))}
        </div>
      )}
    </SheetShell>
  );
}

/* ---------------- Voice picker ---------------- */

/** Where to get a better Japanese voice than the compact OS default. */
function VoiceDownloadGuidance() {
  return (
    <p className="voice-guidance">
      Better voices are a free OS download — iPhone/iPad: Settings → Accessibility →
      Spoken Content → Voices → Japanese, and download Kyoko Enhanced or Otoya
      Enhanced (the non-Siri Enhanced/Premium voices); Mac: System Settings →
      Accessibility → Spoken Content → Manage Voices. Note: Siri voices are not
      exposed to web apps, so they won't appear here even after downloading —
      Enhanced/Premium Kyoko or Otoya are the ones browsers can use.
    </p>
  );
}

/** Raw browser-exposed Japanese voices, for debugging missing downloads. */
function DeviceVoiceDiagnostic({ voices }: { voices: SpeechSynthesisVoice[] }) {
  return (
    <details className="voice-diagnostic">
      <summary>
        Browser exposes {voices.length} Japanese voice{voices.length === 1 ? '' : 's'} (details)
      </summary>
      {voices.length === 0 ? (
        <p>None — getVoices() returned no ja-* voices.</p>
      ) : (
        <ul>
          {voices.map((voice) => (
            <li key={voice.voiceURI}>
              {voice.name} · {voice.lang} · {voice.localService ? 'local' : 'remote'} ·{' '}
              <code>{voice.voiceURI}</code>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function VoiceSheet({
  state,
  piece,
  onClose,
  onSelectVoice,
  onSelectAudioSource,
  onSelectVoicevox,
  onSetCastVoice,
  onResetCastVoices,
}: {
  state: LearnerState;
  /** Story being read; its cast is what Cast mode configures. */
  piece?: Piece;
  onClose: () => void;
  onSelectVoice: (voiceURI: string | undefined) => void;
  onSelectAudioSource: (source: AudioSource) => void;
  onSelectVoicevox: (selection: string) => void;
  onSetCastVoice: (character: Character, voiceId: string) => void;
  onResetCastVoices: () => void;
}) {
  const { voices, loaded } = useJapaneseVoices();
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [expandedCharacterId, setExpandedCharacterId] = useState<string | null>(null);
  const previewController = useRef<PlaybackController | null>(null);
  const selected = resolveVoice(state.speechVoiceURI, voices);
  const autoPick = voices[0];
  const source = audioSourceOf(state);
  const voicevoxSelection = voicevoxSelectionOf(state);
  const castVoices = castVoicesOf(state);
  const cast = piece ? castForPiece(piece) : CHARACTERS;
  const hasCastOverrides = Object.keys(castVoices).length > 0;

  useEffect(
    () => () => {
      previewController.current?.stop();
      stopSpeaking();
    },
    [],
  );

  const stopPreview = () => {
    previewController.current?.stop();
    previewController.current = null;
    stopSpeaking();
    setPreviewing(null);
  };

  const previewDevice = (voice: SpeechSynthesisVoice) => {
    stopPreview();
    setPreviewing(`device:${voice.voiceURI}`);
    speak(VOICE_PREVIEW_TEXT, {
      rate: state.speechRate,
      voice,
      onEnd: () =>
        setPreviewing((current) =>
          current === `device:${voice.voiceURI}` ? null : current,
        ),
    });
  };

  const previewVoicevox = (selection: string) => {
    stopPreview();
    setPreviewing(`voicevox:${selection}`);
    if (selection === 'cast') {
      // ゆい -> れん: hear the conversation, not just one voice. Uses the
      // learner's configured voices for those characters.
      const [first, second] = CAST_PREVIEW_SENTENCE_IDS;
      const firstSentence = { id: first, speaker: 'ゆい' } as Sentence;
      const secondSentence = { id: second, speaker: 'れん' } as Sentence;
      previewController.current = playAudioFile(
        voiceIdForSentence('cast', firstSentence, castVoices),
        first,
        state.speechRate,
        () => {
          previewController.current = playAudioFile(
            voiceIdForSentence('cast', secondSentence, castVoices),
            second,
            state.speechRate,
            () => setPreviewing(null),
          );
        },
      );
    } else {
      previewController.current = playAudioFile(
        selection,
        VOICEVOX_PREVIEW_SENTENCE_ID,
        state.speechRate,
        () => setPreviewing(null),
      );
    }
  };

  /** A line this character actually speaks (this story first), for previews. */
  const sampleSentenceIdFor = (character: Character): string => {
    const pools = piece ? [piece, ...PIECES.filter((p) => p.id !== piece.id)] : PIECES;
    for (const pool of pools) {
      const line = pool.sentences.find(
        (sentence) => characterForSentence(sentence).id === character.id,
      );
      if (line) return line.id;
    }
    return VOICEVOX_PREVIEW_SENTENCE_ID;
  };

  const previewCastVoice = (character: Character, voiceId: string) => {
    stopPreview();
    const key = `cast:${character.id}:${voiceId}`;
    setPreviewing(key);
    previewController.current = playAudioFile(
      voiceId,
      sampleSentenceIdFor(character),
      state.speechRate,
      () => setPreviewing((current) => (current === key ? null : current)),
    );
  };

  const voiceName = (voiceId: string) =>
    VOICEVOX_VOICES.find((v) => v.id === voiceId)?.name ?? voiceId;
  const castSummary = cast
    .map((character) => `${character.name} ${voiceName(voiceIdForCharacter(character, castVoices))}`)
    .join(' · ');

  return (
    <SheetShell title="Japanese voice" onClose={onClose}>
      <p className="sheet-eyebrow">声 · Audio</p>
      <h2 className="voice-sheet-title">Japanese voice</h2>

      <div className="segmented voice-source-toggle" role="group" aria-label="Audio source">
        <button
          type="button"
          className={source === 'voicevox' ? 'segment active' : 'segment'}
          aria-pressed={source === 'voicevox'}
          onClick={() => onSelectAudioSource('voicevox')}
        >
          VOICEVOX
        </button>
        <button
          type="button"
          className={source === 'device' ? 'segment active' : 'segment'}
          aria-pressed={source === 'device'}
          onClick={() => onSelectAudioSource('device')}
        >
          Device voices
        </button>
      </div>

      {source === 'voicevox' && (
        <>
          <p className="voice-hint">
            Pre-generated voices — same on every device, no download needed. Tap ▶ to
            preview, tap a row to use it. If a line has no recording, your device voice
            fills in automatically.
          </p>
          <div className="voice-list" role="radiogroup" aria-label="VOICEVOX voices">
            <div className={`voice-row${voicevoxSelection === 'cast' ? ' selected' : ''}`}>
              <button
                type="button"
                className="voice-select"
                role="radio"
                aria-checked={voicevoxSelection === 'cast'}
                onClick={() => onSelectVoicevox('cast')}
              >
                <span className="voice-name">
                  Cast — characters talk to each other
                  {voicevoxSelection === 'cast' && (
                    <span className="voice-check" aria-hidden="true"> ✓</span>
                  )}
                </span>
                <span className="voice-meta">{castSummary}</span>
              </button>
              <button
                type="button"
                className="voice-preview"
                aria-label="Preview Cast mode conversation"
                onClick={() => previewVoicevox('cast')}
              >
                {previewing === 'voicevox:cast' ? '♪' : '▶'}
              </button>
            </div>
          </div>

          {voicevoxSelection === 'cast' && (
            <section className="cast-config" aria-label="Cast voices">
              <h3 className="cast-config-title">
                登場人物 · Cast{piece ? ` — ${piece.title}` : ''}
              </h3>
              <p className="voice-hint">
                Tap a character to choose their voice. Choices are saved per character,
                so recurring characters keep their voice in other stories too.
              </p>
              <div className="voice-list">
                {cast.map((character) => {
                  const currentVoiceId = voiceIdForCharacter(character, castVoices);
                  const isCustom = castVoices[character.id] !== undefined;
                  const expanded = expandedCharacterId === character.id;
                  return (
                    <div
                      key={character.id}
                      className="cast-character"
                      data-character-id={character.id}
                    >
                      <button
                        type="button"
                        className="cast-character-row"
                        aria-expanded={expanded}
                        aria-label={`${character.name} voice: ${voiceName(currentVoiceId)}. Tap to change.`}
                        onClick={() =>
                          setExpandedCharacterId(expanded ? null : character.id)
                        }
                      >
                        <span className="cast-character-main">
                          <span className="voice-name">
                            {character.name}
                            {character.nameRomaji && (
                              <span className="cast-character-romaji">
                                {' '}
                                {character.nameRomaji}
                              </span>
                            )}
                          </span>
                          <span className="voice-meta">{character.description}</span>
                          <span className="cast-traits">
                            {character.traits.map((trait) => (
                              <span key={trait} className="cast-trait">{trait}</span>
                            ))}
                          </span>
                        </span>
                        <span className="cast-character-voice">
                          {voiceName(currentVoiceId)}
                          <span className="cast-character-tag">
                            {isCustom ? 'Custom' : 'Default'}
                          </span>
                          <span aria-hidden="true">{expanded ? ' ▾' : ' ▸'}</span>
                        </span>
                      </button>
                      {expanded && (
                        <div
                          className="cast-voice-options"
                          role="radiogroup"
                          aria-label={`Voice for ${character.name}`}
                        >
                          <p className="cast-personality">{character.personality}</p>
                          {VOICEVOX_VOICES.map((voice) => {
                            const isCurrent = voice.id === currentVoiceId;
                            const previewKey = `cast:${character.id}:${voice.id}`;
                            return (
                              <div
                                key={voice.id}
                                className={`cast-voice-option${isCurrent ? ' selected' : ''}`}
                              >
                                <button
                                  type="button"
                                  className="cast-voice-select"
                                  role="radio"
                                  aria-checked={isCurrent}
                                  aria-label={`Set ${character.name} voice to ${voice.name}`}
                                  data-voice-id={voice.id}
                                  onClick={() => onSetCastVoice(character, voice.id)}
                                >
                                  <span className="voice-name">
                                    {voice.name}
                                    {isCurrent && (
                                      <span className="voice-check" aria-hidden="true"> ✓</span>
                                    )}
                                  </span>
                                  <span className="voice-meta">
                                    {voice.vibe}
                                    {voice.id === character.defaultVoiceId && ' · Default'}
                                  </span>
                                  {voice.isNarrator && (
                                    <span className="narrator-badge">Narrator voice</span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="voice-preview cast-voice-preview"
                                  aria-label={`Preview ${character.name} in ${voice.name}`}
                                  onClick={() => previewCastVoice(character, voice.id)}
                                >
                                  {previewing === previewKey ? '♪' : '▶'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {hasCastOverrides && (
                <button
                  type="button"
                  className="ghost-button voice-auto"
                  onClick={onResetCastVoices}
                >
                  Reset cast to defaults
                </button>
              )}
            </section>
          )}

          <h3 className="cast-config-title voice-single-title">
            Or one voice for everything
          </h3>
          <div className="voice-list" role="radiogroup" aria-label="Single VOICEVOX voice">
            {VOICEVOX_VOICES.map((voice) => {
              const isSelected = voicevoxSelection === voice.id;
              return (
                <div key={voice.id} className={`voice-row${isSelected ? ' selected' : ''}`}>
                  <button
                    type="button"
                    className="voice-select"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectVoicevox(voice.id)}
                  >
                    <span className="voice-name">
                      {voice.name}
                      {isSelected && <span className="voice-check" aria-hidden="true"> ✓</span>}
                    </span>
                    <span className="voice-meta">{voice.vibe}</span>
                    {voice.isNarrator && (
                      <span className="narrator-badge">Narrator voice</span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="voice-preview"
                    aria-label={`Preview ${voice.name}`}
                    onClick={() => previewVoicevox(voice.id)}
                  >
                    {previewing === `voicevox:${voice.id}` ? '♪' : '▶'}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="voice-credits">
            {VOICEVOX_VOICES.map((v) => v.credit).join(' · ')}
          </p>
        </>
      )}

      {source === 'device' && (
        <>
          {!ttsSupported() && (
            <p className="audio-note">
              This browser does not support speech playback. VOICEVOX voices above still
              work; reading works fully without audio either way.
            </p>
          )}

          {ttsSupported() && !loaded && voices.length === 0 && (
            <p className="voice-hint">Looking for Japanese voices on this device…</p>
          )}

          {ttsSupported() && loaded && voices.length === 0 && (
            <>
              <p className="audio-note">
                No Japanese voice was found on this device. VOICEVOX voices above work
                without one.
              </p>
              <VoiceDownloadGuidance />
              <DeviceVoiceDiagnostic voices={voices} />
            </>
          )}

          {voices.length > 0 && (
            <>
              <p className="voice-hint">
                Tap ▶ to hear 「{VOICE_PREVIEW_TEXT}」, tap a voice to use it for listening.
                {voices.length === 1 &&
                  ' This browser exposes only one Japanese voice — a downloaded Enhanced Kyoko/Otoya voice usually sounds much better (Siri voices don’t appear in web apps).'}
              </p>
              <div className="voice-list" role="radiogroup" aria-label="Japanese voices">
                {voices.map((voice) => {
                  const isSelected = selected?.voiceURI === voice.voiceURI;
                  const isSaved = state.speechVoiceURI === voice.voiceURI;
                  return (
                    <div
                      key={voice.voiceURI}
                      className={`voice-row${isSelected ? ' selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="voice-select"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => onSelectVoice(voice.voiceURI)}
                      >
                        <span className="voice-name">
                          {voice.name}
                          {isSelected && <span className="voice-check" aria-hidden="true"> ✓</span>}
                        </span>
                        <span className="voice-meta">
                          {voice.lang} · {voice.localService ? 'On device' : 'Online'}
                          {voice === autoPick && ' · Best available'}
                          {isSelected && !isSaved && ' · Auto-picked'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="voice-preview"
                        aria-label={`Preview ${voice.name}`}
                        onClick={() => previewDevice(voice)}
                      >
                        {previewing === `device:${voice.voiceURI}` ? '♪' : '▶'}
                      </button>
                    </div>
                  );
                })}
              </div>
              {state.speechVoiceURI && (
                <button
                  type="button"
                  className="ghost-button voice-auto"
                  onClick={() => onSelectVoice(undefined)}
                >
                  Use best available automatically
                </button>
              )}
              <VoiceDownloadGuidance />
              <DeviceVoiceDiagnostic voices={voices} />
            </>
          )}
        </>
      )}
    </SheetShell>
  );
}


/** Plain-language guide to the familiarity levels, shared by the word
 * sheet and Words & progress. The rule of thumb: judge by the weaker of
 * meaning and reading; context-only understanding is Encountered. */
function FamiliarityGuide() {
  return (
    <details className="familiarity-guide">
      <summary>Which level should I pick?</summary>
      <p className="familiarity-guide-rule">
        Judge by the weaker of meaning and reading. Context-only understanding = Encountered;
        meaning yes but pronunciation shaky = Recognized.
      </p>
      <dl>
        {FAMILIARITY_LEVELS.map(({ id, label, definition }) => (
          <div key={id} className="familiarity-guide-row">
            <dt>{label}</dt>
            <dd>{definition}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/* ---------------- Words & progress ---------------- */

function WordsView({
  state,
  onBack,
  onOpenPiece,
  onOpenWord,
  onSetGrammarLevel,
}: {
  state: LearnerState;
  onBack: () => void;
  onOpenPiece: (pieceId: string) => void;
  onOpenWord: (vocabId: string) => void;
  onSetGrammarLevel: (pattern: string, level: GrammarLevel) => void;
}) {
  const [filter, setFilter] = useState<Familiarity | 'all'>('all');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const grammarCounts = useMemo(() => {
    const result: Record<GrammarLevel | 'unmarked', number> = {
      learning: 0,
      familiar: 0,
      mastered: 0,
      unmarked: 0,
    };
    for (const point of GRAMMAR_POINTS) {
      result[state.grammar?.[point.id]?.level ?? 'unmarked'] += 1;
    }
    return result;
  }, [state.grammar]);
  const wordEntries = useMemo(
    () =>
      Object.entries(state.words)
        .filter(([id]) => VOCAB[id])
        .sort((a, b) => b[1].lastSeenAt - a[1].lastSeenAt),
    [state.words],
  );
  const counts = useMemo(() => {
    const result: Record<Familiarity, number> = {
      encountered: 0,
      recognized: 0,
      familiar: 0,
      mastered: 0,
    };
    for (const [, progress] of wordEntries) result[progress.level] += 1;
    return result;
  }, [wordEntries]);
  const totalSeconds = Object.values(state.pieces).reduce((sum, p) => sum + p.seconds, 0);
  const recentPieces = PIECES.filter((p) => state.pieces[p.id]).sort(
    (a, b) => (state.pieces[b.id]?.lastReadAt ?? 0) - (state.pieces[a.id]?.lastReadAt ?? 0),
  );
  const visibleWords =
    filter === 'all' ? wordEntries : wordEntries.filter(([, p]) => p.level === filter);

  return (
    <main className="page words-page">
      <header className="simple-header">
        <button type="button" className="icon-button" onClick={onBack} aria-label="Back to library">
          ←
        </button>
        <h1>Words &amp; progress</h1>
      </header>

      <section className="stat-row" aria-label="Reading summary">
        <div className="stat">
          <span className="stat-value">{formatMinutes(totalSeconds)}</span>
          <span className="stat-label">reading time</span>
        </div>
        <div className="stat">
          <span className="stat-value">{wordEntries.length}</span>
          <span className="stat-label">words met</span>
        </div>
        <div className="stat">
          <span className="stat-value">
            {Object.values(state.pieces).filter((p) => p.completed).length}/{PIECES.length}
          </span>
          <span className="stat-label">pieces finished</span>
        </div>
      </section>

      <section className="familiarity-summary" aria-label="Familiarity breakdown">
        {FAMILIARITY_LEVELS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={`summary-chip fam-${id}${filter === id ? ' active' : ''}`}
            onClick={() => setFilter(filter === id ? 'all' : id)}
            aria-pressed={filter === id}
          >
            {label} · {counts[id]}
          </button>
        ))}
      </section>
      <FamiliarityGuide />

      <section className="words-section export-section">
        <h2>Export wordlist</h2>
        <p className="export-note">
          Send this to Muse to get new stories and articles calibrated to what you
          actually know — words by familiarity, grammar by level, slang flagged.
        </p>
        <div className="export-buttons">
          <button
            type="button"
            className="export-button"
            onClick={() => {
              downloadExport(buildExport(state));
              setExportStatus('JSON downloaded — attach it in chat.');
            }}
          >
            Download JSON
          </button>
          <button
            type="button"
            className="export-button"
            onClick={async () => {
              const ok = await copyText(exportToMarkdown(buildExport(state)));
              setExportStatus(
                ok ? 'Markdown copied — paste it into chat.' : 'Copy failed — use Download JSON.',
              );
            }}
          >
            Copy markdown
          </button>
        </div>
        {exportStatus && (
          <p className="export-status" role="status">
            {exportStatus}
          </p>
        )}
      </section>

      {recentPieces.length > 0 && (
        <section className="words-section">
          <h2>Recently read</h2>
          {recentPieces.map((piece) => {
            const progress = state.pieces[piece.id];
            return (
              <button
                key={piece.id}
                type="button"
                className="recent-row"
                onClick={() => onOpenPiece(piece.id)}
              >
                <span className="recent-title">{piece.title}</span>
                <span className="recent-meta">
                  {progress.completed
                    ? 'Finished'
                    : `${Math.round(progress.progress * 100)}% read`}{' '}
                  · {formatMinutes(progress.seconds)}
                </span>
              </button>
            );
          })}
        </section>
      )}

      <section className="words-section">
        <h2>{filter === 'all' ? 'Words you have met' : `Words: ${filter}`}</h2>
        {visibleWords.length === 0 ? (
          <p className="empty-note">
            No words here yet. Open a piece and tap any underlined word — it will be saved here
            with the sentence you met it in.
          </p>
        ) : (
          <div className="word-list">
            {visibleWords.map(([vocabId, progress]) => {
              const entry = VOCAB[vocabId];
              const lastEncounter = progress.encounters[progress.encounters.length - 1];
              return (
                <button
                  key={vocabId}
                  type="button"
                  className="word-row"
                  onClick={() => onOpenWord(vocabId)}
                >
                  <span className="word-row-main">
                    <span className="word-row-word">{entry.word}</span>
                    <span className="word-row-reading">
                      {entry.reading} · {entry.romaji}
                    </span>
                    <span className="word-row-meaning">{entry.meaning}</span>
                    {lastEncounter && (
                      <span className="word-row-context">“{lastEncounter.context}”</span>
                    )}
                  </span>
                  <span className={`level-pill fam-${progress.level}`}>{progress.level}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="words-section">
        <h2>
          Grammar ({grammarCounts.mastered} mastered · {grammarCounts.familiar} familiar ·{' '}
          {grammarCounts.learning} learning · {grammarCounts.unmarked} unmarked)
        </h2>
        <p className="export-note">
          Patterns from the pieces you read. Mark how well you know each — it goes in the
          export so new content reuses what you know and stretches what you're learning.
          You can also mark from any sentence's grammar notes.
        </p>
        <div className="grammar-list">
          {GRAMMAR_POINTS.map((point) => {
            const level = state.grammar?.[point.id]?.level;
            return (
              <details key={point.id} className="grammar-row">
                <summary>
                  <span className="grammar-row-pattern">{point.pattern}</span>
                  {point.casual && <span className="meta-chip kind-chip">casual</span>}
                  <span className={`level-pill${level ? ` gram-${level}` : ''}`}>
                    {level ?? 'unmarked'}
                  </span>
                </summary>
                <p className="grammar-row-explanation">{point.explanation}</p>
                {point.examples[0] && (
                  <p className="grammar-row-example">
                    {point.examples[0].sentence}
                    <span className="grammar-row-example-en">
                      {point.examples[0].translation} · {point.examples[0].pieceTitle}
                    </span>
                  </p>
                )}
                <GrammarLevelSelector
                  pattern={point.id}
                  level={level}
                  onSetGrammarLevel={onSetGrammarLevel}
                />
              </details>
            );
          })}
        </div>
      </section>
    </main>
  );
}
