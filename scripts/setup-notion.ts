// One-time (idempotent) setup: verifies Notion targets, creates the 🎯 2026
// Goals page if needed, and upserts non-secret keys into <root>/.env.
//
// Run from the project root:  npm run setup

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client, isNotionClientError } from '@notionhq/client';
import { GOAL_DOMAINS } from '../shared/types';

const root = path.resolve(import.meta.dirname, '..');
const envPath = path.join(root, '.env');
const envExamplePath = path.join(root, '.env.example');

dotenv.config({ path: envPath }); // shell env wins; .env fills gaps

const DOMAIN_EMOJI: Record<(typeof GOAL_DOMAINS)[number], string> = {
  Golf: '⛳',
  Capital: '💰',
  Build: '🔨',
  System: '⚙️',
};

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const token = process.env.NOTION_TOKEN;
  if (!token) fail('NOTION_TOKEN is not set — export it in your shell or add it to .env');

  const portfolioId = process.env.NOTION_PORTFOLIO_PAGE_ID ?? '';
  const dailyId = process.env.NOTION_DAILY_PAGE_ID ?? '';
  if (!portfolioId) fail('NOTION_PORTFOLIO_PAGE_ID is not set — copy .env.example to .env');
  if (!dailyId) fail('NOTION_DAILY_PAGE_ID is not set — copy .env.example to .env');

  const notion = new Client({ auth: token });

  // ---- Sanity-probe the two existing targets -------------------------------
  const probe = async (label: string, pageId: string): Promise<boolean> => {
    try {
      await notion.pages.retrieve({ page_id: pageId });
      console.log(`✓ ${label} page reachable (${pageId})`);
      return true;
    } catch (err) {
      const code = isNotionClientError(err) ? err.code : 'unknown_error';
      console.error(`✗ ${label} page NOT reachable (${pageId}): ${code}`);
      return false;
    }
  };

  const portfolioOk = await probe('Portfolio', portfolioId);
  const dailyOk = await probe('Daily Planner', dailyId);

  // ---- Goals page: reuse if configured & reachable, else create ------------
  let goalsId = process.env.NOTION_GOALS_PAGE_ID ?? '';
  let goalsCreated = false;

  if (goalsId) {
    try {
      await notion.pages.retrieve({ page_id: goalsId });
      console.log(`✓ Goals page already configured and reachable (${goalsId}) — skipping creation`);
    } catch {
      console.warn(`! NOTION_GOALS_PAGE_ID is set but the page is not reachable — creating a new one`);
      goalsId = '';
    }
  }

  if (!goalsId) {
    // Preferred parent is the Daily Planner; when it isn't shared with the
    // integration yet, fall back to the Portfolio page so goals still work.
    // The page can be moved anywhere in Notion later — its ID stays stable.
    const parentId = dailyOk ? dailyId : portfolioOk ? portfolioId : null;
    const parentLabel = dailyOk ? 'Daily Planner' : 'Portfolio';
    if (!parentId) fail('Cannot create the Goals page: no reachable parent page (share a page with the integration first)');

    const children = [
      {
        type: 'paragraph' as const,
        paragraph: {
          rich_text: [
            {
              type: 'text' as const,
              text: {
                content:
                  'Yearly goals, one section per domain. Voice notes land as dated bullets under each heading.',
              },
            },
          ],
        },
      },
      ...GOAL_DOMAINS.flatMap((domain) => [
        {
          type: 'heading_2' as const,
          heading_2: {
            rich_text: [
              { type: 'text' as const, text: { content: `${DOMAIN_EMOJI[domain]} ${domain}` } },
            ],
          },
        },
        { type: 'paragraph' as const, paragraph: { rich_text: [] } },
      ]),
    ];

    const page = await notion.pages.create({
      // The Notion API cannot create top-level workspace pages, so the Goals
      // page is created as a child of a reachable page. You can freely MOVE
      // it anywhere in Notion afterwards — the page ID stays stable.
      parent: { page_id: parentId },
      icon: { type: 'emoji', emoji: '🎯' },
      properties: {
        title: { title: [{ type: 'text', text: { content: '🎯 2026 Goals' } }] },
      },
      children,
    });
    goalsId = page.id;
    goalsCreated = true;
    console.log(`✓ Created Goals page (${goalsId}) as a child of the ${parentLabel} page`);
    console.log('  Note: you can freely move it anywhere in Notion — the page ID stays stable.');
  }

  // ---- Upsert non-secret keys into .env ------------------------------------
  if (!fs.existsSync(envPath)) {
    if (fs.existsSync(envExamplePath)) {
      fs.copyFileSync(envExamplePath, envPath);
      console.log('✓ Created .env from .env.example');
    } else {
      fs.writeFileSync(envPath, '');
      console.log('✓ Created empty .env');
    }
  }

  let envText = fs.readFileSync(envPath, 'utf8');

  // Upsert KEY=value. Never touches other lines; never writes secrets
  // (ANTHROPIC_API_KEY / NOTION_TOKEN stay untouched or absent — they come
  // from the shell). With overwrite=false an existing non-empty value wins.
  const upsert = (key: string, value: string, overwrite: boolean): void => {
    const re = new RegExp(`^${key}=(.*)$`, 'm');
    const match = envText.match(re);
    if (match) {
      if (!overwrite && match[1].trim() !== '') return; // keep user's value
      if (match[1] === value) return;
      envText = envText.replace(re, `${key}=${value}`);
    } else {
      if (envText !== '' && !envText.endsWith('\n')) envText += '\n';
      envText += `${key}=${value}\n`;
    }
  };

  upsert('NOTION_PORTFOLIO_PAGE_ID', portfolioId, false);
  upsert('NOTION_DAILY_PAGE_ID', dailyId, false);
  upsert('NOTION_GOALS_PAGE_ID', goalsId, true); // always record the live Goals page id
  upsert('ANTHROPIC_MODEL', 'claude-opus-4-8', false);
  upsert('PORT', '3001', false);

  fs.writeFileSync(envPath, envText);
  console.log(`✓ Updated ${envPath}`);

  // ---- Summary --------------------------------------------------------------
  console.log('\nSetup summary');
  console.log(`  Portfolio page: ${portfolioOk ? '✓' : '✗'} ${portfolioId}`);
  console.log(`  Daily page:     ${dailyOk ? '✓' : '✗'} ${dailyId}`);
  console.log(`  Goals page:     ✓ ${goalsId}${goalsCreated ? ' (created)' : ' (existing)'}`);
  console.log('\nStart the app with: npm run dev');

  if (!dailyOk) {
    console.warn(
      '\n! Daily Planner is not shared with the integration — DAILY_LOG will fail until you fix it:\n' +
        '  Notion → open 📅 Daily Planner → ••• → Connections → Add connection → Jarvis',
    );
  }
  if (!portfolioOk) {
    fail('Portfolio page is unreachable — share it with the integration in Notion');
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
