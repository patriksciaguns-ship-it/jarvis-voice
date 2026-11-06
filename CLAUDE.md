# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A voice front-end for Notion: speech (Web Speech API, Chrome/Edge only) → Claude classifies the transcript into an intent → the user confirms a card → the server writes to Notion → the write is undoable from the session log. Nothing is written without an explicit confirm, and `UNKNOWN` commands are never written.

## Commands

npm workspaces (`client`, `server`); run everything from the repo root.

```sh
npm run dev                              # server :3001 (tsx watch) + client :5173 (Vite, proxies /api → :3001)
npm test                                 # offline unit tests (server only; vitest)
npm test -w server -- -t "clamps"        # single test by name
RUN_LIVE=1 npm test -w server            # live intent-accuracy suite: ~15 real Claude calls, must get ≥13/15
npm run typecheck                        # tsc for both workspaces (server tsconfig also covers shared/ and scripts/)
npm run build                            # client only — the server has no build step, it runs via tsx
npm run setup                            # one-time, idempotent: verifies Notion pages, creates the Goals page, upserts .env
```

There is no linter or formatter configured; `typecheck` is the static check.

## Architecture

**`shared/types.ts` is the contract.** Intents, field shapes, the `ParsedCommand` discriminated union, API request/response shapes, `UndoPayload`, `CONFIDENCE_THRESHOLD`, and vocabulary lists all live here. Never redefine these locally. The server imports it by relative path (`../../shared/types`); the client imports it as `@shared/types` (alias set in both `vite.config.ts` and `client/tsconfig.json`).

**Request flow:** `POST /api/parse-command` → `POST /api/notion/write` (only after confirm) → optionally `POST /api/notion/undo` with the `UndoPayload` the write returned, echoed back verbatim. Routes are in `server/src/routes.ts`; errors use `AppError` (status + actionable `hint`) serialized to the shared `ApiError` shape.

**Intent parsing (`server/src/intent/`)** is split into two halves:
- `parseCommand` makes the Claude call using structured outputs (`messages.parse` + `zodOutputFormat`) against `RawParseSchema`, a deliberately *flat, constraint-free* schema (every field present and nullable). `schema.ts` must import from `zod/v4`, not `zod`, or it won't satisfy `zodOutputFormat`'s types.
- `mapRawToCommand` is pure and holds all business rules: confidence clamping and the < 0.6 → `UNKNOWN` gate, ticker normalization, `amount = shares × price`, and coercing commands with missing required fields to `UNKNOWN`. The offline tests target this function; put new rules here rather than in the prompt.
- `systemPrompt.ts` builds its vocabulary from the shared constants so the prompt can't drift from the schema. The model is given today's date in *local* time (`en-CA`), matching the local-time stamps the writers use.

**Notion writers (`server/src/notion/`)** locate targets by page *content*, not stored block IDs:
- Tables are found by header row: Recent Buys = `['Date', 'Ticker']`, Holdings = `['Ticker', 'Name', 'Value']`. Holdings column positions are hard-coded in `HOLDINGS_COLUMN_INDEX`.
- Headings are found by substring: `'brain dump'` on the Daily page, the goal-domain name on the Goals page.
- Renaming these in Notion breaks writes. Lookups are cached per page; `retryOnStale` re-runs a write once with a fresh lookup if a cached block ID 404s.
- Every mutation must go through `mutate()` (`client.ts`), a serial promise queue (Notion allows about 3 req/s) with 429 `retry-after` retry. Reads use `withRetry` directly.
- Every writer must return a `WriteSuccess` with an `UndoPayload`: `archive_blocks` for appended blocks, or `restore_table_row` with the pre-edit cell snapshot for updates.

**Client (`client/src/`):** `App.tsx` is a phase state machine (idle → listening → parsing → confirm/unknown → writing → idle). The session log, which drives undo, lives in React state only and is lost on reload.

## Things that must stay in sync

- **Adding or changing an intent** touches all of: `shared/types.ts`; `intent/schema.ts`; `intent/systemPrompt.ts`; `mapRawToCommand` in `intent/parse.ts`; `server/src/validate.ts`; `client/src/lib/command.ts` (`isValidCommand`, `emptyCommandForIntent`, `describeCommand`); a writer in `notion/writers.ts` and the switch in `routes.ts`; and `intent/testset.ts`.
- **Field validation is duplicated on purpose.** The client's `isValidCommand` gates the Confirm button; the server's `validateWritableFields` re-checks so a direct API call can't write a blank row. Change both together.
- **Adding a ticker:** `KNOWN_TICKERS` (shared), `COMPANY_TO_TICKER` (systemPrompt.ts, spoken names), `TICKER_NAMES` (writers.ts, the Recent Buys "Name" column).
- **The default model** (`claude-opus-4-8`) is hard-coded in both `config.ts` and `parse.ts`. `parse.ts` reads `process.env.ANTHROPIC_MODEL` directly rather than `config`.

## Environment

`.env` sits at the repo root (see `.env.example`). `server/src/config.ts` gives **non-empty `.env` values precedence over shell exports** (empty entries fall back to the shell), and vitest loads the same logic via `vitest.setup.ts`. `scripts/setup-notion.ts` uses plain `dotenv.config`, so there the **shell wins**. Every target Notion page must be shared with the "Jarvis" integration (page → ••• → Connections); a Notion `object_not_found` on write almost always means it isn't.
