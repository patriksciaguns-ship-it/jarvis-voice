import path from 'node:path';
import dotenv from 'dotenv';
import { AppError } from './errors';

// server/src -> project root. import.meta.dirname requires Node >= 20.11 (we run Node 22).
export const projectRoot = path.resolve(import.meta.dirname, '..', '..');

// Load .env from the project root. Non-empty .env values OVERRIDE the shell
// (a stale exported ANTHROPIC_API_KEY must not shadow a fresh key in .env);
// empty/absent .env entries fall back to whatever the shell exports.
const parsed = dotenv.config({ path: path.join(projectRoot, '.env'), processEnv: {} }).parsed ?? {};
for (const [key, value] of Object.entries(parsed)) {
  if (value.trim() !== '') process.env[key] = value;
}

/**
 * Read a required environment variable, throwing a structured error with an
 * actionable hint when it is missing or empty.
 */
export function requireEnv(name: string, hint?: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new AppError(`Missing required environment variable ${name}`, {
      status: 500,
      hint:
        hint ??
        `Set ${name} in ${path.join(projectRoot, '.env')} or export it in your shell.`,
    });
  }
  return value.trim();
}

// Read AFTER dotenv.config so .env values are merged into process.env.
export const config = {
  notionToken: process.env.NOTION_TOKEN ?? '',
  portfolioPageId: process.env.NOTION_PORTFOLIO_PAGE_ID ?? '',
  dailyPageId: process.env.NOTION_DAILY_PAGE_ID ?? '',
  /** May be empty until `npm run setup` has been run — use goalsPageId() to access. */
  goalsPageIdRaw: process.env.NOTION_GOALS_PAGE_ID ?? '',
  port: Number(process.env.PORT || 3001),
  anthropicModel: process.env.ANTHROPIC_MODEL ?? 'claude-opus-4-8',
} as const;

/**
 * The Goals page id, or a structured 400 error telling the user how to
 * configure it.
 */
export function goalsPageId(): string {
  if (!config.goalsPageIdRaw) {
    throw new AppError('Goals page is not configured (NOTION_GOALS_PAGE_ID is unset)', {
      status: 400,
      hint: 'Run `npm run setup` to create the 2026 Goals page and configure NOTION_GOALS_PAGE_ID',
    });
  }
  return config.goalsPageIdRaw;
}
