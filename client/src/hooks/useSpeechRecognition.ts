import { useCallback, useEffect, useRef, useState } from 'react';

/** Normalized recognition errors surfaced to the UI. */
export type SpeechError =
  | 'PERMISSION_DENIED'
  | 'NO_SPEECH'
  | 'NETWORK'
  | 'GENERIC'
  | 'UNSUPPORTED';

export interface UseSpeechRecognitionOptions {
  /** Called with the trimmed, combined final transcript once recognition ends. */
  onFinal?: (transcript: string) => void;
  /** Called when recognition fails or ends with nothing usable. */
  onError?: (error: SpeechError) => void;
}

export interface UseSpeechRecognition {
  supported: boolean;
  listening: boolean;
  /** Live (non-final) transcript while speaking. */
  interim: string;
  error: SpeechError | null;
  start: () => void;
  stop: () => void;
  clearError: () => void;
}

function getRecognitionCtor(): SpeechRecognitionStatic | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

function mapError(code: string): SpeechError {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'PERMISSION_DENIED';
    case 'no-speech':
      return 'NO_SPEECH';
    case 'network':
      return 'NETWORK';
    default:
      return 'GENERIC';
  }
}

/**
 * Encapsulates the Web Speech API for press-and-hold dictation.
 *
 * Final transcript is accumulated across `onresult` events and delivered via
 * `onFinal` on `onend`. Because `onend` can fire before the last `onresult`,
 * we resolve strictly from the accumulated refs at end time.
 */
export function useSpeechRecognition(
  options: UseSpeechRecognitionOptions = {},
): UseSpeechRecognition {
  const [supported] = useState<boolean>(() => getRecognitionCtor() !== undefined);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<SpeechError | null>(null);

  // Keep the latest callbacks in a ref so handlers stay stable.
  const optsRef = useRef(options);
  optsRef.current = options;

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const finalRef = useRef('');
  // When an error handler already fired, don't also emit onFinal/NO_SPEECH on end.
  const handledErrorRef = useRef(false);
  const listeningRef = useRef(false);

  const emitError = useCallback((err: SpeechError) => {
    setError(err);
    optsRef.current.onError?.(err);
  }, []);

  const stop = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) return;
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      emitError('UNSUPPORTED');
      return;
    }
    // Guard against double-start.
    if (listeningRef.current) return;

    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    finalRef.current = '';
    handledErrorRef.current = false;
    setInterim('');
    setError(null);

    rec.onresult = (event: SpeechRecognitionEvent) => {
      let interimStr = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalRef.current += text;
        } else {
          interimStr += text;
        }
      }
      setInterim(interimStr);
    };

    rec.onerror = (event: SpeechRecognitionErrorEvent) => {
      handledErrorRef.current = true;
      emitError(mapError(event.error));
    };

    rec.onend = () => {
      listeningRef.current = false;
      setListening(false);
      setInterim('');
      recognitionRef.current = null;

      if (handledErrorRef.current) {
        handledErrorRef.current = false;
        return;
      }

      const finalTranscript = finalRef.current.trim();
      if (!finalTranscript) {
        // Released without capturing anything.
        emitError('NO_SPEECH');
        return;
      }
      optsRef.current.onFinal?.(finalTranscript);
    };

    recognitionRef.current = rec;
    listeningRef.current = true;
    setListening(true);
    try {
      rec.start();
    } catch {
      // start() throws if invoked while already active; reset state.
      listeningRef.current = false;
      setListening(false);
      recognitionRef.current = null;
      emitError('GENERIC');
    }
  }, [emitError]);

  const clearError = useCallback(() => setError(null), []);

  // Abort any in-flight recognition on unmount.
  useEffect(() => {
    return () => {
      const rec = recognitionRef.current;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          /* noop */
        }
      }
    };
  }, []);

  return { supported, listening, interim, error, start, stop, clearError };
}
