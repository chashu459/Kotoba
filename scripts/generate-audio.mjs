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
 *
 * Output: public/audio/<voiceId>/<sentenceId>.mp3 (mono, 96 kbps, silence
 * trimmed, 80 ms fade-out + 200 ms trailing pad, intonationScale 0.8 /
 * pitchScale -0.02 for a gentler delivery), plus a
 * regenerated src/data/audioManifest.ts listing what exists. Existing files
 * are skipped unless --force, so adding a piece only synthesizes the new
 * sentences. Sentence ids/text come straight from src/data/content.ts —
 * the same source the app renders — so audio can never drift from text.
 *
 * Speed: files are generated at speedScale 0.92 (VOICEVOX's default pace
 * runs a touch fast for learners), unless a voice sets its own
 * speedScale in src/data/voicevoxVoices.ts to match the cast's pace
 * （九州そら: 1.35). Likewise a voice may override intonationScale
 * （波音リツ: 0.65 extra-gentle, taming her vibrato/static edge).
 * The app maps its 0.85× setting to as-generated pace; see src/lib/audio.ts.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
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
const onlyVoices = argValue('--voices', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const { PIECES, sentenceText } = await import(join(root, 'src/data/content.ts'));
const { VOICEVOX_VOICES } = await import(join(root, 'src/data/voicevoxVoices.ts'));

const voices = VOICEVOX_VOICES.filter((v) => onlyVoices.length === 0 || onlyVoices.includes(v.id));
if (voices.length === 0) {
  console.error(`No matching voices. Known: ${VOICEVOX_VOICES.map((v) => v.id).join(', ')}`);
  process.exit(1);
}
const sentences = PIECES.flatMap((piece) =>
  piece.sentences.map((sentence) => ({ id: sentence.id, text: sentenceText(sentence) })),
);
const ids = new Set(sentences.map((s) => s.id));
if (ids.size !== sentences.length) {
  console.error('Duplicate sentence ids in content.ts — audio files would collide.');
  process.exit(1);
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

async function synthOnce(text, speakerId, speedScale, intonationScale = 0.8) {
  const queryRes = await fetch(
    `${ENGINE}/audio_query?text=${encodeURIComponent(text)}&speaker=${speakerId}`,
    { method: 'POST' },
  );
  if (!queryRes.ok) throw new Error(`audio_query HTTP ${queryRes.status}`);
  const query = await queryRes.json();
  query.speedScale = speedScale;
  // Gentler delivery (user feedback: pitch jumps / sudden endings):
  // flatter intonation and a touch lower pitch.
  query.intonationScale = intonationScale;
  query.pitchScale = -0.02;
  const synthRes = await fetch(`${ENGINE}/synthesis?speaker=${speakerId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  });
  if (!synthRes.ok) throw new Error(`synthesis HTTP ${synthRes.status}`);
  return Buffer.from(await synthRes.arrayBuffer());
}

/** The engine occasionally drops a socket mid-run; retry a few times. */
async function synth(text, speakerId, speedScale = SPEED, intonationScale = 0.8) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await synthOnce(text, speakerId, speedScale, intonationScale);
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
  const trim =
    'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,' +
    'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,' +
    'afade=t=in:st=0:d=0.08,areverse,apad=pad_dur=0.2';
  execFileSync(
    'ffmpeg',
    ['-y', '-v', 'error', '-i', 'pipe:0', '-af', trim, '-ac', '1', '-ar', '24000',
     '-codec:a', 'libmp3lame', '-b:a', '96k', mp3Path],
    { input: wav },
  );
}

console.log(`VOICEVOX ENGINE ${await engineVersion()} at ${ENGINE}, speedScale ${SPEED}`);
let made = 0;
let skipped = 0;
for (const voice of voices) {
  const dir = join(root, 'public/audio', voice.id);
  mkdirSync(dir, { recursive: true });
  for (const sentence of sentences) {
    const mp3Path = join(dir, `${sentence.id}.mp3`);
    if (!FORCE && existsSync(mp3Path)) {
      skipped += 1;
      continue;
    }
    const wav = await synth(sentence.text, voice.speakerId, voice.speedScale ?? SPEED, voice.intonationScale ?? 0.8);
    wavToMp3(wav, mp3Path);
    made += 1;
    process.stdout.write(`\r${voice.id}: ${sentence.id}   `);
  }
  console.log(`\n${voice.id} (${voice.name}) done`);
}
console.log(`Generated ${made}, skipped ${skipped} existing.`);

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
