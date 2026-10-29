// Flat structured-output schema for the intent classifier.
//
// This is the shape the model is asked to emit (one flat object, every field
// always present, nullable where not applicable). We deliberately keep it
// constraint-free (no min/max/regex) so it is structured-outputs-compatible —
// the API strips those anyway; real validation/coercion lives in parse.ts.
//
// zod is imported from the `zod/v4` subpath (zod 3.25 ships both v3 at the root
// and v4 here) so the schema type matches what `zodOutputFormat` expects — that
// helper imports `zod/v4` internally. Mixing v3 (root `zod`) here would fail to
// satisfy its `z.ZodType` constraint.
import { z } from 'zod/v4';
import { INTENTS, GOAL_DOMAINS, HOLDINGS_FIELDS } from '../../../shared/types';

export const RawParseSchema = z.object({
  /** One of the five intents. */
  intent: z.enum([...INTENTS]),
  /** Model's self-reported confidence, 0–1. Clamped + threshold-checked in code. */
  confidence: z.number(),

  // PORTFOLIO_ADD / PORTFOLIO_UPDATE
  ticker: z.string().nullable(),
  // PORTFOLIO_ADD
  shares: z.number().nullable(),
  price: z.number().nullable(),
  amount: z.number().nullable(),
  note: z.string().nullable(),

  // PORTFOLIO_UPDATE
  field: z.enum([...HOLDINGS_FIELDS]).nullable(),
  newValue: z.string().nullable(),

  // DAILY_LOG
  text: z.string().nullable(),

  // GOAL_UPDATE
  domain: z.enum([...GOAL_DOMAINS]).nullable(),

  // UNKNOWN
  reason: z.string().nullable(),
});

export type RawParse = z.infer<typeof RawParseSchema>;
