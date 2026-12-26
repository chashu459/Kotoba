#!/usr/bin/env node
/**
 * Pre-generate VOICEVOX audio for every sentence in every cast voice.
 *
 * Usage:
 *   # 1. Start a local VOICEVOX ENGINE (https://voicevox.hiroshiba.jp/):
 *   #      ./run --host 127.0.0.1 --port 50021
 *   # 2. Generate (requires Node >= 22.18 for .ts imports, and ffmpeg):
 *   npm run generate-audio
 *   npm run generate-audio -- --force            # regenerate everything
 *   npm run generate-audio -- --voices metan,kurono
 *   npm run generate-audio -- --engine http://127.0.0.1:50021 --speed 0.92
 *   npm run generate-audio -- --dry-run          # plan only; no engine needed
 *
 * Output: public/audio/<voiceId>/<sentenceId>.mp3 (mono, 96 kbps, silence
 * trimmed, 80 ms fade-out + 200 ms trailing pad, intonationScale 0.8 /
 * pitchScale -0.02 for a gentler delivery), plus a
 * regenerated src/data/audioManifest.ts listing what exists. Sentence
 * ids/text come straight from src/data/content.ts — the same source the
 * app renders — so audio can never drift from text.
 *
 * Change detection: src/data/audioHashes.json records a content hash per
 * (sentence, voice) covering the sentence text, speaker id, speed /
 * intonation / pitch scales, the ffmpeg pipeline, and a settings-version
 * constant. A file is (re)generated only when it is missing or its
 * recorded hash no longer matches — so editing a sentence's text (same
 * id) regenerates exactly that sentence in every voice, and adding a
 * piece only synthesizes the new sentences. --force regenerates all.
 *
 * Seeding: audio that predates hash tracking has no recorded hash. On
 * the first run, an existing file with no recorded hash is assumed to
 * already match the current text/settings: its hash is recorded and the
 * file is skipped, rather than regenerating everything. From then on,
 * any text/settings edit changes the hash and is detected. (If that
 * assumption is ever wrong for a file, delete the MP3 or use --force.)
 *
 * Orphans (MP3s whose voice or sentence id no longer exists, e.g. the
 * kept 東北ずん子 folder) are reported but never deleted.
 *
 * Speed: files are generated at speedScale 0.92 (VOICEVOX's default pace
 * runs a touch fast for learners), unless a voice sets its own
 * speedScale in src/data/voicevoxVoices.ts to match the cast's pace
 * （九州そら: 1.35). Likewise a voice may override intonationScale
 * （波音リツ: 0.65 extra-gentle, taming her vibrato/static edge).
 * The app maps its 0.85× setting to as-generated pace; see src/lib/audio.ts.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const ENGINE = argValue('--engine', process.env.VOICEVOX_ENGINE ?? 'http://127.0.0.1:50021');
const SPEED = Number(argValue('--speed', '0.92'));
const FORCE = args.includes('--force');
const DRY_RUN = args.includes('--dry-run');
const onlyVoices = argValue('--voices', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Generation settings. Bump SETTINGS_VERSION when a change should
// invalidate every recording but is not captured by the hashed values
// below (e.g. a VOICEVOX ENGINE upgrade that changes voice output).
const SETTINGS_VERSION = 1;
const DEFAULT_INTONATION_SCALE = 0.8;
const PITCH_SCALE = -0.02;
// ffmpeg post-processing; hashed too, so pipeline tweaks are detected.
const PIPELINE = {
  trim:
    'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,' +
    'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,' +
    'afade=t=in:st=0:d=0.08,areverse,apad=pad_dur=0.2',
  channels: 1,
  sampleRate: 24000,
  codec: 'libmp3lame',
  bitrate: '96k',
};

const HASHES_PATH = join(root, 'src/data/audioHashes.json');

const { PIECES, sentenceText } = await import(join(root, 'src/data/content.ts'));
const { VOICEVOX_VOICES } = await import(join(root, 'src/data/voicevoxVoices.ts'));

const unknownVoices = onlyVoices.filter((id) => !VOICEVOX_VOICES.some((v) => v.id === id));
if (unknownVoices.length > 0) {
  console.error(
    `Unknown voice(s): ${unknownVoices.join(', ')}. Known: ${VOICEVOX_VOICES.map((v) => v.id).join(', ')}`,
  );
  process.exit(1);
}
const voices = VOICEVOX_VOICES.filter((v) => onlyVoices.length === 0 || onlyVoices.includes(v.id));
const sentences = PIECES.flatMap((piece) =>
  piece.sentences.map((sentence) => ({ id: sentence.id, text: sentenceText(sentence) })),
);
const ids = new Set(sentences.map((s) => s.id));
if (ids.size !== sentences.length) {
  console.error('Duplicate sentence ids in content.ts — audio files would collide.');
  process.exit(1);
}

/** Effective generation settings for one voice. */
function voiceSettings(voice) {
  return {
    speakerId: voice.speakerId,
    speedScale: voice.speedScale ?? SPEED,
    intonationScale: voice.intonationScale ?? DEFAULT_INTONATION_SCALE,
    pitchScale: PITCH_SCALE,
  };
}

