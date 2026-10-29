import { GOAL_DOMAINS, HOLDINGS_FIELDS, KNOWN_TICKERS } from '@shared/types';
import type { ParsedCommand } from '@shared/types';

interface IntentFieldsProps {
  command: ParsedCommand;
  onChange: (next: ParsedCommand) => void;
}

const labelClass =
  'block text-[10px] uppercase tracking-[0.2em] text-dim mb-1.5';
const inputClass =
  'w-full bg-bg border border-line px-3 py-2 text-sm text-text outline-none ' +
  'focus:border-lime-dim focus:ring-0 placeholder:text-dim/60 transition-colors';
const rowClass = 'grid grid-cols-2 gap-3';

function numOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Per-intent editable form controls. Shared by the confirmation-card EDIT mode
 * and the UNKNOWN manual-entry form. Presentational: emits an updated command.
 */
export function IntentFields({ command, onChange }: IntentFieldsProps) {
  switch (command.intent) {
    case 'PORTFOLIO_ADD': {
      const f = command.fields;
      const set = (patch: Partial<typeof f>) =>
        onChange({ ...command, fields: { ...f, ...patch } });
      return (
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Ticker</label>
            <input
              className={inputClass + ' uppercase'}
              list="jv-tickers"
              value={f.ticker}
              placeholder="e.g. NVDA"
              onChange={(e) => set({ ticker: e.target.value.toUpperCase() })}
            />
            <datalist id="jv-tickers">
              {KNOWN_TICKERS.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div className={rowClass}>
            <div>
              <label className={labelClass}>Shares</label>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={f.shares ?? ''}
                placeholder="—"
                onChange={(e) => set({ shares: numOrNull(e.target.value) })}
              />
            </div>
            <div>
              <label className={labelClass}>Price €</label>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={f.price ?? ''}
                placeholder="—"
                onChange={(e) => set({ price: numOrNull(e.target.value) })}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Amount € (or shares × price)</label>
            <input
              className={inputClass}
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={f.amount ?? ''}
              placeholder="—"
              onChange={(e) => set({ amount: numOrNull(e.target.value) })}
            />
          </div>
          <div>
            <label className={labelClass}>Note</label>
            <input
              className={inputClass}
              value={f.note ?? ''}
              placeholder="optional"
              onChange={(e) =>
                set({ note: e.target.value.trim() === '' ? null : e.target.value })
              }
            />
          </div>
        </div>
      );
    }

    case 'PORTFOLIO_UPDATE': {
      const f = command.fields;
      const set = (patch: Partial<typeof f>) =>
        onChange({ ...command, fields: { ...f, ...patch } });
      return (
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Ticker</label>
            <input
              className={inputClass + ' uppercase'}
              list="jv-tickers"
              value={f.ticker}
              placeholder="e.g. PLTR"
              onChange={(e) => set({ ticker: e.target.value.toUpperCase() })}
            />
            <datalist id="jv-tickers">
              {KNOWN_TICKERS.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div className={rowClass}>
            <div>
              <label className={labelClass}>Field</label>
              <select
                className={inputClass}
                value={f.field}
                onChange={(e) =>
                  set({ field: e.target.value as typeof f.field })
                }
              >
                {HOLDINGS_FIELDS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>New value</label>
              <input
                className={inputClass}
                value={f.newValue}
                placeholder="—"
                onChange={(e) => set({ newValue: e.target.value })}
              />
            </div>
          </div>
        </div>
      );
    }

    case 'DAILY_LOG': {
      const f = command.fields;
      return (
        <div>
          <label className={labelClass}>Daily planner entry</label>
          <textarea
            className={inputClass + ' resize-none'}
            rows={3}
            value={f.text}
            placeholder="What happened today…"
            onChange={(e) =>
              onChange({ ...command, fields: { text: e.target.value } })
            }
          />
        </div>
      );
    }

    case 'GOAL_UPDATE': {
      const f = command.fields;
      const set = (patch: Partial<typeof f>) =>
        onChange({ ...command, fields: { ...f, ...patch } });
      return (
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Domain</label>
            <select
              className={inputClass}
              value={f.domain}
              onChange={(e) =>
                set({ domain: e.target.value as typeof f.domain })
              }
            >
              {GOAL_DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Note</label>
            <textarea
              className={inputClass + ' resize-none'}
              rows={2}
              value={f.note}
              placeholder="Progress / update…"
              onChange={(e) => set({ note: e.target.value })}
            />
          </div>
        </div>
      );
    }

    case 'UNKNOWN':
      return null;
  }
}
