import { useCallback, useEffect, useRef, useState } from 'react';
import type { ParsedCommand, SessionLogEntry } from '@shared/types';
import { useSpeechRecognition, type SpeechError } from './hooks/useSpeechRecognition';
import { AppApiError, health, parseCommand, undoWrite, writeCommand } from './lib/api';
import { MicButton } from './components/MicButton';
import { TranscriptDisplay } from './components/TranscriptDisplay';
import { ConfirmationCard } from './components/ConfirmationCard';
import { UnknownCard } from './components/UnknownCard';
import { SessionLog, type SessionLogRow } from './components/SessionLog';
import { ErrorBanner } from './components/ErrorBanner';
import { StatusBar, type HealthState } from './components/StatusBar';

// ---------------------------------------------------------------------------
// App-level state machine
// idle → listening → parsing → confirm(command) | unknown(command)
//      → writing → idle (+ log append) | error (banner, phase returns to idle)
// ---------------------------------------------------------------------------

type Phase =
  | { name: 'idle' }
  | { name: 'listening' }
  | { name: 'parsing'; transcript: string }
  | { name: 'confirm'; command: ParsedCommand }
  | { name: 'unknown'; command: Extract<ParsedCommand, { intent: 'UNKNOWN' }> }
  | { name: 'writing'; command: ParsedCommand };

interface Banner {
  message: string;
  hint?: string;
  variant: 'error' | 'unsupported';
}

const SPEECH_ERROR_TEXT: Record<SpeechError, Banner> = {
  PERMISSION_DENIED: {
    message: 'Microphone access denied.',
    hint: 'Allow the mic for this site in your browser settings, then reload.',
    variant: 'error',
  },
  NO_SPEECH: {
    message: 'No speech detected.',
    hint: 'Hold the mic (or Space) and speak, release when done.',
    variant: 'error',
  },
  NETWORK: {
    message: 'Speech recognition network error.',
    hint: 'The recognizer needs connectivity — check your connection.',
    variant: 'error',
  },
  GENERIC: {
    message: 'Speech recognition failed.',
    hint: 'Try again.',
    variant: 'error',
  },
  UNSUPPORTED: {
    message: 'This browser has no Web Speech API.',
    hint: 'Use Chrome (or a Chromium-based browser) for voice input.',
    variant: 'unsupported',
  },
};

let entryId = 0;
const nextEntryId = () => `w${Date.now().toString(36)}-${entryId++}`;

