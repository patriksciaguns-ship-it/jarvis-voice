import { isFullBlock } from '@notionhq/client';
import type { TableRowBlockObjectResponse } from '@notionhq/client';
import type {
  DailyLogFields,
  GoalUpdateFields,
  HoldingsField,
  PortfolioAddFields,
  PortfolioUpdateFields,
  UndoPayload,
  WriteSuccess,
} from '../../../shared/types';
import { config, goalsPageId } from '../config';
import { AppError } from '../errors';
import { notion, mutate } from './client';
import {
  findHeadingContaining,
  findTableByHeader,
  listAllChildren,
  retryOnStale,
  rowPlainText,
} from './blocks';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

type RichTextCell = Array<{ type: 'text'; text: { content: string } }>;

/** One rich_text cell (or [] for an empty cell). */
function cell(content: string): RichTextCell {
  return content === '' ? [] : [{ type: 'text', text: { content } }];
}

function notionPageUrl(pageId: string): string {
  return `https://www.notion.so/${pageId.replace(/-/g, '')}`;
}

/** 'Jul 9, 2026' style. */
function longDate(d = new Date()): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** 'Jul 9' style. */
function shortDate(d = new Date()): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** 'HH:MM' 24h local time. */
function clockTime(d = new Date()): string {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** '€1830' / '€610.50' — no trailing .00 on whole amounts. */
function euro(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? `€${rounded}` : `€${rounded.toFixed(2)}`;
}

/** Best-effort ticker → company-name mapping for the Recent Buys "Name" column. */
const TICKER_NAMES: Record<string, string> = {
  SPY: 'SPDR S&P 500 ETF',
  VOO: 'Vanguard S&P 500 ETF',
  AMZN: 'Amazon',
  PLTR: 'Palantir',
  NVDA: 'NVIDIA',
  CORZ: 'Core Scientific',
  AVGO: 'Broadcom',
  MU: 'Micron Technology',
  SOFI: 'SoFi Technologies',
  CRWV: 'CoreWeave',
  BE: 'Bloom Energy',
  MRVL: 'Marvell Technology',
  ZS: 'Zscaler',
  ARM: 'Arm Holdings',
  RGTI: 'Rigetti Computing',
  CEG: 'Constellation Energy',
  IONQ: 'IonQ',
};

const HOLDINGS_COLUMN_INDEX: Record<HoldingsField, number> = {
  name: 1,
  value: 2,
  percent: 3,
  verdict: 4,
};

/** Keep Holdings column formatting consistent: bare numbers get €/% affixes. */
function normalizeHoldingsValue(field: HoldingsField, raw: string): string {
  const v = raw.trim();
  const bareNumber = /^[0-9]+([.,][0-9]+)?$/.test(v);
  if (field === 'value' && bareNumber) return `€${v}`;
  if (field === 'percent' && bareNumber) return `${v}%`;
  return v;
}

// ---------------------------------------------------------------------------
// PORTFOLIO_ADD — append a row to the Recent Buys table
// ---------------------------------------------------------------------------

export async function writePortfolioAdd(fields: PortfolioAddFields): Promise<WriteSuccess> {
  const ticker = fields.ticker.toUpperCase();
  const amount =
    fields.amount ?? (fields.shares != null && fields.price != null ? fields.shares * fields.price : null);

  // Record the share count even when only an amount was spoken — Recent Buys
  // has no shares column, so dropping it here would lose it entirely.
  const detail =
    fields.shares != null && fields.price != null
      ? `${fields.shares} × ${euro(fields.price)}`
      : fields.shares != null
        ? `${fields.shares} share${fields.shares === 1 ? '' : 's'}`
        : '';
  const noteCell = [fields.note ?? '', detail].filter((s) => s !== '').join(' — ');

  const newRowId = await retryOnStale(async (fresh) => {
    const { tableId, columnCount } = await findTableByHeader(
      config.portfolioPageId,
      ['Date', 'Ticker'],
      { fresh },
    );

    const cells: RichTextCell[] = [
      cell(longDate()),
      cell(ticker),
      cell(TICKER_NAMES[ticker] ?? ''),
      cell(amount != null ? euro(amount) : ''),
      cell(noteCell),
    ];
    // Cells array length MUST equal the table's column count.
    while (cells.length < columnCount) cells.push([]);
    cells.length = columnCount;

    const res = await mutate(() =>
      notion.blocks.children.append({
        block_id: tableId,
        children: [{ type: 'table_row', table_row: { cells } }],
      }),
    );
    const created = res.results[0];
    if (!created) throw new AppError('Notion returned no created blocks for the new row');
    return created.id;
  });

  const summary = `ADD ${ticker} — ${amount != null ? euro(amount) : '(no amount)'}${
    detail ? ` (${detail})` : ''
  }`;

  return {
    ok: true,
    summary,
    notionUrl: notionPageUrl(config.portfolioPageId),
    undo: { kind: 'archive_blocks', blockIds: [newRowId] },
  };
}

// ---------------------------------------------------------------------------
// PORTFOLIO_UPDATE — edit one cell of a Holdings row
// ---------------------------------------------------------------------------

export async function writePortfolioUpdate(fields: PortfolioUpdateFields): Promise<WriteSuccess> {
  const wanted = fields.ticker.trim().toLowerCase();
  const columnIndex = HOLDINGS_COLUMN_INDEX[fields.field];
  const newValue = normalizeHoldingsValue(fields.field, fields.newValue);

  const { rowId, previousCells } = await retryOnStale(async (fresh) => {
    const { tableId } = await findTableByHeader(
      config.portfolioPageId,
      ['Ticker', 'Name', 'Value'],
      { fresh },
    );

    const children = await listAllChildren(tableId);
    const rows = children.filter(
      (b): b is TableRowBlockObjectResponse => isFullBlock(b) && b.type === 'table_row',
    );
    const dataRows = rows.slice(1); // skip header row

    // Exact token match ("SPY/VOO" → ["spy","voo"]) — a substring match could
    // silently edit the wrong row if one ticker ever contains another.
    const target = dataRows.find((row) => {
      const first = (rowPlainText(row)[0] ?? '').trim().toLowerCase();
      return first
        .split('/')
        .map((t) => t.trim())
        .includes(wanted);
    });
    if (!target) {
      const available = dataRows
        .map((row) => (rowPlainText(row)[0] ?? '').trim())
        .filter((t) => t !== '');
      throw new AppError(`Ticker ${fields.ticker.toUpperCase()} not found in Holdings`, {
        status: 400,
        hint: `Available tickers: ${available.join(', ')}`,
      });
    }

    const snapshot = target.table_row.cells;
    const newCells = snapshot.map((c, i) => (i === columnIndex ? cell(newValue) : c));

    await mutate(() =>
      notion.blocks.update({
        block_id: target.id,
        table_row: { cells: newCells as never },
      }),
    );

    return { rowId: target.id, previousCells: snapshot as unknown };
  });

  return {
    ok: true,
    summary: `SET ${fields.ticker.toUpperCase()} ${fields.field} → '${newValue}'`,
    notionUrl: notionPageUrl(config.portfolioPageId),
    undo: { kind: 'restore_table_row', blockId: rowId, previousCells },
  };
}

// ---------------------------------------------------------------------------
// DAILY_LOG — bullet under "Notes / Brain Dump" on the Daily Planner page
// ---------------------------------------------------------------------------

export async function writeDailyLog(fields: DailyLogFields): Promise<WriteSuccess> {
  const line = `[${clockTime()}] ${fields.text}`;

  const newBlockId = await retryOnStale(async (fresh) => {
    const headingId = await findHeadingContaining(config.dailyPageId, 'brain dump', { fresh });
    const res = await mutate(() =>
      notion.blocks.children.append({
        block_id: config.dailyPageId,
        after: headingId,
        children: [
          {
            type: 'bulleted_list_item',
            bulleted_list_item: { rich_text: [{ type: 'text', text: { content: line } }] },
          },
        ],
      }),
    );
    const created = res.results[0];
    if (!created) throw new AppError('Notion returned no created blocks for the log entry');
    return created.id;
  });

  return {
    ok: true,
    summary: `LOG ${line}`,
    notionUrl: notionPageUrl(config.dailyPageId),
    undo: { kind: 'archive_blocks', blockIds: [newBlockId] },
  };
}

// ---------------------------------------------------------------------------
// GOAL_UPDATE — bullet under the domain heading on the Goals page
// ---------------------------------------------------------------------------

export async function writeGoalUpdate(fields: GoalUpdateFields): Promise<WriteSuccess> {
  const pageId = goalsPageId(); // throws with a `npm run setup` hint when unset
  const line = `[${shortDate()}] ${fields.note}`;

  const newBlockId = await retryOnStale(async (fresh) => {
    const headingId = await findHeadingContaining(pageId, fields.domain, { fresh });
    const res = await mutate(() =>
      notion.blocks.children.append({
        block_id: pageId,
        after: headingId,
        children: [
          {
            type: 'bulleted_list_item',
            bulleted_list_item: { rich_text: [{ type: 'text', text: { content: line } }] },
          },
        ],
      }),
    );
    const created = res.results[0];
    if (!created) throw new AppError('Notion returned no created blocks for the goal note');
    return created.id;
  });

  return {
    ok: true,
    summary: `GOAL ${fields.domain} — ${fields.note}`,
    notionUrl: notionPageUrl(pageId),
    undo: { kind: 'archive_blocks', blockIds: [newBlockId] },
  };
}

// ---------------------------------------------------------------------------
// UNDO
// ---------------------------------------------------------------------------

export async function performUndo(undo: UndoPayload): Promise<void> {
  if (undo.kind === 'archive_blocks') {
    for (const id of undo.blockIds) {
      await mutate(() => notion.blocks.delete({ block_id: id }));
    }
    return;
  }
  // restore_table_row
  await mutate(() =>
    notion.blocks.update({
      block_id: undo.blockId,
      table_row: { cells: undo.previousCells as never },
    }),
  );
}