/** Content hash for one (sentence, voice) recording. */
function audioHash(sentence, voice) {
  const input = JSON.stringify({
    settingsVersion: SETTINGS_VERSION,
    text: sentence.text,
    ...voiceSettings(voice),
    pipeline: PIPELINE,
  });
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Recorded hashes: { [voiceId]: { [sentenceId]: hash } }.
 * A missing file means "nothing recorded yet" (first run seeds it);
 * a malformed file is an error — silently treating it as empty would
 * seed over stale audio and hide edits.
 */
function loadHashes() {
  if (!existsSync(HASHES_PATH)) return {};
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(HASHES_PATH, 'utf8'));
  } catch (err) {
    console.error(`Cannot parse ${HASHES_PATH} (${err.message}). Fix or delete it and re-run.`);
    process.exit(1);
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.hashes !== 'object' || !parsed.hashes) {
    console.error(`${HASHES_PATH} has an unexpected shape. Fix or delete it and re-run.`);
    process.exit(1);
  }
  return parsed.hashes;
}

/** Write hashes deterministically (registry voice order, sorted ids). */
function writeHashes(hashes) {
  const ordered = {};
  const voiceOrder = [
    ...VOICEVOX_VOICES.map((v) => v.id).filter((id) => hashes[id]),
    ...Object.keys(hashes)
      .filter((id) => !VOICEVOX_VOICES.some((v) => v.id === id))
      .sort(),
  ];
  for (const voiceId of voiceOrder) {
    ordered[voiceId] = {};
    for (const sentenceId of Object.keys(hashes[voiceId]).sort()) {
      ordered[voiceId][sentenceId] = hashes[voiceId][sentenceId];
    }
  }
  const body = { version: 1, settingsVersion: SETTINGS_VERSION, hashes: ordered };
  writeFileSync(HASHES_PATH, `${JSON.stringify(body, null, 2)}\n`);
}

/**
 * MP3s on disk that no current voice/sentence claims. Report-only:
 * never deleted (the 東北ずん子 folder is kept on purpose, and a removed
 * sentence's audio may come back). Their hashes, if any, are preserved.
 */
