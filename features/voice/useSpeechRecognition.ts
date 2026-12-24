// Browser speech recognition (Chrome, Edge, Safari, Samsung Internet).
// Not available in Firefox: `supported` is false there and callers fall back to typing.
//
// Waits for the whole sentence: keeps listening while the user talks and only hands the
// command over after SILENCE_MS with no new words (or MAX_LISTEN_MS in total). Before this the
// browser's own end-of-speech detection fired on short pauses and ran "turn on" + half a name.
import { useCallback, useEffect, useRef, useState } from 'react';

const SpeechRecognitionAPI: any =
  typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

// Pause after the last word before the command runs
export const SILENCE_MS = 2000;
// Never listen longer than this in one go
const MAX_LISTEN_MS = 12000;

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow the microphone for this site in your browser settings.',
  'service-not-allowed': 'Microphone access is blocked. Allow the microphone for this site in your browser settings.',
  'no-speech': "Didn't hear anything. Tap the mic and try again.",
  'audio-capture': 'No microphone was found on this device.',
  network: 'Voice recognition needs an internet connection. Check your connection and try again.',
};

interface Options {
  lang?: string;
  // Called once per listen with the recognised sentence, best guess first
  onResult: (alternatives: string[]) => void;
}

// Joins speech segments. Some Android Chrome versions repeat the earlier words in each new
// segment ("turn", "turn on", "turn on tube light"), so a segment that already contains the
// text so far replaces it instead of being appended.
function joinSegment(soFar: string, segment: string): string {
  const s = segment.trim();
  if (!s) return soFar;
  if (!soFar) return s;
  if (s.toLowerCase().startsWith(soFar.toLowerCase())) return s;
  if (soFar.toLowerCase().endsWith(s.toLowerCase())) return soFar;
  return `${soFar} ${s}`;
}

export function useSpeechRecognition({ lang = 'en-IN', onResult }: Options) {
  const supported = Boolean(SpeechRecognitionAPI);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult; // always call the latest handler (no stale rooms)

  // State of the current listen (one tap of the mic), kept across browser restarts
  const sessionRef = useRef({
    active: false,
    finalText: '',           // confirmed words so far
    lastAlternatives: [] as string[], // other guesses for the last confirmed segment
    interimText: '',         // words still being recognised
    startedAt: 0,
    silenceTimer: 0 as any,
    maxTimer: 0 as any,
  });

  const clearTimers = () => {
    clearTimeout(sessionRef.current.silenceTimer);
    clearTimeout(sessionRef.current.maxTimer);
  };

  // Ends the listen and hands over the sentence (once)
  const finish = useCallback((deliver: boolean) => {
    const s = sessionRef.current;
    if (!s.active) return;
    s.active = false;
    clearTimers();
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    setListening(false);
    setInterim('');

    const best = joinSegment(s.finalText, s.interimText).trim();
    if (!deliver || !best) return;
    // Other guesses: the confirmed words before the last segment + each alternative of that segment
    const base = s.finalText;
    const others = s.lastAlternatives.slice(1).map((alt) => {
      const prefix = base.endsWith(s.lastAlternatives[0]) ? base.slice(0, base.length - s.lastAlternatives[0].length) : '';
      return `${prefix}${alt}`.trim();
    });
    onResultRef.current([...new Set([best, ...others].filter(Boolean))]);
  }, []);

  const armSilenceTimer = useCallback(() => {
    const s = sessionRef.current;
    clearTimeout(s.silenceTimer);
    s.silenceTimer = setTimeout(() => finish(true), SILENCE_MS);
  }, [finish]);

  const startRecognizer = useCallback(() => {
    const rec = new SpeechRecognitionAPI();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onresult = (event: any) => {
      const s = sessionRef.current;
      if (!s.active || recognitionRef.current !== rec) return;
      let partial = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const alternatives = Array.from(result as ArrayLike<any>)
            .map((alt: any) => String(alt.transcript || '').trim())
            .filter(Boolean);
          if (alternatives.length) {
            s.finalText = joinSegment(s.finalText, alternatives[0]);
            s.lastAlternatives = alternatives;
          }
        } else {
          partial += result[0].transcript;
        }
      }
      s.interimText = partial.trim();
      setInterim(joinSegment(s.finalText, s.interimText));
      armSilenceTimer(); // user is still talking: wait again
    };
    rec.onerror = (event: any) => {
      if (event.error === 'aborted') return;
      const s = sessionRef.current;
      // "no-speech" after the user already said something just means they paused
      if (event.error === 'no-speech' && (s.finalText || s.interimText)) return;
      setError(ERROR_MESSAGES[event.error] || `Voice recognition stopped (${event.error}). Try again.`);
      finish(false);
    };
    rec.onend = () => {
      const s = sessionRef.current;
      if (!s.active || recognitionRef.current !== rec) return;
      const heardSomething = Boolean(s.finalText || s.interimText);
      // The browser stopped on its own (it often does after a short pause, especially on phones).
      // Keep listening until our own silence timer decides the sentence is over.
      if (Date.now() - s.startedAt < MAX_LISTEN_MS) {
        try {
          startRecognizer();
          return;
        } catch { /* fall through and finish */ }
      }
      finish(heardSomething);
    };

    recognitionRef.current = rec;
    rec.start();
  }, [lang, armSilenceTimer, finish]);

  const stop = useCallback(() => {
    // Tapping the mic while listening: run what was heard so far
    finish(true);
  }, [finish]);

  const start = useCallback(() => {
    if (!supported) return;
    finish(false);
    try { recognitionRef.current?.abort(); } catch { /* ignore */ }

    const s = sessionRef.current;
    s.active = true;
    s.finalText = '';
    s.lastAlternatives = [];
    s.interimText = '';
    s.startedAt = Date.now();
    clearTimers();
    s.maxTimer = setTimeout(() => finish(true), MAX_LISTEN_MS);

    setListening(true);
    setInterim('');
    setError(null);
    try {
      startRecognizer();
    } catch (e) {
      s.active = false;
      clearTimers();
      setListening(false);
      setError('Voice recognition could not start. Try again.');
    }
  }, [supported, finish, startRecognizer]);

  useEffect(() => () => {
    sessionRef.current.active = false;
    clearTimers();
    try { recognitionRef.current?.abort(); } catch { /* ignore */ }
  }, []);

  // Closing the panel should not run a half-heard command
  const cancel = useCallback(() => {
    finish(false);
    try { recognitionRef.current?.abort(); } catch { /* ignore */ }
  }, [finish]);

  return { supported, listening, interim, error, start, stop, cancel };
}
