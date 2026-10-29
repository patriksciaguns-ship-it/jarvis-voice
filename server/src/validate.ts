import { GOAL_DOMAINS, HOLDINGS_FIELDS } from '../../shared/types';
import type { ParsedCommand } from '../../shared/types';

function nonEmpty(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== '';
}

function positive(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

/**
 * Server-side guard mirroring the client's isValidCommand: the write endpoint
 * must reject incomplete commands itself rather than trusting the client
 * (a direct API call must not be able to write a blank row).
 * Returns an error message, or null when the fields are writable.
 */
export function validateWritableFields(command: ParsedCommand): string | null {
  switch (command.intent) {
    case 'PORTFOLIO_ADD': {
      const f = command.fields as Partial<typeof command.fields>;
      if (!nonEmpty(f.ticker)) return 'PORTFOLIO_ADD requires a ticker';
      if (!positive(f.amount) && !(positive(f.shares) && positive(f.price))) {
        return 'PORTFOLIO_ADD requires an amount, or both shares and price';
      }
      return null;
    }
    case 'PORTFOLIO_UPDATE': {
      const f = command.fields as Partial<typeof command.fields>;
      if (!nonEmpty(f.ticker)) return 'PORTFOLIO_UPDATE requires a ticker';
      if (!(HOLDINGS_FIELDS as readonly string[]).includes(f.field ?? '')) {
        return `PORTFOLIO_UPDATE field must be one of: ${HOLDINGS_FIELDS.join(', ')}`;
      }
      if (!nonEmpty(f.newValue)) return 'PORTFOLIO_UPDATE requires a newValue';
      return null;
    }
    case 'DAILY_LOG':
      return nonEmpty((command.fields as { text?: unknown }).text)
        ? null
        : 'DAILY_LOG requires non-empty text';
    case 'GOAL_UPDATE': {
      const f = command.fields as Partial<typeof command.fields>;
      if (!(GOAL_DOMAINS as readonly string[]).includes(f.domain ?? '')) {
        return `GOAL_UPDATE domain must be one of: ${GOAL_DOMAINS.join(', ')}`;
      }
      return nonEmpty(f.note) ? null : 'GOAL_UPDATE requires a non-empty note';
    }
    case 'UNKNOWN':
      return 'Cannot write an UNKNOWN command';
  }
}
