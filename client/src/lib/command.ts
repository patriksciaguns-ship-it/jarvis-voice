import {
  GOAL_DOMAINS,
  HOLDINGS_FIELDS,
  type Intent,
  type ParsedCommand,
} from '@shared/types';

/** The four intents the user can actually write to Notion. */
export const WRITABLE_INTENTS = [
  'PORTFOLIO_ADD',
  'PORTFOLIO_UPDATE',
  'DAILY_LOG',
  'GOAL_UPDATE',
] as const;
export type WritableIntent = (typeof WRITABLE_INTENTS)[number];

export function isWritableIntent(intent: Intent): intent is WritableIntent {
  return (WRITABLE_INTENTS as readonly string[]).includes(intent);
}

/**
 * Build an empty, well-typed ParsedCommand for a writable intent — used by the
 * manual-entry form and when switching intent inside it.
 */
export function emptyCommandForIntent(
  intent: WritableIntent,
  transcript: string,
): ParsedCommand {
  const base = { confidence: 1, transcript };
  switch (intent) {
    case 'PORTFOLIO_ADD':
      return {
        ...base,
        intent,
        fields: { ticker: '', shares: null, price: null, amount: null, note: null },
      };
    case 'PORTFOLIO_UPDATE':
      return {
        ...base,
        intent,
        fields: { ticker: '', field: HOLDINGS_FIELDS[0], newValue: '' },
      };
    case 'DAILY_LOG':
      return { ...base, intent, fields: { text: transcript } };
    case 'GOAL_UPDATE':
      return { ...base, intent, fields: { domain: GOAL_DOMAINS[0], note: '' } };
  }
}

/**
 * Client-side validation mirroring the required fields per writable intent.
 * CONFIRM stays disabled until this returns true.
 */
export function isValidCommand(command: ParsedCommand): boolean {
  switch (command.intent) {
    case 'PORTFOLIO_ADD': {
      const f = command.fields;
      if (!f.ticker.trim()) return false;
      const hasSharesAndPrice =
        f.shares != null && f.shares > 0 && f.price != null && f.price > 0;
      const hasAmount = f.amount != null && f.amount > 0;
      return hasSharesAndPrice || hasAmount;
    }
    case 'PORTFOLIO_UPDATE': {
      const f = command.fields;
      return (
        f.ticker.trim().length > 0 &&
        (HOLDINGS_FIELDS as readonly string[]).includes(f.field) &&
        f.newValue.trim().length > 0
      );
    }
    case 'DAILY_LOG':
      return command.fields.text.trim().length > 0;
    case 'GOAL_UPDATE': {
      const f = command.fields;
      return (
        (GOAL_DOMAINS as readonly string[]).includes(f.domain) &&
        f.note.trim().length > 0
      );
    }
    case 'UNKNOWN':
      return false;
  }
}

/** Human-readable summary of a command, used in headers / fallbacks. */
export function describeCommand(command: ParsedCommand): string {
  switch (command.intent) {
    case 'PORTFOLIO_ADD': {
      const f = command.fields;
      const total = f.amount ?? (f.shares != null && f.price != null ? f.shares * f.price : null);
      if (f.shares != null && f.price != null) {
        return `ADD ${f.shares} × ${f.ticker} @ €${f.price}${total != null ? ` = €${total}` : ''}`;
      }
      if (total != null) {
        return `ADD €${total} → ${f.ticker}${f.shares != null ? ` (${f.shares} shares)` : ''}`;
      }
      return `ADD ${f.ticker}`;
    }
    case 'PORTFOLIO_UPDATE':
      return `SET ${command.fields.ticker} ${command.fields.field} → ${command.fields.newValue}`;
    case 'DAILY_LOG':
      return `LOG "${command.fields.text}"`;
    case 'GOAL_UPDATE':
      return `${command.fields.domain} ← ${command.fields.note}`;
    case 'UNKNOWN':
      return command.transcript;
  }
}
