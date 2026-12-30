import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { stripRubyToPlainJp } from '../utils/format';

export async function stopSpeaking(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore stop errors when nothing is playing
  }
}

export async function speakJapanese(rawText: string, rate: 1.0 | 0.8 = 1.0): Promise<boolean> {
  const text = stripRubyToPlainJp(rawText);
  if (!text) return false;

  if (Capacitor.isNativePlatform()) {
    try {
      await TextToSpeech.stop().catch(() => {});
      await TextToSpeech.speak({
        text,
        lang: 'ja-JP',
        rate,
        pitch: 1.0,
        volume: 1.0,
        category: 'ambient',
      });
      return true;
    } catch (err) {
      console.warn('Native TTS error:', err);
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      utter.rate = rate;
      utter.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const jpVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ja'));
      if (jpVoice) utter.voice = jpVoice;
      window.speechSynthesis.speak(utter);
      return true;
    } catch (err) {
      console.warn('Web TTS error:', err);
      return false;
    }
  }

  return false;
}
