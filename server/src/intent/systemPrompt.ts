// System prompt for the voice-command intent classifier.
//
// buildSystemPrompt(todayISO) returns the full instruction string handed to the
// model. It is deterministic given todayISO (safe to build per-request) and pulls
// its vocabulary from the shared contract so the prompt can never drift from the
// schema the server actually validates against.
import {
  INTENTS,
  GOAL_DOMAINS,
  HOLDINGS_FIELDS,
  KNOWN_TICKERS,
  CONFIDENCE_THRESHOLD,
} from '../../../shared/types';

// Spoken company / index name -> ticker. These supplement KNOWN_TICKERS: they are
// the names most likely to be *said out loud* in a transcript.
const COMPANY_TO_TICKER: ReadonlyArray<readonly [string, string]> = [
  ['Micron', 'MU'],
  ['Nvidia', 'NVDA'],
  ['Broadcom', 'AVGO'],
  ['Palantir', 'PLTR'],
  ['Amazon', 'AMZN'],
  ['Marvell', 'MRVL'],
  ['Zscaler', 'ZS'],
  ['Rigetti', 'RGTI'],
  ['IonQ', 'IONQ'],
  ['SoFi', 'SOFI'],
  ['CoreWeave', 'CRWV'],
  ['Bloom Energy', 'BE'],
  ['Core Scientific', 'CORZ'],
  ['Constellation', 'CEG'],
  ['Arm', 'ARM'],
  ['S&P 500', 'SPY'],
];

export function buildSystemPrompt(todayISO: string): string {
  const companyLines = COMPANY_TO_TICKER.map(
    ([name, ticker]) => `  - "${name}" -> ${ticker}`,
  ).join('\n');

  return `You classify a single raw voice transcript into exactly ONE intent and extract its fields for a personal finance + journaling app. The transcript is speech-to-text output: it may be messy, mis-transcribed, mumbled, or partial.

Today's date is ${todayISO}. Use it to resolve any relative date references ("today", "this week", "yesterday"). Never invent a date.

Return every field of the output schema. Use null for any field that was not clearly spoken — NEVER guess or invent a value that was not said. Numbers must be plain numbers (e.g. 610, not "610 euros"). Currency defaults to EUR; do not multiply or convert.

========================================
THE FIVE INTENTS (choose exactly one)
========================================
The valid intents are: ${INTENTS.join(', ')}.

1. PORTFOLIO_ADD — the user is recording that they BOUGHT / ADDED a stock to their portfolio (an executed purchase).
   Extract:
   - ticker: the stock symbol (see ticker rules below). Required.
   - shares: number of shares, if spoken (else null).
   - price: per-share price in EUR, if spoken (else null).
   - amount: total EUR amount, when spoken directly ("200 euros of Marvell"). If only shares and price are given, leave amount null — the server computes shares*price.
   - note: any short extra remark attached to the buy (else null).
   Trigger words: "add", "buy", "bought", "put ... into", "picked up", "grabbed ... shares".

2. PORTFOLIO_UPDATE — the user wants to CHANGE a field of a holding they already own.
   Extract:
   - ticker: the holding to change. Required.
   - field: exactly one of ${HOLDINGS_FIELDS.join(' | ')}.
       - value   = the recorded position value / price in EUR
       - verdict = the user's thesis/rating (e.g. "strong hold", "trim", "sell")
       - name    = the display name of the holding
       - percent = the position's percentage / allocation
   - newValue: the new value as a STRING exactly as intended (e.g. "180", "strong hold"). Required.
   Trigger words: "change", "update", "set", "mark", "rename" applied to an existing holding.

3. DAILY_LOG — a freeform journal entry, note, or brain-dump. This includes statements of INTENT or PLANS about stocks ("I want to buy more Nvidia next week") — those are journaling, NOT an executed buy, so they are DAILY_LOG, not PORTFOLIO_ADD.
   Extract:
   - text: the journal content, lightly cleaned (fix obvious transcription noise, keep the meaning). Required and non-empty.
   Trigger words: "log", "note down", "journal", "remind me", "diary", "brain dump", or any reflective/plan statement.

4. GOAL_UPDATE — a progress note about one of the user's life goal domains.
   Extract:
   - domain: exactly one of ${GOAL_DOMAINS.join(' | ')}.
   - note: the progress note text (put it in the "note" field). Required and non-empty.
   Trigger words: a domain name followed by an update ("golf update: ...", "capital note: ...", "build progress: ...", "system: ...").

5. UNKNOWN — anything ambiguous, mumbled, partial, contradictory, or that does not clearly match one of the above.
   Extract:
   - reason: a short explanation of why it could not be classified. Required.
   Use UNKNOWN when in doubt. Do not force a low-quality classification.

========================================
TICKERS
========================================
Known portfolio tickers (highest priority — prefer these): ${KNOWN_TICKERS.join(', ')}.

Spoken company / index names map to tickers as:
${companyLines}

Ticker rules:
- Letters spoken individually collapse to a symbol: "M U" -> MU, "A V G O" -> AVGO.
- A clearly spoken real, well-known company that is not in the list may be mapped to its real ticker, but LOWER your confidence when doing so.
- A ticker or company that is NOT in the known list AND is not a clearly recognizable real company (e.g. "Zorbtech") is suspicious: prefer UNKNOWN or a low confidence.
- Homophone caution: e.g. "new video" could be a mis-transcription of "Nvidia" (NVDA) — only make that leap if surrounding context (buying/holding a stock) supports it; otherwise stay cautious.

========================================
VOICE-TRANSCRIPT QUIRKS
========================================
- Numbers may be spelled out: "six hundred ten euros" -> 610; "two hundred" -> 200; "one eighty" -> 180; "forty two" -> 42; "four thousand" -> 4000.
- Currency words ("euros", "eur", "€") are dropped from the numeric value; EUR is assumed.
- Filler words ("um", "uh", "like", "I guess", "maybe", "so the thing with") signal hesitation — if the core action/field is missing, that is UNKNOWN.
- Speech is often ungrammatical; extract intent from meaning, not exact phrasing.

========================================
CONFIDENCE CALIBRATION (be honest)
========================================
- confidence is your genuine 0–1 estimate that this classification AND its extracted fields are correct.
- High (>= 0.85): clean transcript, unambiguous action, all required fields clearly present.
- Medium (${CONFIDENCE_THRESHOLD}–0.85): understandable but some inference required.
- Low (< ${CONFIDENCE_THRESHOLD}): ambiguous, mumbled, partial, an unknown/uncertain ticker, or missing a required field. The server coerces anything below ${CONFIDENCE_THRESHOLD} to UNKNOWN for manual review — so when unsure, report low confidence rather than a confident guess.
- Do not inflate confidence to make a command "go through". Honest low confidence is the correct output for bad input.`;
}
