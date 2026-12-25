/**
 * Browser text-to-speech (speechSynthesis). Audio is an aid, never a
 * dependency: if no Japanese voice exists, callers show a gentle notice and
 * everything else keeps working.
 *
 * Voice choice: the learner can pick any Japanese voice the browser exposes
 * (persisted by voiceURI). With no saved choice we prefer higher-quality
 * voices by name heuristics — enhanced/premium/Siri/neural/natural variants
 * over the compact default (e.g. stock Kyoko on iOS) — and never fall back
 * to a non-Japanese voice.
 */

export const VOICE_PREVIEW_TEXT = '昨日は友達と映画を見に行った。';

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function isJapanese(voice: SpeechSynthesisVoice): boolean {
  return voice.lang.toLowerCase().replace('_', '-').startsWith('ja');
}

/**
 * Quality heuristic from the voice name/URI. Browsers don't expose a quality
 * field, so this ranks the labels vendors actually use: Apple Enhanced/Siri
 * downloads and Microsoft/Google neural voices sound far better than the
 * compact voices shipped by default.
 */
export function voiceScore(voice: SpeechSynthesisVoice): number {
  const label = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  let score = 0;
  if (/enhanced|premium/.test(label)) score += 60;
  if (label.includes('siri')) score += 50;
  if (/neural|wavenet|studio|chirp/.test(label)) score += 50;
  if (label.includes('natural')) score += 45;
  if (label.includes('google')) score += 25;
  if (label.includes('microsoft')) score += 15;
  if (label.includes('online')) score += 10; // Edge "Online (Natural)" voices
  // Known Microsoft neural voice names, in case "Natural" is not in the label.
  if (/nanami|keita|aoi|daichi|mayu|naoki|shiori/.test(label)) score += 20;
  if (label.includes('otoya')) score += 8;
  if (/compact|espeak|festival|eloquence/.test(label)) score -= 60;
  if (voice.localService) score += 3; // tiebreak: works offline, no network hiccup
  if (voice.lang.toLowerCase().replace('_', '-') === 'ja-jp') score += 2;
  return score;
}

/** All Japanese voices the browser exposes, best-sounding first. */
export function japaneseVoices(): SpeechSynthesisVoice[] {
  if (!ttsSupported()) return [];
  return window.speechSynthesis
    .getVoices()
    .filter(isJapanese)
    .sort((a, b) => voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name));
}

/**
 * The voice to actually speak with: the saved choice if it still exists on
 * this device, otherwise the highest-ranked Japanese voice, otherwise null.
 */
export function resolveVoice(
  savedVoiceURI: string | undefined,
  voices: SpeechSynthesisVoice[] = japaneseVoices(),
): SpeechSynthesisVoice | null {
  if (savedVoiceURI) {
    const saved = voices.find((v) => v.voiceURI === savedVoiceURI);
    if (saved) return saved;
  }
  return voices[0] ?? null;
}

/**
 * Voices often load asynchronously (getVoices() starts empty, then
 * voiceschanged fires). Calls back immediately with what is known, again on
 * every voiceschanged, and once more after a short timeout with
 * `loaded: true` so callers can stop showing a "checking" state.
 * Returns an unsubscribe function.
 */
/** Once voices have loaded (or timed out) once, don't re-wait on remount. */
let voicesKnown = false;

export function subscribeVoices(
  callback: (voices: SpeechSynthesisVoice[], loaded: boolean) => void,
): () => void {
  if (!ttsSupported()) {
    callback([], true);
    return () => {};
  }
  const emit = (loaded: boolean) => {
    if (loaded || window.speechSynthesis.getVoices().length > 0) voicesKnown = true;
    callback(japaneseVoices(), voicesKnown);
  };
  emit(false);
  const handler = () => emit(false);
  window.speechSynthesis.addEventListener('voiceschanged', handler);
  const timeout = window.setTimeout(() => emit(true), 1500);
  return () => {
    window.speechSynthesis.removeEventListener('voiceschanged', handler);
    window.clearTimeout(timeout);
  };
}

export interface SpeakOptions {
  rate: number;
  /** Saved voice choice (voiceURI) from learner state. */
  voiceURI?: string;
  /** Explicit voice, e.g. previewing a voice in the picker. Wins over voiceURI. */
  voice?: SpeechSynthesisVoice;
  onStart?: () => void;
  onEnd?: () => void;
}

export function speak(text: string, { rate, voiceURI, voice, onStart, onEnd }: SpeakOptions): void {
  if (!ttsSupported()) {
    onEnd?.();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ja-JP';
  const chosen = voice && isJapanese(voice) ? voice : resolveVoice(voiceURI);
  if (chosen) {
    try {
      utterance.voice = chosen;
    } catch {
      // Stale voice object: fall back to lang-based selection.
    }
  }
  utterance.rate = rate;
  if (onStart) utterance.onstart = onStart;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

export function pauseSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.pause();
}

export function resumeSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.resume();
}
