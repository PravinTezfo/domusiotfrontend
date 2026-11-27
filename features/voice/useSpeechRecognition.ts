// Browser speech recognition (Chrome, Edge, Safari, Samsung Internet).
// Not available in Firefox: `supported` is false there and callers fall back to typing.
import { useCallback, useEffect, useRef, useState } from 'react';

const SpeechRecognitionAPI: any =
  typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow the microphone for this site in your browser settings.',
  'service-not-allowed': 'Microphone access is blocked. Allow the microphone for this site in your browser settings.',
  'no-speech': "Didn't hear anything. Tap the mic and try again.",
  'audio-capture': 'No microphone was found on this device.',
  network: 'Voice recognition needs an internet connection. Check your connection and try again.',
};

interface Options {
  lang?: string;
  // Called with the recognised alternatives, best guess first
  onResult: (alternatives: string[]) => void;
}

export function useSpeechRecognition({ lang = 'en-IN', onResult }: Options) {
  const supported = Boolean(SpeechRecognitionAPI);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult; // always call the latest handler (no stale rooms)

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!supported) return;
    recognitionRef.current?.abort();

    const rec = new SpeechRecognitionAPI();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onstart = () => {
      setListening(true);
      setInterim('');
      setError(null);
    };
    rec.onresult = (event: any) => {
      let partial = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const alternatives = Array.from(result as ArrayLike<any>)
            .map((alt: any) => String(alt.transcript || '').trim())
            .filter(Boolean);
          if (alternatives.length) onResultRef.current(alternatives);
        } else {
          partial += result[0].transcript;
        }
      }
      setInterim(partial);
    };
    rec.onerror = (event: any) => {
      if (event.error === 'aborted') return;
      setError(ERROR_MESSAGES[event.error] || `Voice recognition stopped (${event.error}). Try again.`);
    };
    rec.onend = () => {
      setListening(false);
      setInterim('');
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch (e) {
      setError('Voice recognition could not start. Try again.');
    }
  }, [supported, lang]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  return { supported, listening, interim, error, start, stop };
}
