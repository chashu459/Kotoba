# Kotoba — Japanese Reading Companion

A mobile-first web app for improving Japanese reading fluency and vocabulary
through interesting, contextual content. Reading comes first: assistance
(furigana, romaji, translation, chunked sentences, explanations) is always one
tap away, and designed to fade as you improve.

Built for a learner who knows hiragana/katakana, recognizes spoken Japanese
from anime, and wants to bridge the gap to reading independently. No accounts,
no flashcards/SRS, no gamification, no AI API key — it works fully offline
after load, and progress lives in your browser.

## Run it

```bash
npm install
npm run dev      # development server (add -- --host to open it on your phone)
npm run build    # typecheck + production build into dist/
npm run preview  # serve the production build
```

Requires Node 18+. There is no backend; `dist/` is a static site you can host
anywhere.

## What's inside

**Library** — five original, manually annotated pieces across the categories
(everyday conversations, slice of life, mystery & suspense, travel & culture,
interesting articles):

| Piece | Category | Notes |
|---|---|---|
| 十二月二十五日の朝 | Slice of life | A quiet Christmas morning; snow, a friend's message, Christmas in Japan |
| 週末、映画でもどう？ | Everyday conversation | Friends making weekend plans; casual speech patterns |
| 午前二時のコンビニ (第1話) | Mystery, serialized | Night-shift clerk Aoi and the 2 a.m. regular — chapter one of a recurring story |
| なぜ、人は忘れるのか | Article (psychology) | Why forgetting is a feature; retrieval practice, applied to vocabulary |
| 路地の奥の喫茶店 | Travel / slice of life | A Kyoto alley café and unplanned time |

71 sentences, 207 vocabulary entries, vocabulary deliberately recurring across
pieces （見る, 一緒, 話, 予定, 静か, 少しずつ…) so words are met again in new
contexts.

**Reading screen** (the core, designed for narrow portrait phones first):

- Three assistance levels, switchable mid-read from the bottom dock:
  **Independent** (Japanese only), **Light** (furigana), **Guided**
  (furigana + romaji + translation). Individual toggles for furigana, romaji,
  translation, and chunked view sit next to them. Romaji is a transitional
  aid you can keep as long as it helps.
- **Tap a word** → bottom sheet (side panel on desktop): reading, romaji,
  meaning, dictionary form, part of speech, meaning *in this sentence*,
  usage note, example sentence, and where you've met it before. Mark
  familiarity — Encountered / Recognized / Familiar / Mastered — which is
  reading recognition, not flashcard state. Underlines fade as familiarity
  grows.
- **Tap a sentence** (or 解説 Explain) → sheet with furigana, romaji, natural
  translation, chunk-by-chunk breakdown, vocabulary list, and concise
  grammar notes. Close and keep reading.
- **Chunked reading**: sentences split at grammatical boundaries into
  tappable chunks; tap to reveal each chunk's meaning, then return to the
  uninterrupted sentence.
- **Audio**: browser `speechSynthesis` — play a sentence or the whole passage
  (current sentence highlights), pause/stop, and 0.7×/0.85×/1× speed. The 声
  button in the reader dock opens a voice picker listing every Japanese voice
  the browser exposes, with tap-to-preview; the choice persists, and with no
  saved choice the app auto-prefers Enhanced/Siri/neural voices over the
  compact OS default. If the device has no Japanese voice, the app says so
  plainly (with where to download a better one) and everything else keeps
  working.
- Taps are distinguished from scrolls (small movement, short duration), touch
  targets are ≥44px, and the control dock hides while scrolling down so it
  doesn't permanently eat the screen — a small handle brings it back.

**Words & progress** — lightweight on purpose: reading time, words met,
pieces finished, familiarity breakdown, recently read, and every word you've
tapped with the sentence you met it in. No streaks, no dashboard bloat.

**Persistence** — `localStorage` only: assistance level and toggles, speech
rate and chosen voice, per-piece scroll position/progress/reading time, word familiarity with
encounter contexts. Refreshing mid-piece returns you to the same sentence
(hash routes: `#/read/<piece-id>`, `#/words`).

## Architecture

```
src/
  types.ts          Data model + learner-progress model (the contracts)
  data/content.ts   Manually annotated pieces + vocabulary dictionary
  lib/storage.ts    localStorage load/save, defaults
  lib/tts.ts        speechSynthesis wrapper: voice ranking, picker, playback
  App.tsx           Library, Reader, bottom sheets, Words & progress
  styles.css        Mobile-first CSS; tablet/desktop enhancements at the end
```

Stack: TypeScript + React + Vite. No backend, no auth, no external APIs.

### Data model

`Piece → Sentence → Token`, where tokens concatenate to the printed sentence.
A token may carry furigana segments (`ruby`), a reading, romaji, a link to a
`VocabEntry`, and a `contextMeaning` when the word means something specific
in that sentence (a word is never assumed to mean the same thing everywhere).
Sentences also carry full romaji, a natural translation, grammatical `chunks`
with meanings, and optional grammar notes.

## Limitations (honest ones)

- **Annotation is manual.** Furigana, segmentation, dictionary forms, and
  chunk boundaries for the five pieces were authored by hand, not produced by
  a morphological analyzer. That keeps the MVP reliable without an LLM, but
  new content is slow to add. The data model is deliberately shaped like the
  output of Sudachi/MeCab (tokenization, readings, bunsetsu chunks) + JMdict
  (dictionary entries), so a real pipeline can generate `Piece` objects later
  without UI changes. Until then, only annotated words are tappable.
- **Audio quality depends on the device.** `speechSynthesis` Japanese voices
  vary by OS/browser; some devices have none (the app detects this), and the
  stock compact voice is noticeably robotic — downloading an Enhanced/Siri
  voice in OS settings is the biggest upgrade. There is no recorded or
  pre-generated neural audio yet.
- **Progress is per-browser.** `localStorage` means no sync across devices,
  and clearing site data clears progress. Export/import would be a sensible
  next step before any account system.
- **Familiarity is self-reported reading recognition.** It does not measure
  recall or ability to use a word — that distinction is intentional, and
  flashcards are explicitly out of scope.
- Reading time is approximate (counted while the reader is open and visible).

## Future direction (not in this MVP)

Serialized chapters reusing vocabulary, repeated-exposure tracking across
pieces, a Sudachi/JMdict content pipeline, Chinese→Japanese kanji-transfer
notes, and — with properly licensed material — anime scene lessons. Writing,
roleplay, and speech practice stay out until reading is solid.
