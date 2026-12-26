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

**Library** — six original, manually annotated pieces across the categories
(everyday conversations, slice of life, mystery & suspense, travel & culture,
interesting articles):

| Piece | Category | Notes |
|---|---|---|
| クリスマスの次の日 | Slice of life | Yui and Ren, leftover cake, and the year-end deep clean |
| 十二月二十五日の朝 | Slice of life | A quiet Christmas morning; snow, a friend's message, Christmas in Japan |
| 週末、映画でもどう？ | Everyday conversation | Friends making weekend plans; casual speech patterns |
| 午前二時のコンビニ (第1話) | Mystery, serialized | Night-shift clerk Aoi and the 2 a.m. regular — chapter one of a recurring story |
| なぜ、人は忘れるのか | Article (psychology) | Why forgetting is a feature; retrieval practice, applied to vocabulary |
| 路地の奥の喫茶店 | Travel / slice of life | A Kyoto alley café and unplanned time |

83 sentences, 224 vocabulary entries, vocabulary deliberately recurring across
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
  grows. Judge by the weaker of meaning and reading: context-only
  understanding is Encountered; meaning yes but pronunciation shaky is
  Recognized; meaning and reading both coming quickly (a compound
  recognized as a whole word counts — per word, not per kanji) is
  Familiar; being able to read it aloud and use it yourself is Mastered.
  The same guide is in the word sheet and Words & progress. In
  Light/Guided, furigana fades for Familiar/Mastered words by default
  ("Hide furigana for familiar words" toggle in the reading controls,
  persisted) — tapping the word still shows its reading. Romaji is
  sentence/chunk-level, so it does not fade per word.
- **Tap a sentence** (or 解説 Explain) → sheet with furigana, romaji, natural
  translation, chunk-by-chunk breakdown, vocabulary list, and concise
  grammar notes. Close and keep reading.
- **Chunked reading**: sentences split at grammatical boundaries into
  tappable chunks; tap to reveal each chunk's meaning, then return to the
  uninterrupted sentence.
- **Audio**: play a sentence or the whole passage (current sentence
  highlights, next line preloaded so dialogue flows without gaps),
  pause/stop, 0.7×/0.85×/1× speed. Two sources, toggled in the 声 voice
  sheet and persisted:
  - **VOICEVOX (default)** — pre-generated recordings of every sentence in
    eight voices, so audio is identical on every device and needs no OS
    voice download. 四国めたん is the **designated narrator voice**
    (labeled "Narrator voice" in the selector): calm and observant, she
    reads narration and articles by default, distinct from the character
    voices — though she can still be cast for a character. The other
    voices: ずんだもん (bright), 冥鳴ひまり (calm/mature), 玄野武宏 (reserved
    male), 雀松朱司 (adult male), 雨晴はう (soft), 波音リツ (strong/cool),
    九州そら (gentle/warm) — each with a personality/vibe label in
    the selector to help match voice to character. **Cast mode** (the default selection) gives each
    character a consistent distinct voice so dialogue sounds like a
    conversation, while narration/articles stay in one calm voice:

    | Character | Default voice |
    |---|---|
    | 語り手 (narration / articles) | 四国めたん |
    | ゆい (weekend conversation) | ずんだもん |
    | れん (weekend conversation) | 玄野武宏 |
    | 葵 (konbini mystery) | 雨晴はう |
    | 男 (konbini mystery) | 玄野武宏 |
    | 店主 (Kyoto café) | 雀松朱司 |

    Each story has a cast (shown at the top of the reader), and in Cast
    mode the 声 sheet lists that story's cast: tap a character to give them
    any of the eight voices, with ▶ preview of a line they actually speak.
    Choices are saved per character, not per story — a recurring character
    keeps their voice wherever they appear — and "Reset cast to defaults"
    undoes them all. Since every sentence is recorded in every voice,
    remapping a character needs no new audio and takes effect on the next
    line played. Any single voice can also be chosen for everything. If a line has no
    recording or a file fails to play, that sentence automatically falls
    back to the device voice and the passage continues.
  - **Device voices** — browser `speechSynthesis`; the picker lists every
    Japanese voice the browser exposes with tap-to-preview, and with no
    saved choice the app auto-prefers Enhanced/Premium/neural voices over the
    compact OS default. On iOS, download Kyoko Enhanced or Otoya Enhanced
    (Settings → Accessibility → Spoken Content → Voices → Japanese): Siri
    voices are not exposed to web apps and won't appear in the picker. The
    Device voices section has an expandable diagnostic listing the raw
    Japanese voices the browser exposes (name/lang/voiceURI). Word-sheet playback always uses the device voice
    (single words are not pre-generated).
