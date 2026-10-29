import { Client, isNotionClientError, APIErrorCode } from '@notionhq/client';
import { config } from '../config';

/** Singleton Notion client. Auth comes from NOTION_TOKEN (shell env or .env). */
export const notion = new Client({ auth: config.notionToken });

// ---------------------------------------------------------------------------
// Serial mutation queue — Notion allows ~3 req/s, so all mutations run one at
// a time through a simple promise chain.
// ---------------------------------------------------------------------------

let chain: Promise<unknown> = Promise.resolve();

/**
 * Enqueue a task so it runs after every previously queued task has settled.
 * A failing task rejects its own caller but never poisons the chain.
 */
export function notionQueue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(
    () => task(),
    () => task(),
  );
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// ---------------------------------------------------------------------------
// Rate-limit retry
// ---------------------------------------------------------------------------

function isRateLimited(err: unknown): boolean {
  if (isNotionClientError(err)) {
    if (err.code === APIErrorCode.RateLimited) return true;
    if ('status' in err && (err as { status?: number }).status === 429) return true;
    return false;
  }
  const anyErr = err as { code?: unknown; status?: unknown } | null;
  return anyErr?.code === 'rate_limited' || anyErr?.status === 429;
}

function retryAfterMs(err: unknown): number {
  const fallback = 1000;
  const headers = (err as { headers?: unknown } | null)?.headers;
  if (!headers) return fallback;
  let raw: string | null | undefined;
  if (typeof (headers as Headers).get === 'function') {
    raw = (headers as Headers).get('retry-after');
  } else {
    const rec = headers as Record<string, string | string[] | undefined>;
    const v = rec['retry-after'] ?? rec['Retry-After'];
    raw = Array.isArray(v) ? v[0] : v;
  }
  const seconds = raw ? Number(raw) : NaN;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a Notion call, retrying on 429/rate_limited after the `retry-after`
 * interval (fallback 1s). At most `maxRetries` retries (default 2).
 */
export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (!isRateLimited(err) || attempt >= maxRetries) throw err;
      attempt += 1;
      await sleep(retryAfterMs(err));
    }
  }
}

/** Convenience: serialize a MUTATION through the queue with rate-limit retry. */
export function mutate<T>(fn: () => Promise<T>): Promise<T> {
  return notionQueue(() => withRetry(fn));
}
