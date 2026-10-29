// Intent parsing: model call + pure validation/coercion.
//
// `parseCommand(transcript)` is the contract the backend imports. `mapRawToCommand`
// is the pure, I/O-free core that turns a raw model output into a validated,
// discriminated-union ParsedCommand — it is where all the business rules live and
// is what the offline test suite exercises.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  CONFIDENCE_THRESHOLD,
  GOAL_DOMAINS,
  HOLDINGS_FIELDS,
  type ParsedCommand,
  type HoldingsField,
  type GoalDomain,
} from '../../../shared/types';
import { RawParseSchema, type RawParse } from './schema';
import { buildSystemPrompt } from './systemPrompt';

// ---------------------------------------------------------------------------
// Pure coercion helpers
// ---------------------------------------------------------------------------

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/** A number the app can use: finite and strictly positive, else null. */
function posNum(n: number | null): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeTicker(t: string | null): string | null {
  if (!t) return null;
  const v = t.trim().toUpperCase();
  return v.length > 0 ? v : null;
}

function cleanStr(s: string | null): string | null {
  if (!s) return null;
  const v = s.trim();
  return v.length > 0 ? v : null;
}

function normalizeField(f: string | null): HoldingsField | null {
  if (!f) return null;
  const v = f.trim().toLowerCase();
  return (HOLDINGS_FIELDS as readonly string[]).includes(v)
    ? (v as HoldingsField)
    : null;
}

function normalizeDomain(d: string | null): GoalDomain | null {
  if (!d) return null;
  const v = d.trim().toLowerCase();
  return GOAL_DOMAINS.find((g) => g.toLowerCase() === v) ?? null;
}

// ---------------------------------------------------------------------------
// mapRawToCommand — PURE. No I/O. All validation + coercion.
// ---------------------------------------------------------------------------

export function mapRawToCommand(raw: RawParse, transcript: string): ParsedCommand {
  const confidence = clamp01(raw.confidence);

  const unknown = (reason: string): ParsedCommand => ({
    intent: 'UNKNOWN',
    confidence,
    transcript,
    fields: { reason },
  });

  // Model itself gave up.
  if (raw.intent === 'UNKNOWN') {
    return unknown(cleanStr(raw.reason) ?? 'Command could not be classified.');
  }

  // Confidence gate: below threshold is routed to manual review as UNKNOWN.
  if (confidence < CONFIDENCE_THRESHOLD) {
    return unknown(
      `Low confidence (${confidence.toFixed(2)} < ${CONFIDENCE_THRESHOLD}) for ${raw.intent}; needs manual review.`,
    );
  }

  const ticker = normalizeTicker(raw.ticker);
  const shares = posNum(raw.shares);
  const price = posNum(raw.price);
  let amount = posNum(raw.amount);
  if (amount === null && shares !== null && price !== null) {
    amount = shares * price;
  }

  switch (raw.intent) {
    case 'PORTFOLIO_ADD': {
      if (!ticker) return unknown('PORTFOLIO_ADD is missing a ticker.');
      if (shares === null && price === null && amount === null) {
        return unknown(
          'PORTFOLIO_ADD needs at least one of shares, price, or amount.',
        );
      }
      return {
        intent: 'PORTFOLIO_ADD',
        confidence,
        transcript,
        fields: { ticker, shares, price, amount, note: cleanStr(raw.note) },
      };
    }

    case 'PORTFOLIO_UPDATE': {
      const field = normalizeField(raw.field);
      const newValue = cleanStr(raw.newValue);
      if (!ticker) return unknown('PORTFOLIO_UPDATE is missing a ticker.');
      if (!field) {
        return unknown('PORTFOLIO_UPDATE is missing a valid field to change.');
      }
      if (!newValue) return unknown('PORTFOLIO_UPDATE is missing a new value.');
      return {
        intent: 'PORTFOLIO_UPDATE',
        confidence,
        transcript,
        fields: { ticker, field, newValue },
      };
    }

    case 'DAILY_LOG': {
      const text = cleanStr(raw.text);
      if (!text) return unknown('DAILY_LOG has no text content.');
      return {
        intent: 'DAILY_LOG',
        confidence,
        transcript,
        fields: { text },
      };
    }

    case 'GOAL_UPDATE': {
      const domain = normalizeDomain(raw.domain);
      // Model is asked to put the note in `note`; fall back to `text` defensively.
      const note = cleanStr(raw.note) ?? cleanStr(raw.text);
      if (!domain) {
        return unknown('GOAL_UPDATE is missing a valid goal domain.');
      }
      if (!note) return unknown('GOAL_UPDATE has no progress note.');
      return {
        intent: 'GOAL_UPDATE',
        confidence,
        transcript,
        fields: { domain, note },
      };
    }

    default:
      // Exhaustiveness guard — unreachable given the enum, but keeps this total.
      return unknown('Unrecognized intent.');
  }
}

// ---------------------------------------------------------------------------
// parseCommand — the network-facing entry point (contract for the backend).
// ---------------------------------------------------------------------------

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Lazily constructed once; reads ANTHROPIC_API_KEY from the environment.
  if (!client) client = new Anthropic();
  return client;
}

export async function parseCommand(transcript: string): Promise<ParsedCommand> {
  const response = await getClient().messages.parse({
    model: process.env.ANTHROPIC_MODEL ?? 'claude-opus-4-8',
    max_tokens: 1024,
    output_config: {
      effort: 'low',
      format: zodOutputFormat(RawParseSchema),
    },
    // en-CA gives YYYY-MM-DD in *local* time — writers stamp local dates too,
    // so the model and the written rows agree near midnight.
    system: buildSystemPrompt(new Date().toLocaleDateString('en-CA')),
    messages: [{ role: 'user', content: transcript }],
  });

  const raw = response.parsed_output;
  if (!raw) {
    throw new Error(
      `Intent parse produced no structured output (stop_reason=${response.stop_reason}). ` +
        'Likely a refusal or a max_tokens cutoff.',
    );
  }

  return mapRawToCommand(raw, transcript);
}
