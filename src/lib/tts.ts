/**
 * Browser text-to-speech (speechSynthesis). Audio is an aid, never a
 * dependency: if no Japanese voice exists, callers show a gentle notice and
 * everything else keeps working.
 */

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function japaneseVoice(): SpeechSynthesisVoice | null {
  if (!ttsSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('ja')) ?? null
  );
}

/** Voices often load asynchronously; resolves once we know the answer. */
export function whenVoicesReady(callback: (voice: SpeechSynthesisVoice | null) => void): () => void {
  if (!ttsSupported()) {
    callback(null);
    return () => {};
  }
  const check = () => {
    const voice = japaneseVoice();
    if (voice || window.speechSynthesis.getVoices().length > 0) {
      callback(voice);
      return true;
    }
    return false;
  };
  if (check()) return () => {};
  const handler = () => {
    if (check()) window.speechSynthesis.removeEventListener('voiceschanged', handler);
  };
  window.speechSynthesis.addEventListener('voiceschanged', handler);
  const timeout = window.setTimeout(() => callback(japaneseVoice()), 1500);
  return () => {
    window.speechSynthesis.removeEventListener('voiceschanged', handler);
    window.clearTimeout(timeout);
  };
}

export interface SpeakOptions {
  rate: number;
  onStart?: () => void;
  onEnd?: () => void;
}

export function speak(text: string, { rate, onStart, onEnd }: SpeakOptions): void {
  if (!ttsSupported()) {
    onEnd?.();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ja-JP';
  const voice = japaneseVoice();
  if (voice) utterance.voice = voice;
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
