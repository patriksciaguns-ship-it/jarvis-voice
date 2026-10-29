import { describe, it, expect } from 'vitest';
import { mapRawToCommand, parseCommand } from './parse';
import type { RawParse } from './schema';
import { TEST_SET } from './testset';
import { CONFIDENCE_THRESHOLD, type ParsedCommand } from '../../../shared/types';

// A fully-populated, high-confidence raw parse. Tests override just the fields
// they care about, so each case reads as a single deviation from "valid".
function raw(overrides: Partial<RawParse>): RawParse {
  return {
    intent: 'PORTFOLIO_ADD',
    confidence: 0.95,
    ticker: 'MU',
    shares: 3,
    price: 610,
    amount: null,
    note: null,
    field: null,
    newValue: null,
    text: null,
    domain: null,
    reason: null,
    ...overrides,
  };
}

describe('mapRawToCommand (offline, pure)', () => {
  describe('confidence handling', () => {
    it('coerces a below-threshold parse to UNKNOWN even if fields are valid', () => {
      const cmd = mapRawToCommand(raw({ confidence: 0.4 }), 'add three shares of micron');
      expect(cmd.intent).toBe('UNKNOWN');
      if (cmd.intent === 'UNKNOWN') {
        expect(cmd.fields.reason).toMatch(/low confidence/i);
      }
    });

    it('passes a parse exactly at the threshold', () => {
      const cmd = mapRawToCommand(raw({ confidence: CONFIDENCE_THRESHOLD }), 't');
      expect(cmd.intent).toBe('PORTFOLIO_ADD');
    });

    it('clamps confidence above 1 down to 1', () => {
      const cmd = mapRawToCommand(raw({ confidence: 1.5 }), 't');
      expect(cmd.confidence).toBe(1);
      expect(cmd.intent).toBe('PORTFOLIO_ADD');
    });

    it('clamps negative confidence to 0 (and therefore UNKNOWN)', () => {
      const cmd = mapRawToCommand(raw({ confidence: -0.3 }), 't');
      expect(cmd.confidence).toBe(0);
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('treats non-finite confidence as 0', () => {
      const cmd = mapRawToCommand(raw({ confidence: Number.NaN }), 't');
      expect(cmd.confidence).toBe(0);
      expect(cmd.intent).toBe('UNKNOWN');
    });
  });

  describe('ticker normalization', () => {
    it('trims and uppercases the ticker', () => {
      const cmd = mapRawToCommand(raw({ ticker: '  mu ' }), 't');
      expect(cmd.intent).toBe('PORTFOLIO_ADD');
      if (cmd.intent === 'PORTFOLIO_ADD') expect(cmd.fields.ticker).toBe('MU');
    });
  });

  describe('amount computation', () => {
    it('computes amount = shares * price when amount is null', () => {
      const cmd = mapRawToCommand(raw({ shares: 3, price: 610, amount: null }), 't');
      expect(cmd.intent).toBe('PORTFOLIO_ADD');
      if (cmd.intent === 'PORTFOLIO_ADD') expect(cmd.fields.amount).toBe(1830);
    });

    it('keeps a directly-spoken amount and does not overwrite it', () => {
      const cmd = mapRawToCommand(
        raw({ shares: null, price: null, amount: 200, ticker: 'MRVL' }),
        't',
      );
      expect(cmd.intent).toBe('PORTFOLIO_ADD');
      if (cmd.intent === 'PORTFOLIO_ADD') expect(cmd.fields.amount).toBe(200);
    });
  });

  describe('numeric sanitation', () => {
    it('nulls non-positive / non-finite numbers', () => {
      const cmd = mapRawToCommand(
        raw({ shares: 0, price: -5, amount: 200, ticker: 'MRVL' }),
        't',
      );
      expect(cmd.intent).toBe('PORTFOLIO_ADD');
      if (cmd.intent === 'PORTFOLIO_ADD') {
        expect(cmd.fields.shares).toBeNull();
        expect(cmd.fields.price).toBeNull();
        expect(cmd.fields.amount).toBe(200);
      }
    });
  });

  describe('required-field coercion to UNKNOWN', () => {
    it('PORTFOLIO_ADD without a ticker -> UNKNOWN', () => {
      const cmd = mapRawToCommand(raw({ ticker: null }), 't');
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('PORTFOLIO_ADD with a ticker but no numbers -> UNKNOWN', () => {
      const cmd = mapRawToCommand(
        raw({ shares: null, price: null, amount: null }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('PORTFOLIO_UPDATE missing field -> UNKNOWN', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'PORTFOLIO_UPDATE', ticker: 'NVDA', field: null, newValue: 'strong hold' }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('PORTFOLIO_UPDATE missing newValue -> UNKNOWN', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'PORTFOLIO_UPDATE', ticker: 'NVDA', field: 'verdict', newValue: '   ' }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('valid PORTFOLIO_UPDATE passes through', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'PORTFOLIO_UPDATE', ticker: 'nvda', field: 'verdict', newValue: 'strong hold' }),
        't',
      );
      expect(cmd.intent).toBe('PORTFOLIO_UPDATE');
      if (cmd.intent === 'PORTFOLIO_UPDATE') {
        expect(cmd.fields).toEqual({ ticker: 'NVDA', field: 'verdict', newValue: 'strong hold' });
      }
    });

    it('DAILY_LOG with empty text -> UNKNOWN', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'DAILY_LOG', text: '   ' }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('valid DAILY_LOG passes through', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'DAILY_LOG', text: 'finished the essay' }),
        't',
      );
      expect(cmd.intent).toBe('DAILY_LOG');
      if (cmd.intent === 'DAILY_LOG') expect(cmd.fields.text).toBe('finished the essay');
    });

    it('GOAL_UPDATE missing domain -> UNKNOWN', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'GOAL_UPDATE', domain: null, note: 'shot 42' }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('GOAL_UPDATE missing note -> UNKNOWN', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'GOAL_UPDATE', domain: 'Golf', note: null, text: null }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
    });

    it('valid GOAL_UPDATE passes through (note from note field)', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'GOAL_UPDATE', domain: 'Golf', note: 'shot 42 on nine holes' }),
        't',
      );
      expect(cmd.intent).toBe('GOAL_UPDATE');
      if (cmd.intent === 'GOAL_UPDATE') {
        expect(cmd.fields).toEqual({ domain: 'Golf', note: 'shot 42 on nine holes' });
      }
    });

    it('GOAL_UPDATE falls back to text when note is absent', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'GOAL_UPDATE', domain: 'Capital', note: null, text: 'crossed 4000 euros' }),
        't',
      );
      expect(cmd.intent).toBe('GOAL_UPDATE');
      if (cmd.intent === 'GOAL_UPDATE') expect(cmd.fields.note).toBe('crossed 4000 euros');
    });
  });

  describe('model-emitted UNKNOWN', () => {
    it('preserves the model reason', () => {
      const cmd = mapRawToCommand(
        raw({ intent: 'UNKNOWN', reason: 'too mumbled to parse' }),
        't',
      );
      expect(cmd.intent).toBe('UNKNOWN');
      if (cmd.intent === 'UNKNOWN') expect(cmd.fields.reason).toBe('too mumbled to parse');
    });

    it('supplies a default reason when none is given', () => {
      const cmd = mapRawToCommand(raw({ intent: 'UNKNOWN', reason: null }), 't');
      expect(cmd.intent).toBe('UNKNOWN');
      if (cmd.intent === 'UNKNOWN') expect(cmd.fields.reason).toBeTruthy();
    });
  });

  it('always echoes the transcript back', () => {
    const cmd = mapRawToCommand(raw({}), 'my raw transcript');
    expect(cmd.transcript).toBe('my raw transcript');
  });
});

