import { isFullBlock, isNotionClientError, APIErrorCode } from '@notionhq/client';
import type {
  BlockObjectResponse,
  TableRowBlockObjectResponse,
} from '@notionhq/client';
import { notion, withRetry } from './client';
import { AppError } from '../errors';

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

/** List ALL children of a block/page, following pagination cursors. */
export async function listAllChildren(blockId: string): Promise<BlockObjectResponse[]> {
  const all: BlockObjectResponse[] = [];
  let cursor: string | undefined;
  do {
    const res = await withRetry(() =>
      notion.blocks.children.list({
        block_id: blockId,
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    );
    for (const block of res.results) {
      if (isFullBlock(block)) all.push(block);
    }
    cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
  } while (cursor);
  return all;
}

// ---------------------------------------------------------------------------
// Plain-text helpers
// ---------------------------------------------------------------------------

/** Concatenated plain text of each cell of a table_row block. */
export function rowPlainText(tableRowBlock: TableRowBlockObjectResponse): string[] {
  return tableRowBlock.table_row.cells.map((cell) =>
    cell.map((rt) => rt.plain_text).join(''),
  );
}

function blockPlainText(block: BlockObjectResponse): string {
  switch (block.type) {
    case 'heading_1':
      return block.heading_1.rich_text.map((rt) => rt.plain_text).join('');
    case 'heading_2':
      return block.heading_2.rich_text.map((rt) => rt.plain_text).join('');
    case 'heading_3':
      return block.heading_3.rich_text.map((rt) => rt.plain_text).join('');
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// Lookup cache — block ids are stable, so cache lookups per page. If a write
// later fails because a cached id went stale (404 / validation), the caller
// re-runs the lookup once with `fresh: true` via retryOnStale below.
// ---------------------------------------------------------------------------

const lookupCache = new Map<string, unknown>();

async function cached<T>(key: string, fresh: boolean, compute: () => Promise<T>): Promise<T> {
  if (!fresh && lookupCache.has(key)) return lookupCache.get(key) as T;
  lookupCache.delete(key);
  const value = await compute();
  lookupCache.set(key, value);
  return value;
}

/** True for errors that indicate a cached block id no longer resolves. */
export function isStaleBlockError(err: unknown): boolean {
  return (
    isNotionClientError(err) &&
    (err.code === APIErrorCode.ObjectNotFound || err.code === APIErrorCode.ValidationError)
  );
}

/**
 * Run `attempt(false)` (cache allowed); if it fails because a cached block id
 * is stale, run `attempt(true)` once (lookups bypass + refresh the cache).
 */
export async function retryOnStale<T>(attempt: (fresh: boolean) => Promise<T>): Promise<T> {
  try {
    return await attempt(false);
  } catch (err) {
    if (isStaleBlockError(err)) return attempt(true);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export interface TableRef {
  tableId: string;
  columnCount: number;
}

/**
 * Find the table block on `pageId` whose header row's first N cells match
 * `headerStartsWith` (case-insensitive, trimmed).
 */
export async function findTableByHeader(
  pageId: string,
  headerStartsWith: string[],
  opts: { fresh?: boolean } = {},
): Promise<TableRef> {
  const key = `table:${pageId}:${headerStartsWith.join('|').toLowerCase()}`;
  return cached(key, opts.fresh ?? false, async () => {
    const children = await listAllChildren(pageId);
    const wanted = headerStartsWith.map((h) => h.trim().toLowerCase());
    const seenHeaders: string[] = [];

    for (const block of children) {
      if (block.type !== 'table') continue;
      const rows = await withRetry(() =>
        notion.blocks.children.list({ block_id: block.id, page_size: 1 }),
      );
      const first = rows.results[0];
      if (!first || !isFullBlock(first) || first.type !== 'table_row') continue;
      const header = rowPlainText(first).map((c) => c.trim().toLowerCase());
      seenHeaders.push(header.join(' | '));
      const matches = wanted.every((w, i) => header[i] === w);
      if (matches) {
        return { tableId: block.id, columnCount: block.table.table_width };
      }
    }

    throw new AppError(
      `No table starting with header [${headerStartsWith.join(', ')}] found on page ${pageId}`,
      {
        status: 502,
        hint:
          seenHeaders.length > 0
            ? `Tables found had headers: ${seenHeaders.join(' ;; ')}`
            : 'The page has no table blocks — check the page id and the integration’s access.',
      },
    );
  });
}

/**
 * Find a heading_1/2/3 block on `pageId` whose plain text contains `needle`
 * (case-insensitive). Returns the block id.
 */
export async function findHeadingContaining(
  pageId: string,
  needle: string,
  opts: { fresh?: boolean } = {},
): Promise<string> {
  const key = `heading:${pageId}:${needle.toLowerCase()}`;
  return cached(key, opts.fresh ?? false, async () => {
    const children = await listAllChildren(pageId);
    const wanted = needle.toLowerCase();
    for (const block of children) {
      if (block.type !== 'heading_1' && block.type !== 'heading_2' && block.type !== 'heading_3') {
        continue;
      }
      if (blockPlainText(block).toLowerCase().includes(wanted)) return block.id;
    }
    throw new AppError(`No heading containing "${needle}" found on page ${pageId}`, {
      status: 502,
      hint: 'Check that the page still has the expected section heading.',
    });
  });
}