- Taps are distinguished from scrolls (small movement, short duration), touch
  targets are ≥44px, and the control dock hides while scrolling down so it
  doesn't permanently eat the screen — a small handle brings it back.

**Words & progress** — lightweight on purpose: reading time, words met,
pieces finished, familiarity breakdown, recently read, and every word you've
tapped with the sentence you met it in. No streaks, no dashboard bloat.

**Grammar & slang tracking** — yes, tracked, but lightly. The grammar
registry is derived from the per-sentence grammar notes (same pattern =
same point, examples collected), so adding a note to a sentence adds it to
the tracker with no second list to maintain. Each point can be marked
**Learning** (still need the note) / **Familiar** (recognize while reading)
/ **Mastered** (could use it yourself) — three levels, no "encountered",
unmarked until you rate it. Mark from the Grammar section in Words &
progress or directly in a sentence's grammar notes. Casual/spoken patterns
（〜って, 〜ちゃった, 〜んだけど, 〜かも…) are tagged `casual`. Slang and set
expressions in the vocabulary are tagged the same way, clear cases only
（気になる・身につく = expression; すごく・コンビニ・レジ = slang/colloquial):
the tag shows in the word sheet and in the export.

**Wordlist export** — in Words & progress: **Download JSON**
(`kotoba-wordlist-YYYY-MM-DD.json`) or **Copy markdown** for pasting into
chat. The intended workflow: export → send to Muse → get new stories and
articles generated calibrated to your current knowledge (mostly
Familiar/Mastered words and grammar, Recognized/Learning recycled, a few
new items introduced). JSON shape:

```jsonc
{
  "exportedAt": "2026-12-26T…", "app": "kotoba", "version": 1,
  "summary": { "totalWords": 42, "byFamiliarity": {…},
               "totalGrammarPoints": 67, "grammarByLevel": {…},
               "readingTimeSeconds": 1234, "piecesFinished": 2,
               "piecesStarted": [{ "title": "…", "progress": 0.5, "completed": false }] },
  "words":   [{ "word": "映画館", "reading": "えいがかん", "romaji": "eigakan",
                "meaning": "movie theater; cinema", "partOfSpeech": "noun",
                "kind": "slang|expression (only when tagged)",
                "familiarity": "familiar", "encounters": 3,
                "firstSeen": "…", "lastSeen": "…", "exampleSentence": "…" }],
  "grammar": [{ "pattern": "〜ちゃった", "explanation": "…", "casual": true,
                "level": "learning|familiar|mastered|unmarked",
                "seenInReadPiece": true,
                "example": "…", "exampleTranslation": "…" }]
}
```

Words are sorted by familiarity (Mastered first), then encounter count;
grammar by level. `unmarked` grammar is included so the generator knows
what patterns exist in the app but you haven't rated — `seenInReadPiece`
says whether it appeared in something you've started. The markdown version
groups words by familiarity as `word（reading）= meaning` lines (slang
tagged), lists marked grammar with explanations, and compresses unmarked
grammar to a pattern list.

**Persistence** — `localStorage` only: assistance level and toggles, speech
rate, audio source, VOICEVOX selection, per-character cast voices and chosen device voice, per-piece scroll position/progress/reading time, word familiarity with
encounter contexts. Refreshing mid-piece returns you to the same sentence
(hash routes: `#/read/<piece-id>`, `#/words`).

## Architecture

