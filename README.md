# JARVIS VOICE — Notion Voice Command Layer

Talk → parsed intent → confirmation card → Notion write. Nothing is ever
written without your explicit confirm, and every write is undoable from the
session log.

```
┌─ hold MIC (or Space) ─ speak ─ release ─┐
│  Web Speech API (live transcript)       │
└──▶ POST /api/parse-command  (Claude classifies intent + fields)
        └──▶ CONFIRMATION CARD  — Confirm / Edit / Cancel
                └──▶ POST /api/notion/write  →  session log (undo-able)
```

## Intents

| Intent | Example | Writes to |
|---|---|---|
| `PORTFOLIO_ADD` | "add three shares of Micron at six hundred ten euros" | new row in the **Recent Buys** table on the Portfolio page |
| `PORTFOLIO_UPDATE` | "change the Nvidia verdict to strong hold" | the matching row in the **Holdings** table |
| `DAILY_LOG` | "log that I finished the essay and hit the gym" | timestamped bullet under **💭 Notes / Brain Dump** on the Daily Planner |
| `GOAL_UPDATE` | "golf update: shot forty two on nine holes" | dated bullet under the domain heading on **🎯 2026 Goals** (Golf / Capital / Build / System) |
| `UNKNOWN` | anything ambiguous / low-confidence (< 0.6) | nothing — manual-entry fallback form |

## Run it

```sh
npm install        # once
npm run setup      # once — verifies Notion targets, creates the 🎯 2026 Goals page, fills .env
npm run dev        # server :3001 + client :5173
```

Open http://localhost:5173 in **Chrome** (Web Speech API is Chrome/Edge-only),
allow the microphone, hold the mic button or Space, and speak.

## Configuration (`.env` at project root)

Non-empty values in `.env` override the shell; empty entries fall back to
shell exports.

| Key | Meaning |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key for intent parsing |
| `ANTHROPIC_MODEL` | parse model (default `claude-opus-4-8`) |
| `NOTION_TOKEN` | Notion internal-integration token ("Jarvis") |
| `NOTION_PORTFOLIO_PAGE_ID` | Portfolio Breakdown page |
| `NOTION_DAILY_PAGE_ID` | Daily Planner page |
| `NOTION_GOALS_PAGE_ID` | 2026 Goals page (written by `npm run setup`) |
| `PORT` | server port (default 3001) |

**Notion sharing:** every target page must be shared with the integration —
in Notion: open the page → `•••` → Connections → Add connection → *Jarvis*.
The Goals page was created under the Portfolio page; you can drag it anywhere
in Notion — its ID (and `.env`) stay valid.

## Tests

```sh
npm test                           # offline unit tests (intent mapping/validation)
RUN_LIVE=1 npm run test -w server  # live intent-accuracy suite (~15 Claude calls)
npm run typecheck                  # both workspaces
```

## Layout

```
shared/types.ts        the contract: intents, ParsedCommand, API + undo shapes
server/src/intent/     Claude structured-output classification (+ test set)
server/src/notion/     block-level Notion writers, serial queue, 429 retry, undo
server/src/            Express routes /api/parse-command, /api/notion/{write,undo}
scripts/setup-notion.ts  idempotent target verification + Goals page creation
client/                Vite + React + Tailwind v4 dark-terminal UI
```
