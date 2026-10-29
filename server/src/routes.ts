import { Router } from 'express';
import type { Request, Response } from 'express';
import { APIErrorCode, isNotionClientError } from '@notionhq/client';
import { INTENTS } from '../../shared/types';
import type {
  ApiError,
  ParsedCommand,
  UndoPayload,
  UndoSuccess,
  WriteSuccess,
} from '../../shared/types';
import { parseCommand } from './intent/parse';
import { validateWritableFields } from './validate';
import { isAppError } from './errors';
import {
  performUndo,
  writeDailyLog,
  writeGoalUpdate,
  writePortfolioAdd,
  writePortfolioUpdate,
} from './notion/writers';

export const router = Router();

function sendError(res: Response, status: number, error: string, hint?: string): void {
  const body: ApiError = { ok: false, error, ...(hint ? { hint } : {}) };
  res.status(status).json(body);
}

function sendCaught(res: Response, err: unknown, fallbackStatus: number, fallbackHint?: string): void {
  if (isAppError(err)) {
    sendError(res, err.status, err.message, err.hint);
    return;
  }
  console.error(err);
  const message = err instanceof Error ? err.message : String(err);
  sendError(res, fallbackStatus, message, fallbackHint);
}

// ---------------------------------------------------------------------------

router.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------

router.post('/api/parse-command', async (req: Request, res: Response) => {
  const transcript: unknown = req.body?.transcript;
  if (typeof transcript !== 'string' || transcript.trim() === '') {
    sendError(res, 400, 'Body must include a non-empty string `transcript`');
    return;
  }
  try {
    const command = await parseCommand(transcript);
    res.json(command);
  } catch (err) {
    console.error(err);
    const message = err instanceof Error ? err.message : String(err);
    sendError(res, 502, message, 'Anthropic API call failed — check ANTHROPIC_API_KEY and network');
  }
});

// ---------------------------------------------------------------------------

router.post('/api/notion/write', async (req: Request, res: Response) => {
  const command = req.body?.command as ParsedCommand | undefined;
  if (
    !command ||
    typeof command !== 'object' ||
    !(INTENTS as readonly string[]).includes((command as { intent?: string }).intent ?? '') ||
    typeof command.fields !== 'object' ||
    command.fields === null
  ) {
    sendError(res, 400, 'Body must include a `command` with a valid intent and fields');
    return;
  }
  if (command.intent === 'UNKNOWN') {
    sendError(res, 400, 'Cannot write an UNKNOWN command — use manual entry to pick an intent first');
    return;
  }
  const fieldError = validateWritableFields(command);
  if (fieldError) {
    sendError(res, 400, fieldError, 'Fill in the missing fields (Edit / manual entry) and confirm again');
    return;
  }

  try {
    let result: WriteSuccess;
    switch (command.intent) {
      case 'PORTFOLIO_ADD':
        result = await writePortfolioAdd(command.fields);
        break;
      case 'PORTFOLIO_UPDATE':
        result = await writePortfolioUpdate(command.fields);
        break;
      case 'DAILY_LOG':
        result = await writeDailyLog(command.fields);
        break;
      case 'GOAL_UPDATE':
        result = await writeGoalUpdate(command.fields);
        break;
    }
    res.json(result);
  } catch (err) {
    // A Notion object_not_found on a write almost always means the target page
    // isn't shared with the integration — give the actual fix, not a generic one.
    if (isNotionClientError(err) && err.code === APIErrorCode.ObjectNotFound) {
      sendCaught(
        res,
        err,
        502,
        'The target page is not shared with the integration — in Notion open the page → ••• → Connections → Add connection → Jarvis',
      );
      return;
    }
    sendCaught(res, err, 502, 'Notion write failed — check NOTION_TOKEN and the target page ids');
  }
});

// ---------------------------------------------------------------------------

router.post('/api/notion/undo', async (req: Request, res: Response) => {
  const undo = req.body?.undo as UndoPayload | undefined;
  const validArchive =
    undo?.kind === 'archive_blocks' &&
    Array.isArray(undo.blockIds) &&
    undo.blockIds.every((id) => typeof id === 'string');
  const validRestore = undo?.kind === 'restore_table_row' && typeof undo.blockId === 'string';
  if (!validArchive && !validRestore) {
    sendError(res, 400, 'Body must include an `undo` payload of kind archive_blocks or restore_table_row');
    return;
  }

  try {
    await performUndo(undo as UndoPayload);
    const body: UndoSuccess = { ok: true };
    res.json(body);
  } catch (err) {
    sendCaught(res, err, 502, 'Notion undo failed — the block may already be deleted');
  }
});