// ---------------------------------------------------------------------------
// Live suite — only runs with RUN_LIVE=1 (makes real API calls).
// ---------------------------------------------------------------------------
describe.skipIf(process.env.RUN_LIVE !== '1')('parseCommand (live API)', () => {
  it(
    'classifies at least 13/15 of the test set correctly',
    async () => {
      const rows: Array<{
        name: string;
        expected: string;
        got: string;
        confidence: number;
        ok: boolean;
      }> = [];

      for (const tc of TEST_SET) {
        let cmd: ParsedCommand;
        try {
          cmd = await parseCommand(tc.transcript);
        } catch (err) {
          rows.push({
            name: tc.name,
            expected: tc.expected.intent,
            got: `ERROR: ${(err as Error).message}`,
            confidence: 0,
            ok: false,
          });
          continue;
        }
        rows.push({
          name: tc.name,
          expected: tc.expected.intent,
          got: cmd.intent,
          confidence: Number(cmd.confidence.toFixed(2)),
          ok: cmd.intent === tc.expected.intent,
        });
      }

      // eslint-disable-next-line no-console
      console.table(rows);
      const passed = rows.filter((r) => r.ok).length;
      // eslint-disable-next-line no-console
      console.log(`Live intent accuracy: ${passed}/${TEST_SET.length}`);

      expect(passed).toBeGreaterThanOrEqual(13);
    },
    120_000,
  );
});
