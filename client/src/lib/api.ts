import type {
  ApiError,
  ParsedCommand,
  UndoPayload,
  WriteSuccess,
} from '@shared/types';

/** Typed error thrown by every API wrapper on failure. */
export class AppApiError extends Error {
  readonly hint?: string;
  readonly status?: number;

  constructor(message: string, hint?: string, status?: number) {
    super(message);
    this.name = 'AppApiError';
    this.hint = hint;
    this.status = status;
  }
}

function isApiError(body: unknown): body is ApiError {
  return (
    typeof body === 'object' &&
    body !== null &&
    'ok' in body &&
    (body as { ok: unknown }).ok === false &&
    'error' in body
  );
}

async function request<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AppApiError(
      'Cannot reach the JARVIS backend.',
      'Is the server running on :3001? Check the health dot below.',
    );
  }

  let payload: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    if (isApiError(payload)) {
      throw new AppApiError(payload.error, payload.hint, res.status);
    }
    throw new AppApiError(
      `Request failed (${res.status} ${res.statusText || 'error'}).`,
      undefined,
      res.status,
    );
  }

  // A 2xx that still carries an ApiError body is treated as a failure.
  if (isApiError(payload)) {
    throw new AppApiError(payload.error, payload.hint, res.status);
  }

  return payload as T;
}

/** POST /api/parse-command */
export function parseCommand(transcript: string): Promise<ParsedCommand> {
  return request<ParsedCommand>('/api/parse-command', { transcript });
}

/** POST /api/notion/write */
export function writeCommand(command: ParsedCommand): Promise<WriteSuccess> {
  return request<WriteSuccess>('/api/notion/write', { command });
}

/** POST /api/notion/undo */
export function undoWrite(undo: UndoPayload): Promise<{ ok: true }> {
  return request<{ ok: true }>('/api/notion/undo', { undo });
}

/** GET /api/health — returns true when the backend is reachable and ok. */
export async function health(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return false;
    const body = (await res.json()) as { ok?: boolean };
    return body?.ok === true;
  } catch {
    return false;
  }
}
