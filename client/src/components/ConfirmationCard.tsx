import { useState } from 'react';
import type { ParsedCommand } from '@shared/types';
import { isValidCommand } from '../lib/command';
import { IntentFields } from './IntentFields';

interface ConfirmationCardProps {
  command: ParsedCommand;
  busy: boolean;
  onConfirm: (command: ParsedCommand) => void;
  onCancel: () => void;
}

/**
 * Per-intent confirmation card. Nothing is written without CONFIRM. EDIT
 * reveals inline typed fields with validation; CONFIRM writes the working
 * (possibly edited) command.
 */
export function ConfirmationCard({
  command,
  busy,
  onConfirm,
  onCancel,
}: ConfirmationCardProps) {
  // `draft` is the working command; the read-view derives from it so edits show.
  const [draft, setDraft] = useState<ParsedCommand>(command);
  const [editing, setEditing] = useState(false);

  const valid = isValidCommand(draft);
  const confidencePct = Math.round(command.confidence * 100);

  return (
    <div className="jv-slide-in w-full border border-line bg-surface">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="inline-block bg-lime text-black text-[10px] font-semibold uppercase tracking-[0.15em] px-2 py-1">
            {draft.intent}
          </span>
          {editing && (
            <span className="text-[10px] uppercase tracking-[0.25em] text-lime-dim">
              editing
            </span>
          )}
        </div>
        <span className="text-[10px] uppercase tracking-[0.2em] text-dim">
          conf {confidencePct}%
        </span>
      </div>

      {/* Body */}
      <div className="px-4 py-4">
        {editing ? (
          <IntentFields command={draft} onChange={setDraft} />
        ) : (
          <CommandReadout command={draft} />
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 border-t border-line px-4 py-3">
        <button
          type="button"
          disabled={busy || !valid}
          onClick={() => onConfirm(draft)}
          className={[
            'px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] border transition-colors',
            !valid || busy
              ? 'border-line text-dim cursor-not-allowed'
              : 'border-lime bg-lime text-black hover:bg-lime-dim cursor-pointer',
          ].join(' ')}
        >
          {busy ? 'WRITING…' : 'CONFIRM'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setEditing((v) => !v)}
          className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] border border-line text-text hover:border-lime-dim hover:text-lime disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          {editing ? 'DONE' : 'EDIT'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="ml-auto px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] border border-line text-dim hover:border-danger hover:text-danger disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          CANCEL
        </button>
      </div>

      {editing && !valid && (
        <div className="border-t border-line px-4 py-2 text-[10px] uppercase tracking-[0.2em] text-danger/80">
          required fields incomplete
        </div>
      )}
    </div>
  );
}

/** Read-only per-intent rendering of the command body. */
function CommandReadout({ command }: { command: ParsedCommand }) {
  switch (command.intent) {
    case 'PORTFOLIO_ADD': {
      const f = command.fields;
      // Always surface the total that will be written to the Amount column —
      // the user must confirm what actually lands in Notion.
      const total = f.amount ?? (f.shares != null && f.price != null ? f.shares * f.price : null);
      const headline =
        f.shares != null && f.price != null
          ? `ADD ${f.shares} × ${f.ticker} @ €${f.price}${total != null ? ` = €${total}` : ''}`
          : total != null
            ? `ADD €${total} → ${f.ticker}${f.shares != null ? ` (${f.shares} shares)` : ''}`
            : `ADD ${f.ticker || '—'}`;
      return (
        <div>
          <Headline>{headline}</Headline>
          {f.note && <Note>{f.note}</Note>}
        </div>
      );
    }
    case 'PORTFOLIO_UPDATE': {
      const f = command.fields;
      return (
        <Headline>
          SET {f.ticker || '—'}{' '}
          <span className="text-dim">{f.field}</span> →{' '}
          <span className="text-lime">{f.newValue || '—'}</span>
        </Headline>
      );
    }
    case 'DAILY_LOG': {
      const f = command.fields;
      return (
        <div>
          <div className="text-lg text-text leading-snug">
            <span className="text-dim">“</span>
            {f.text || '—'}
            <span className="text-dim">”</span>
          </div>
          <Note>→ today&apos;s Daily Planner</Note>
        </div>
      );
    }
    case 'GOAL_UPDATE': {
      const f = command.fields;
      return (
        <Headline>
          <span className="text-lime">{f.domain}</span>{' '}
          <span className="text-dim">←</span> {f.note || '—'}
        </Headline>
      );
    }
    case 'UNKNOWN':
      return <Headline>{command.transcript}</Headline>;
  }
}

function Headline({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-lg font-medium text-text leading-snug break-words">
      {children}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2 text-xs uppercase tracking-[0.2em] text-dim">
      {children}
    </div>
  );
}
