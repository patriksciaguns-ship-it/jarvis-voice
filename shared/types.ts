// Shared contract between client, server, and intent layer.
// Every workspace imports these types — never redefine them locally.

export const INTENTS = [
  'PORTFOLIO_ADD',
  'PORTFOLIO_UPDATE',
  'DAILY_LOG',
  'GOAL_UPDATE',
  'UNKNOWN',
] as const;
export type Intent = (typeof INTENTS)[number];

export const GOAL_DOMAINS = ['Golf', 'Capital', 'Build', 'System'] as const;
export type GoalDomain = (typeof GOAL_DOMAINS)[number];

// Columns of the Holdings table that PORTFOLIO_UPDATE may change.
export const HOLDINGS_FIELDS = ['value', 'verdict', 'name', 'percent'] as const;
export type HoldingsField = (typeof HOLDINGS_FIELDS)[number];

// Parses below this confidence are coerced to UNKNOWN for manual review.
export const CONFIDENCE_THRESHOLD = 0.6;

// Tickers currently in the portfolio — vocabulary hints for the parser.
export const KNOWN_TICKERS = [
  'SPY', 'VOO', 'AMZN', 'PLTR', 'NVDA', 'CORZ', 'AVGO', 'MU', 'SOFI',
  'CRWV', 'BE', 'MRVL', 'ZS', 'ARM', 'RGTI', 'CEG', 'IONQ',
] as const;

// ---------------------------------------------------------------------------
// Parsed commands
// ---------------------------------------------------------------------------

export interface PortfolioAddFields {
  ticker: string;
  /** Number of shares, if spoken. */
  shares: number | null;
  /** Per-share price in EUR, if spoken. */
  price: number | null;
  /** Total amount in EUR — either spoken directly ("200 euros of Marvell") or shares×price. */
  amount: number | null;
  note: string | null;
}

export interface PortfolioUpdateFields {
  ticker: string;
  field: HoldingsField;
  newValue: string;
}

export interface DailyLogFields {
  text: string;
}

export interface GoalUpdateFields {
  domain: GoalDomain;
  note: string;
}

export interface UnknownFields {
  /** Short explanation of why the command couldn't be classified. */
  reason: string | null;
}

interface CommandBase {
  /** 0–1; already threshold-checked by the server (< CONFIDENCE_THRESHOLD ⇒ UNKNOWN). */
  confidence: number;
  /** The raw voice transcript this command was parsed from. */
  transcript: string;
}

export type ParsedCommand =
  | (CommandBase & { intent: 'PORTFOLIO_ADD'; fields: PortfolioAddFields })
  | (CommandBase & { intent: 'PORTFOLIO_UPDATE'; fields: PortfolioUpdateFields })
  | (CommandBase & { intent: 'DAILY_LOG'; fields: DailyLogFields })
  | (CommandBase & { intent: 'GOAL_UPDATE'; fields: GoalUpdateFields })
  | (CommandBase & { intent: 'UNKNOWN'; fields: UnknownFields });

// ---------------------------------------------------------------------------
// API shapes
// ---------------------------------------------------------------------------

/** POST /api/parse-command */
export interface ParseRequest {
  transcript: string;
}
export type ParseResponse = ParsedCommand;

/** POST /api/notion/write — only called after the user confirms the card. */
export interface WriteRequest {
  command: ParsedCommand;
}

/** How to reverse a write. Returned by write, echoed back verbatim to undo. */
export type UndoPayload =
  | { kind: 'archive_blocks'; blockIds: string[] }
  | {
      kind: 'restore_table_row';
      blockId: string;
      /** Notion table_row cells snapshot (rich_text[][]) taken before the update. */
      previousCells: unknown;
    };

export interface WriteSuccess {
  ok: true;
  /** Human-readable description of what was written, for the session log. */
  summary: string;
  notionUrl: string;
  undo: UndoPayload;
}

/** POST /api/notion/undo */
export interface UndoRequest {
  undo: UndoPayload;
}
export interface UndoSuccess {
  ok: true;
}

/** Error body for any non-2xx API response. */
export interface ApiError {
  ok: false;
  error: string;
  /** Actionable next step, e.g. "run npm run setup to configure NOTION_GOALS_PAGE_ID". */
  hint?: string;
}

export type WriteResponse = WriteSuccess | ApiError;
export type UndoResponse = UndoSuccess | ApiError;

// ---------------------------------------------------------------------------
// Client session log
// ---------------------------------------------------------------------------

export interface SessionLogEntry {
  id: string;
  timestamp: number;
  command: ParsedCommand;
  result: WriteSuccess;
  undone: boolean;
}
