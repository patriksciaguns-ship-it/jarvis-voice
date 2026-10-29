import type { SessionLogEntry } from '@shared/types';

/** Client-only augmentation for per-entry undo state. */
export interface SessionLogRow extends SessionLogEntry {
  undoing?: boolean;
  undoError?: string;
}

interface SessionLogProps {
  entries: SessionLogRow[];
  onUndo: (entry: SessionLogRow) => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Right-side session log: every confirmed write, newest first, with undo. */
export function SessionLog({ entries, onUndo }: SessionLogProps) {
  return (
    <aside className="flex flex-col border border-line bg-surface/60 h-full min-h-0">
      <div className="border-b border-line px-4 py-2.5 flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-[0.3em] text-lime-dim">
          SESSION LOG
        </span>
        <span className="text-[10px] uppercase tracking-[0.2em] text-dim">
          {entries.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0">
        {entries.length === 0 ? (
          <div className="px-4 py-6 text-xs text-dim">
            <span className="text-dim/70">// no writes yet</span>
          </div>
        ) : (
          <ul>
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="jv-fade-in border-b border-line/70 px-4 py-3"
              >
                <div className="flex items-start gap-3">
                  <span className="text-[10px] tabular-nums text-dim pt-0.5 shrink-0">
                    {formatTime(entry.timestamp)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div
                      className={[
                        'text-sm break-words',
                        entry.undone
                          ? 'line-through text-dim'
                          : 'text-text',
                      ].join(' ')}
                    >
                      {entry.result.summary}
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      {entry.result.notionUrl && (
                        <a
                          href={entry.result.notionUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="text-[10px] uppercase tracking-[0.15em] text-lime-dim hover:text-lime"
                        >
                          notion ↗
                        </a>
                      )}
                      {entry.undone ? (
                        <span className="text-[10px] uppercase tracking-[0.2em] text-dim border border-line px-1.5 py-0.5">
                          UNDONE
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={entry.undoing}
                          onClick={() => onUndo(entry)}
                          className="text-[10px] uppercase tracking-[0.15em] text-dim hover:text-danger disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {entry.undoing ? 'undoing…' : 'undo'}
                        </button>
                      )}
                    </div>
                    {entry.undoError && (
                      <div className="mt-1 text-[10px] text-danger break-words">
                        ↳ {entry.undoError}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
