interface TranscriptDisplayProps {
  listening: boolean;
  interim: string;
  /** Final transcript being parsed; shows a PARSING… status. */
  parsingTranscript: string | null;
}

/** Terminal-style live transcript line with a blinking block cursor. */
export function TranscriptDisplay({
  listening,
  interim,
  parsingTranscript,
}: TranscriptDisplayProps) {
  const active = listening || parsingTranscript !== null;

  return (
    <div className="w-full min-h-[3.25rem] border border-line bg-surface/60 px-4 py-3 font-mono">
      <div className="flex items-start gap-2 text-sm leading-relaxed">
        <span className="text-lime shrink-0 select-none">❯</span>
        <div className="flex-1 break-words">
          {parsingTranscript !== null ? (
            <span className="text-text">{parsingTranscript}</span>
          ) : listening ? (
            <span className="text-text">
              {interim || <span className="text-dim">listening…</span>}
              <span className="jv-cursor align-baseline" />
            </span>
          ) : (
            <span className="text-dim">
              awaiting command
              <span className="jv-cursor align-baseline" />
            </span>
          )}
        </div>
      </div>
      {parsingTranscript !== null && (
        <div className="mt-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-lime-dim">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-lime animate-pulse" />
          PARSING…
        </div>
      )}
      {!active && (
        <div className="mt-2 text-[10px] uppercase tracking-[0.3em] text-dim/70">
          idle
        </div>
      )}
    </div>
  );
}