```
src/
  types.ts          Data model + learner-progress model (the contracts)
  data/content.ts   Library index: piece order, categories, re-exports
  data/pieces/      One file per piece (manually annotated)
  data/vocab.ts     Shared vocabulary dictionary + authoring helpers
  lib/storage.ts    localStorage load/save, defaults
  lib/tts.ts        speechSynthesis wrapper: device-voice ranking + playback
  lib/audio.ts      VOICEVOX/device source routing, cast resolution, fallback, preload
  data/characters.ts      Character registry: recurring characters + default voices
  data/voicevoxVoices.ts  VOICEVOX voices and credit lines
  data/audioManifest.ts   Generated list of pre-generated audio files
  data/audioHashes.json   Generated content hashes for stale-audio detection
  App.tsx           Library, Reader, bottom sheets, Words & progress
  styles.css        Mobile-first CSS; tablet/desktop enhancements at the end
```

Stack: TypeScript + React + Vite. No backend, no auth, no external APIs.

### Audio generation

Sentence audio lives in `public/audio/<voiceId>/<sentenceId>.mp3`
(83 sentences × 8 voices when complete — the newest piece falls back to
device voice until its audio is generated; mono 96 kbps, silence-trimmed with an 80 ms
fade-out and 200 ms trailing pad so endings don't stop suddenly,
generated at VOICEVOX speedScale 0.92 with intonationScale 0.8 /
pitchScale -0.02 for a gentler delivery; the app's 0.85× setting plays
them at as-generated pace). Per-voice overrides in
`src/data/voicevoxVoices.ts`: 九州そら speedScale 1.35 (she speaks ~60%
slower than the cast), 波音リツ intonationScale 0.65 (extra-gentle,
taming her vibrato/static edge). To regenerate after editing content, start a local
[VOICEVOX ENGINE](https://voicevox.hiroshiba.jp/) and run:

```bash
./run --host 127.0.0.1 --port 50021   # in the VOICEVOX ENGINE directory
npm run generate-audio                # only missing/changed files; --force redoes all
npm run generate-audio -- --dry-run   # print the plan; no engine, nothing written
```

The script reads sentence ids/text directly from `src/data/content.ts`
(Node ≥ 22.18, ffmpeg required) and rewrites `src/data/audioManifest.ts`,
which is how the app knows which recordings exist without probing. Note
the data layer uses explicit `.ts` import extensions so Node's type
stripping can load it directly (`allowImportingTsExtensions` in
tsconfig).

**Stale-audio detection:** `src/data/audioHashes.json` records a content
hash per (sentence, voice) covering the sentence text, speaker id,
speed/intonation/pitch scales, the ffmpeg pipeline, and a
settings-version constant in the script. A recording is regenerated
only when its file is missing or its hash no longer matches — so
editing a sentence's text (same id) regenerates exactly that sentence
in every voice, and a settings change regenerates only the voices it
affects. `--force` still redoes everything; `--voices a,b` limits the
run and preserves other voices' hashes. Recordings that predate hash
tracking have no recorded hash: on the first run they are assumed to
already match the current text/settings, their hashes are seeded, and
the files are skipped rather than regenerated (if that assumption is
ever wrong for a file, delete the MP3 or use `--force`). MP3s whose
voice or sentence id no longer exists (orphans, e.g. the kept 東北ずん子
folder) are reported but never deleted.

In CI, `.github/workflows/generate-audio.yml` does this automatically:
pushing changes under `src/data/**` (a new/edited piece or vocab), the
generation script, or package files runs the pinned VOICEVOX ENGINE
0.26.2 Docker image, generates any missing or changed MP3s (per the
hash check above), and commits them plus the manifest and hashes back
to `main` as github-actions[bot]. It can also be run
manually from the Actions tab, with a `force` input to regenerate
everything. So the normal flow for new content is: push the piece, wait
for the bot commit, pull. Until the bot commit lands, new lines fall
back to the device voice.

Voice credits (also in the app's voice sheet):
VOICEVOX:四国めたん · VOICEVOX:ずんだもん · VOICEVOX:冥鳴ひまり ·
VOICEVOX:玄野武宏(CV:ガロ) · VOICEVOX:雀松朱司 · VOICEVOX:雨晴はう ·
VOICEVOX:波音リツ · VOICEVOX:九州そら. All eight are credit-only
under the official VOICEVOX VVM terms. 春日部つむぎ was sampled but
excluded: her terms prohibit secondary redistribution of generated
audio, which committing MP3s to a public repo would be. 東北ずん子 and
東北きりたん were tried and dropped on listening preference. 青山龍星 / もち子さん / 後鬼 were passed over for
prior-confirmation clauses.

### Adding a piece

Each piece is one file in `src/data/pieces/<slug>.ts` exporting a
`Piece` (copy an existing piece as a template). New vocabulary entries
go in the shared dictionary in `src/data/vocab.ts` — ids must be unique
and stable, since learner progress is keyed by them; reuse existing ids
for recurring words. Then import the piece in `src/data/content.ts` and
add it to `PIECES` (library order, newest first). Sentence ids must be
unique across all pieces — they name the audio files. Pushing triggers
the audio workflow above, which generates and commits the recordings.

### Commit messages

Bracket-tag conventional commits: `[story]` new/edited pieces,
`[feat]` / `[fix]` / `[ui]` app changes, `[audio]` voices, manifest,
and generation, `[docs]` / `[refactor]` / `[chore]` the rest.
Example: `[story] Add クリスマスの次の日`.

### Characters and cast

Characters live in a registry (`src/data/characters.ts`): a stable id
(`aoi`), display name （葵）, a short role description, and a default
VOICEVOX voice. Each piece declares its cast as character ids
(`Piece.cast`, in display order; include `narrator` when the piece has
narration), and sentences name their speaker with the printed `speaker`
label — or `characterId` directly — which resolves through the registry;
lines with no speaker are the narrator. Characters are recurring by
design: reuse the same character id in a new piece's cast and tag their
lines, and it's the same person, including the learner's configured voice
for them (stored in `localStorage` by character id). To add a character:
add a registry entry, include the id in the piece's `cast`, tag their
lines. Existing pieces never need to change, and a character can be in a
story's cast before they speak. If a piece omits `cast`, it's derived from
its sentences' speakers.

Each character also has a **personality** — traits plus a one-line
summary — chosen to fit their default voice, shown in the cast settings
so choosing a voice feels like casting. Treat it as a writing guide:
recurring characters should stay in character in future pieces, and new
characters should get a personality that matches the voice they'll speak
with. (Existing dialogue is not rewritten to fit; personalities describe
who these characters are going forward.)

| Character | Traits | Personality |
|---|---|---|
| 語り手 (narrator) | calm, observant, dry warmth | A quiet observer who notices small details and lets scenes breathe. |
| ゆい | bright, energetic, spontaneous | The friend who makes the plans: upbeat, quick to suggest something fun. |
| れん | easygoing, dry, unhurried | Goes along with Yui's energy, answers in fewer words, lands the quiet joke. |
| 葵 | composed, observant, night owl | Watchful on the night shift; notices patterns in people before saying anything. |
| 男 | reserved, quiet, routine-bound | Same time, same pudding, few words — what he doesn't say carries the weight. |
| 店主 | warm, unhurried, welcoming | Remembers your order and makes a small room feel like yours. |

### Data model

`Piece → Sentence → Token`, where tokens concatenate to the printed sentence.
A token may carry furigana segments (`ruby`), a reading, romaji, a link to a
`VocabEntry`, and a `contextMeaning` when the word means something specific
in that sentence (a word is never assumed to mean the same thing everywhere).
Sentences also carry full romaji, a natural translation, grammatical `chunks`
with meanings, and optional grammar notes.

## Limitations (honest ones)

- **Annotation is manual.** Furigana, segmentation, dictionary forms, and
  chunk boundaries for the six pieces were authored by hand, not produced by
  a morphological analyzer. That keeps the MVP reliable without an LLM, but
  new content is slow to add. The data model is deliberately shaped like the
  output of Sudachi/MeCab (tokenization, readings, bunsetsu chunks) + JMdict
  (dictionary entries), so a real pipeline can generate `Piece` objects later
  without UI changes. Until then, only annotated words are tappable.
- **Pre-generated audio covers sentences, not words.** VOICEVOX recordings
  exist for every sentence in four voices; word-sheet playback and any
  sentence missing a recording fall back to device `speechSynthesis`, whose
  quality varies by OS/browser (the stock compact voice is noticeably
  robotic — an Enhanced Kyoko/Otoya download is the biggest upgrade there;
  Siri voices aren't exposed to web apps). New
  content needs a `npm run generate-audio` run before its lines have
  recordings; until then they play in the device voice.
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
