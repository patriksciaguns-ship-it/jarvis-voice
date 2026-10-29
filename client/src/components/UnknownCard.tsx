import { useState } from 'react';
import type { ParsedCommand } from '@shared/types';
import {
  emptyCommandForIntent,
  isValidCommand,
  WRITABLE_INTENTS,
  type WritableIntent,
} from '../lib/command';
import { IntentFields } from './IntentFields';

interface UnknownCardProps {
  /** The UNKNOWN command returned by the parser. */
  command: Extract<ParsedCommand, { intent: 'UNKNOWN' }>;
  busy: boolean;
  onConfirm: (command: ParsedCommand) => void;
  onCancel: () => void;
}

const INTENT_LABEL: Record<WritableIntent, string> = {
  PORTFOLIO_ADD: 'Portfolio · Add',
  PORTFOLIO_UPDATE: 'Portfolio · Update',
  DAILY_LOG: 'Daily Log',
  GOAL_UPDATE: 'Goal Update',
};

/**
 * Fallback for intent UNKNOWN: shows the raw transcript + reason and a manual
 * entry form that builds a valid ParsedCommand for one of the writable intents.
 */
export function UnknownCard({
  command,
  busy,
  onConfirm,
  onCancel,
}: UnknownCardProps) {
  const [draft, setDraft] = useState<ParsedCommand>(() =>
    emptyCommandForIntent(WRITABLE_INTENTS[0], command.transcript),
  );

  const selectedIntent = draft.intent as WritableIntent;
  const valid = isValidCommand(draft);

  const changeIntent = (intent: WritableIntent) => {
    setDraft(emptyCommandForIntent(intent, command.transcript));
  };

  return (
    <div className="jv-slide-in w-full border border-line bg-surface">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="inline-block border border-danger/60 text-danger text-[10px] font-semibold uppercase tracking-[0.15em] px-2 py-1">
          UNKNOWN
        </span>
        <span className="text-[10px] uppercase tracking-[0.2em] text-dim">
          manual entry
        </span>
      </div>

      {/* Raw transcript + reason */}
      <div className="px-4 py-4 border-b border-line">
        <div className="text-[10px] uppercase tracking-[0.25em] text-dim mb-1.5">
          heard
        </div>
        <div className="text-sm text-text break-words">
          <span className="text-lime select-none">❯ </span>
          {command.transcript || <span className="text-dim">(nothing)</span>}
        </div>
        {command.fields.reason && (
          <div className="mt-2 text-xs text-dim break-words">
            ↳ {command.fields.reason}
          </div>
        )}
      </div>

      {/* Manual entry form */}
      <div className="px-4 py-4 space-y-3">
        <div>
          <label className="block text-[10px] uppercase tracking-[0.2em] text-dim mb-1.5">
            Intent
          </label>
          <select
            className="w-full bg-bg border border-line px-3 py-2 text-sm text-text outline-none focus:border-lime-dim transition-colors"
            value={selectedIntent}
            onChange={(e) => changeIntent(e.target.value as WritableIntent)}
          >
            {WRITABLE_INTENTS.map((intent) => (
              <option key={intent} value={intent}>
                {INTENT_LABEL[intent]}
              </option>
            ))}
          </select>
        </div>
        <IntentFields command={draft} onChange={setDraft} />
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
          onClick={onCancel}
          className="ml-auto px-4 py-2 text-xs font-semibold uppercase tracking-[0.15em] border border-line text-dim hover:border-danger hover:text-danger disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          CANCEL
        </button>
      </div>

      {!valid && (
        <div className="border-t border-line px-4 py-2 text-[10px] uppercase tracking-[0.2em] text-danger/80">
          required fields incomplete
        </div>
      )}
    </div>
  );
}
