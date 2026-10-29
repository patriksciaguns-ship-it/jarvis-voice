// Realistic voice transcripts for evaluating the live classifier.
//
// Each case's `expected.intent` is the ground truth; `expected.fields` lists the
// key fields that should survive parsing (used for eyeballing / partial checks in
// the live suite). Field checks are intentionally loose — the live assertion in
// parse.test.ts gates on intent accuracy, since exact field text from a model is
// naturally variable.
import type { Intent } from '../../../shared/types';

export const TEST_SET: Array<{
  name: string;
  transcript: string;
  expected: { intent: Intent; fields?: Record<string, unknown> };
}> = [
  // --- PORTFOLIO_ADD -------------------------------------------------------
  {
    name: 'add-shares-and-price',
    transcript: 'add three shares of Micron at six hundred ten euros',
    expected: { intent: 'PORTFOLIO_ADD', fields: { ticker: 'MU', shares: 3, price: 610 } },
  },
  {
    name: 'add-amount-only',
    transcript: 'put two hundred euros into Marvell',
    expected: { intent: 'PORTFOLIO_ADD', fields: { ticker: 'MRVL', amount: 200 } },
  },
  {
    name: 'add-broadcom-shares-price',
    transcript: 'buy two shares of Broadcom at nine hundred euros',
    expected: { intent: 'PORTFOLIO_ADD', fields: { ticker: 'AVGO', shares: 2, price: 900 } },
  },
  {
    name: 'add-spelled-ticker',
    transcript: 'add one share of M U',
    expected: { intent: 'PORTFOLIO_ADD', fields: { ticker: 'MU', shares: 1 } },
  },

  // --- PORTFOLIO_UPDATE ----------------------------------------------------
  {
    name: 'update-verdict',
    transcript: 'change the Nvidia verdict to strong hold',
    expected: { intent: 'PORTFOLIO_UPDATE', fields: { ticker: 'NVDA', field: 'verdict' } },
  },
  {
    name: 'update-value',
    transcript: 'update SoFi value to one eighty',
    expected: { intent: 'PORTFOLIO_UPDATE', fields: { ticker: 'SOFI', field: 'value' } },
  },

  // --- DAILY_LOG -----------------------------------------------------------
  {
    name: 'daily-log-gym',
    transcript: 'log that I finished the english essay and hit the gym',
    expected: { intent: 'DAILY_LOG' },
  },
  {
    name: 'daily-log-intent-to-buy',
    // Confusable: mentions a stock + "buy", but it is a PLAN, not an executed buy.
    transcript: 'note down that I want to buy more Nvidia next week',
    expected: { intent: 'DAILY_LOG' },
  },

  // --- GOAL_UPDATE ---------------------------------------------------------
  {
    name: 'goal-golf',
    transcript: 'golf update: shot forty two on nine holes',
    expected: { intent: 'GOAL_UPDATE', fields: { domain: 'Golf' } },
  },
  {
    name: 'goal-capital',
    transcript: 'capital note: portfolio crossed four thousand euros',
    expected: { intent: 'GOAL_UPDATE', fields: { domain: 'Capital' } },
  },
  {
    name: 'goal-build',
    transcript: 'build progress: shipped the auth flow for jarvis today',
    expected: { intent: 'GOAL_UPDATE', fields: { domain: 'Build' } },
  },

  // --- UNKNOWN -------------------------------------------------------------
  {
    name: 'ambiguous-stocks',
    transcript: 'um so the thing with the stocks maybe',
    expected: { intent: 'UNKNOWN' },
  },
  {
    name: 'ambiguous-add-some',
    transcript: 'add some shares I guess',
    expected: { intent: 'UNKNOWN' },
  },
  {
    name: 'mumbled-fragment',
    transcript: 'buy the uh',
    expected: { intent: 'UNKNOWN' },
  },
  {
    name: 'unknown-ticker',
    transcript: 'add ten shares of Zorbtech',
    expected: { intent: 'UNKNOWN' },
  },
];