function findOrphans() {
  const orphans = [];
  const audioRoot = join(root, 'public/audio');
  if (!existsSync(audioRoot)) return orphans;
  for (const entry of readdirSync(audioRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const files = readdirSync(join(audioRoot, entry.name)).filter((f) => f.endsWith('.mp3'));
    if (!VOICEVOX_VOICES.some((v) => v.id === entry.name)) {
      if (files.length > 0) {
        orphans.push(`public/audio/${entry.name}/ (${files.length} files, voice not in registry)`);
      }
      continue;
    }
    for (const file of files.sort()) {
      if (!ids.has(file.slice(0, -4))) {
        orphans.push(`public/audio/${entry.name}/${file} (sentence id no longer exists)`);
      }
    }
  }
  return orphans;
}

async function engineVersion() {
  try {
    const res = await fetch(`${ENGINE}/version`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error(
      `Cannot reach VOICEVOX ENGINE at ${ENGINE} (${err.message}).\n` +
        'Start it first, e.g.:  ./run --host 127.0.0.1 --port 50021',
    );
    process.exit(1);
  }
}

async function synthOnce(text, voice) {
  const settings = voiceSettings(voice);
  const queryRes = await fetch(
    `${ENGINE}/audio_query?text=${encodeURIComponent(text)}&speaker=${settings.speakerId}`,
    { method: 'POST' },
  );
  if (!queryRes.ok) throw new Error(`audio_query HTTP ${queryRes.status}`);
  const query = await queryRes.json();
  query.speedScale = settings.speedScale;
  // Gentler delivery (user feedback: pitch jumps / sudden endings):
  // flatter intonation and a touch lower pitch.
  query.intonationScale = settings.intonationScale;
  query.pitchScale = settings.pitchScale;
  const synthRes = await fetch(`${ENGINE}/synthesis?speaker=${settings.speakerId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  });
  if (!synthRes.ok) throw new Error(`synthesis HTTP ${synthRes.status}`);
  return Buffer.from(await synthRes.arrayBuffer());
}

/** The engine occasionally drops a socket mid-run; retry a few times. */
async function synth(text, voice) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await synthOnce(text, voice);
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw lastError;
}

function wavToMp3(wav, mp3Path) {
  // Trim leading/trailing silence (conversation flow), then an 80 ms
  // fade-out + 200 ms trailing pad so endings don't clip or stop suddenly.
  // Mono 96 kbps (48 kbps sounded thin/robotic).
  execFileSync(
    'ffmpeg',
    ['-y', '-v', 'error', '-i', 'pipe:0', '-af', PIPELINE.trim, '-ac', String(PIPELINE.channels),
     '-ar', String(PIPELINE.sampleRate), '-codec:a', PIPELINE.codec, '-b:a', PIPELINE.bitrate, mp3Path],
    { input: wav },
  );
}

// ---- Plan: decide per (voice, sentence) from disk + recorded hashes. ----
const hashes = loadHashes();
const plan = []; // { voice, sentence, hash, action: 'generate'|'skip'|'seed', reason }
for (const voice of voices) {
  for (const sentence of sentences) {
    const hash = audioHash(sentence, voice);
    const mp3Path = join(root, 'public/audio', voice.id, `${sentence.id}.mp3`);
    const recorded = hashes[voice.id]?.[sentence.id];
    let action;
    let reason;
    if (FORCE) {
      action = 'generate';
      reason = 'forced';
    } else if (!existsSync(mp3Path)) {
      action = 'generate';
      reason = 'missing';
    } else if (recorded === hash) {
      action = 'skip';
      reason = 'up-to-date';
    } else if (recorded === undefined) {
      // Pre-hash-tracking audio: assume it matches current text/settings,
      // record the hash, and skip instead of regenerating everything.
      action = 'seed';
      reason = 'existing file, no recorded hash — seeding';
    } else {
      action = 'generate';
      reason = 'text/settings changed';
    }
    plan.push({ voice, sentence, hash, action, reason });
  }
}
const toGenerate = plan.filter((p) => p.action === 'generate');
const toSeed = plan.filter((p) => p.action === 'seed');
const skipped = plan.length - toGenerate.length;
const orphans = findOrphans();

if (DRY_RUN) {
  for (const p of plan) {
    const label = p.action === 'generate' ? 'GENERATE' : p.action === 'seed' ? 'SEED' : 'SKIP';
    console.log(`${label} ${p.voice.id}/${p.sentence.id} (${p.reason})`);
  }
  for (const orphan of orphans) {
    console.log(`ORPHAN ${orphan} — report-only, not deleted`);
  }
  console.log(
    `Dry run: ${toGenerate.length} to generate, ${skipped} skipped ` +
      `(${skipped - toSeed.length} up-to-date, ${toSeed.length} to seed), ` +
      `${orphans.length} orphan(s). Nothing written.`,
  );
  process.exit(0);
}

// Record seeds up front so they survive a failed/interrupted generation;
// hashes for generated files are updated only after each success, so an
// interrupted run re-detects whatever it did not finish. Hashes for
// voices not selected this run are preserved untouched.
for (const p of toSeed) {
  hashes[p.voice.id] ??= {};
  hashes[p.voice.id][p.sentence.id] = p.hash;
}
writeHashes(hashes);

let made = 0;
if (toGenerate.length === 0) {
  console.log('Nothing to generate — all audio up-to-date. (Engine not needed.)');
} else {
  console.log(`VOICEVOX ENGINE ${await engineVersion()} at ${ENGINE}, speedScale ${SPEED}`);
  for (const voice of voices) {
    const items = toGenerate.filter((p) => p.voice === voice);
    if (items.length === 0) continue;
    const dir = join(root, 'public/audio', voice.id);
    mkdirSync(dir, { recursive: true });
    for (const p of items) {
      const wav = await synth(p.sentence.text, voice);
      wavToMp3(wav, join(dir, `${p.sentence.id}.mp3`));
      hashes[voice.id] ??= {};
      hashes[voice.id][p.sentence.id] = p.hash;
      writeHashes(hashes);
      made += 1;
      process.stdout.write(`\r${voice.id}: ${p.sentence.id} (${p.reason})   `);
    }
    console.log(`\n${voice.id} (${voice.name}) done`);
  }
}
console.log(
  `Generated ${made}, skipped ${skipped} existing ` +
    `(${skipped - toSeed.length} up-to-date, ${toSeed.length} seeded).`,
);
for (const orphan of orphans) {
  console.log(`Orphan (report-only, not deleted): ${orphan}`);
}

// Regenerate the manifest from what is actually on disk.
const manifest = {};
for (const voice of VOICEVOX_VOICES) {
  const dir = join(root, 'public/audio', voice.id);
  manifest[voice.id] = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.mp3'))
        .map((f) => f.slice(0, -4))
        .sort()
    : [];
}
const body = `/**
 * Pre-generated VOICEVOX audio available under public/audio/<voiceId>/.
 * Generated by scripts/generate-audio.mjs — do not edit by hand.
 * The app consults this instead of probing the network: a sentence/voice
 * pair missing here falls back to device text-to-speech.
 */
export const AUDIO_MANIFEST: Record<string, readonly string[]> = ${JSON.stringify(manifest, null, 2)};
`;
writeFileSync(join(root, 'src/data/audioManifest.ts'), body);
const total = Object.values(manifest).reduce((n, list) => n + list.length, 0);
console.log(`Manifest: ${total} files across ${VOICEVOX_VOICES.length} voices.`);