export default function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [banner, setBanner] = useState<Banner | null>(null);
  const [log, setLog] = useState<SessionLogRow[]>([]);
  const [apiHealth, setApiHealth] = useState<HealthState>('unknown');

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // ------------------------------------------------------------- parsing ----
  const handleFinalTranscript = useCallback(async (transcript: string) => {
    setPhase({ name: 'parsing', transcript });
    setBanner(null);
    try {
      const command = await parseCommand(transcript);
      if (command.intent === 'UNKNOWN') {
        setPhase({ name: 'unknown', command });
      } else {
        setPhase({ name: 'confirm', command });
      }
    } catch (err) {
      setPhase({ name: 'idle' });
      setBanner({
        message: err instanceof AppApiError ? err.message : 'Parse request failed.',
        hint: err instanceof AppApiError ? err.hint : undefined,
        variant: 'error',
      });
    }
  }, []);

  const handleSpeechError = useCallback((error: SpeechError) => {
    // Only surface as a state reset if we were mid-listen.
    setPhase((p) => (p.name === 'listening' ? { name: 'idle' } : p));
    setBanner(SPEECH_ERROR_TEXT[error]);
  }, []);

  const speech = useSpeechRecognition({
    onFinal: handleFinalTranscript,
    onError: handleSpeechError,
  });

  // ------------------------------------------------------------ mic flow ----
  const startListening = useCallback(() => {
    const p = phaseRef.current.name;
    // Only start from idle-ish states; never mid-parse/confirm/write.
    if (p !== 'idle') return;
    setBanner(null);
    setPhase({ name: 'listening' });
    speech.start();
  }, [speech]);

  const stopListening = useCallback(() => {
    if (phaseRef.current.name !== 'listening') return;
    speech.stop();
    // onFinal/onError moves us out of 'listening'; nothing else to do here.
  }, [speech]);

  // ------------------------------------------------------------- writing ----
  const handleConfirm = useCallback(async (command: ParsedCommand) => {
    setPhase({ name: 'writing', command });
    setBanner(null);
    try {
      const result = await writeCommand(command);
      const entry: SessionLogEntry = {
        id: nextEntryId(),
        timestamp: Date.now(),
        command,
        result,
        undone: false,
      };
      setLog((prev) => [entry, ...prev]);
      setPhase({ name: 'idle' });
    } catch (err) {
      // Return to the card so the user can retry or cancel.
      setPhase(
        command.intent === 'UNKNOWN'
          ? { name: 'unknown', command }
          : { name: 'confirm', command },
      );
      setBanner({
        message: err instanceof AppApiError ? err.message : 'Write failed.',
        hint: err instanceof AppApiError ? err.hint : undefined,
        variant: 'error',
      });
    }
  }, []);

  const handleCancel = useCallback(() => {
    setPhase({ name: 'idle' });
    setBanner(null);
  }, []);

  // ---------------------------------------------------------------- undo ----
  const handleUndo = useCallback(async (entry: SessionLogRow) => {
    setLog((prev) =>
      prev.map((e) =>
        e.id === entry.id ? { ...e, undoing: true, undoError: undefined } : e,
      ),
    );
    try {
      await undoWrite(entry.result.undo);
      setLog((prev) =>
        prev.map((e) =>
          e.id === entry.id ? { ...e, undoing: false, undone: true } : e,
        ),
      );
    } catch (err) {
      setLog((prev) =>
        prev.map((e) =>
          e.id === entry.id
            ? {
                ...e,
                undoing: false,
                undoError:
                  err instanceof AppApiError
                    ? err.hint
                      ? `${err.message} — ${err.hint}`
                      : err.message
                    : 'Undo failed.',
              }
            : e,
        ),
      );
    }
  }, []);

  // -------------------------------------------------------------- health ----
  useEffect(() => {
    let cancelled = false;
    health().then((ok) => {
      if (!cancelled) setApiHealth(ok ? 'ok' : 'down');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Unsupported browser: permanent banner + disabled mic.
  useEffect(() => {
    if (!speech.supported) setBanner(SPEECH_ERROR_TEXT.UNSUPPORTED);
  }, [speech.supported]);

  const listening = phase.name === 'listening';
  const parsingTranscript = phase.name === 'parsing' ? phase.transcript : null;
  const micDisabled =
    !speech.supported ||
    phase.name === 'parsing' ||
    phase.name === 'writing';

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-line bg-surface/70">
        <div className="mx-auto max-w-5xl px-4 py-3 flex items-baseline justify-between">
          <h1 className="text-sm font-semibold uppercase tracking-[0.35em] text-lime">
            JARVIS VOICE
          </h1>
          <span className="text-[10px] uppercase tracking-[0.25em] text-dim">
            voice → notion
          </span>
        </div>
      </header>

      {/* Main */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-6 min-h-0">
        {/* Left column: mic + transcript + card */}
        <div className="flex flex-col gap-5 min-w-0">
          {banner && (
            <ErrorBanner
              message={banner.message}
              hint={banner.hint}
              variant={banner.variant}
              onDismiss={
                banner.variant === 'unsupported' ? undefined : () => setBanner(null)
              }
            />
          )}

          <div className="flex justify-center py-4">
            <MicButton
              listening={listening}
              disabled={micDisabled}
              disabledReason={
                !speech.supported
                  ? 'Web Speech API unavailable — use Chrome.'
                  : undefined
              }
              onStart={startListening}
              onStop={stopListening}
            />
          </div>

          <TranscriptDisplay
            listening={listening}
            interim={speech.interim}
            parsingTranscript={parsingTranscript}
          />

          {(phase.name === 'confirm' ||
            (phase.name === 'writing' && phase.command.intent !== 'UNKNOWN')) && (
            <ConfirmationCard
              key={
                phase.name === 'confirm'
                  ? phase.command.transcript
                  : phase.command.transcript + ':writing'
              }
              command={phase.command}
              busy={phase.name === 'writing'}
              onConfirm={handleConfirm}
              onCancel={handleCancel}
            />
          )}

          {phase.name === 'unknown' && (
            <UnknownCard
              command={phase.command}
              busy={false}
              onConfirm={handleConfirm}
              onCancel={handleCancel}
            />
          )}
        </div>

        {/* Right column: session log */}
        <div className="min-h-[16rem] lg:min-h-0">
          <SessionLog entries={log} onUndo={handleUndo} />
        </div>
      </main>

      <StatusBar health={apiHealth} />
    </div>
  );
}
