import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { config } from './config';
import { isAppError } from './errors';
import { router } from './routes';
import type { ApiError } from '../../shared/types';

const app = express();

app.use(cors({ origin: true }));
app.use(express.json());
app.use(router);

// Central error handler — log the stack server-side, never leak it to clients.
// (Route handlers catch their own async errors; this covers everything else,
// e.g. malformed JSON bodies.)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  // body-parser attaches status 400 to malformed-JSON errors — honor it.
  const bodyParserStatus = (err as { status?: number; statusCode?: number } | null);
  const status = isAppError(err)
    ? err.status
    : (bodyParserStatus?.status ?? bodyParserStatus?.statusCode ?? 500);
  const body: ApiError = isAppError(err)
    ? err.toBody()
    : {
        ok: false,
        error:
          status === 400 && err instanceof Error
            ? `Malformed request body: ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Internal server error',
      };
  res.status(status).json(body);
});

app.listen(config.port, () => {
  const mark = (id: string) => (id ? '✓' : '✗ missing');
  console.log(`jarvis-voice server listening on http://localhost:${config.port}`);
  console.log(`  Notion token:   ${config.notionToken ? '✓' : '✗ missing (set NOTION_TOKEN)'}`);
  console.log(`  Portfolio page: ${mark(config.portfolioPageId)}`);
  console.log(`  Daily page:     ${mark(config.dailyPageId)}`);
  console.log(
    `  Goals page:     ${
      config.goalsPageIdRaw ? '✓' : 'not configured — run `npm run setup` to create it'
    }`,
  );
});
