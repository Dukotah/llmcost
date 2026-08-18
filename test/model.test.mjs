import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeModelCost,
  computeAll,
  round6,
  formatUSD,
  formatTokens,
  toMarkdown,
} from '../src/model.js';

// A representative GPT model (exact family) and a Claude model (estimate family).
const GPT = { id: 'gpt-5', name: 'GPT-5', provider: 'OpenAI', family: 'openai', input: 1.25, output: 10, cacheRead: 0.125, context: 400000 };
const OPUS = { id: 'claude-opus-5', name: 'Claude Opus 5', provider: 'Anthropic', family: 'anthropic-new', input: 5, output: 25, cacheRead: 0.5, context: 1000000 };
const SMALL = { id: 'tiny', name: 'Tiny', provider: 'Test', family: 'openai', input: 0.1, output: 0.4, cacheRead: 0.025, context: 1000 };

// ---------------------------------------------------------------------------
// Core cost math
// ---------------------------------------------------------------------------
test('input cost = tokens * rate / 1e6', () => {
  const r = computeModelCost(GPT, 1_000_000, 0);
  assert.equal(r.inputCost, 1.25);
  assert.equal(r.outputCost, 0);
  assert.equal(r.totalCost, 1.25);
});

test('output cost = tokens * rate / 1e6', () => {
  const r = computeModelCost(GPT, 0, 1_000_000);
  assert.equal(r.outputCost, 10);
  assert.equal(r.totalCost, 10);
});

test('total = input + output', () => {
  const r = computeModelCost(GPT, 500_000, 200_000);
  // 0.5*1.25 + 0.2*10 = 0.625 + 2 = 2.625
  assert.equal(r.totalCost, round6(0.625 + 2));
});

test('exact-family input tokens are unchanged; estimate-family scaled up', () => {
  const g = computeModelCost(GPT, 1000, 0);
  const o = computeModelCost(OPUS, 1000, 0);
  assert.equal(g.inputTokens, 1000);
  assert.equal(g.exact, true);
  assert.equal(o.inputTokens, 1500); // 1.5x factor for anthropic-new
  assert.equal(o.exact, false);
  // and the cost reflects the larger token count
  assert.equal(o.inputCost, round6(1500 * 5 / 1e6));
});

test('monthly projection = total * callsPerDay * 30', () => {
  const r = computeModelCost(GPT, 1_000_000, 0, { callsPerDay: 10 });
  assert.equal(r.monthlyCost, round6(1.25 * 10 * 30));
});

test('callsPerDay defaults to 1', () => {
  const r = computeModelCost(GPT, 1_000_000, 0);
  assert.equal(r.monthlyCost, round6(1.25 * 30));
});

// ---------------------------------------------------------------------------
// Caching
// ---------------------------------------------------------------------------
test('cachedFraction applies cacheRead to the cached portion', () => {
  // 1M input tokens, half cached. Uncached: 500k @ 1.25, cached: 500k @ 0.125.
  const r = computeModelCost(GPT, 1_000_000, 0, { cachedFraction: 0.5 });
  const expected = 500_000 * 1.25 / 1e6 + 500_000 * 0.125 / 1e6;
  assert.equal(r.inputCost, round6(expected));
  assert.equal(r.cachedTokens, 500_000);
});

test('cachedFraction 1.0 bills all input at cache-read rate', () => {
  const r = computeModelCost(GPT, 1_000_000, 0, { cachedFraction: 1 });
  assert.equal(r.inputCost, round6(1_000_000 * 0.125 / 1e6));
});

test('cachedFraction clamps to [0,1]', () => {
  const hi = computeModelCost(GPT, 1_000_000, 0, { cachedFraction: 5 });
  assert.equal(hi.inputCost, round6(1_000_000 * 0.125 / 1e6)); // treated as 1
  const lo = computeModelCost(GPT, 1_000_000, 0, { cachedFraction: -3 });
  assert.equal(lo.inputCost, 1.25); // treated as 0
});

test('models without a cacheRead rate fall back to base input rate when "cached"', () => {
  const noCache = { ...GPT, cacheRead: null };
  const r = computeModelCost(noCache, 1_000_000, 0, { cachedFraction: 1 });
  // cachedTokens stays 0 because canCache is false; billed fully at base rate
  assert.equal(r.cachedTokens, 0);
  assert.equal(r.inputCost, 1.25);
});

// ---------------------------------------------------------------------------
// Context fit
// ---------------------------------------------------------------------------
test('fits is true when input+output <= context', () => {
  const r = computeModelCost(SMALL, 600, 400);
  assert.equal(r.contextUsed, 1000);
  assert.equal(r.fits, true);
  assert.equal(r.contextRatio, 1);
});

test('fits is false when input+output exceeds context', () => {
  const r = computeModelCost(SMALL, 900, 200);
  assert.equal(r.contextUsed, 1100);
  assert.equal(r.fits, false);
  assert.ok(r.contextRatio > 1);
});

test('estimate-family token inflation can push a model over its context window', () => {
  const smallOpus = { ...OPUS, context: 1000 };
  // 800 base -> 1200 estimated, exceeds 1000
  const r = computeModelCost(smallOpus, 800, 0);
  assert.equal(r.inputTokens, 1200);
  assert.equal(r.fits, false);
});

// ---------------------------------------------------------------------------
// Edge cases / hostile numbers
// ---------------------------------------------------------------------------
test('zero tokens gives zero cost', () => {
  const r = computeModelCost(GPT, 0, 0);
  assert.equal(r.totalCost, 0);
  assert.equal(r.monthlyCost, 0);
});

test('negative / NaN / Infinity token inputs clamp to 0', () => {
  assert.equal(computeModelCost(GPT, -100, 0).totalCost, 0);
  assert.equal(computeModelCost(GPT, NaN, 0).totalCost, 0);
  assert.equal(computeModelCost(GPT, Infinity, 0).inputTokens, 0);
  assert.equal(computeModelCost(GPT, 0, -5).outputTokens, 0);
});

test('huge token counts do not overflow to NaN/Infinity', () => {
  const r = computeModelCost(GPT, 1e12, 1e12, { callsPerDay: 1000 });
  assert.ok(Number.isFinite(r.totalCost));
  assert.ok(Number.isFinite(r.monthlyCost));
  assert.ok(r.totalCost > 0);
});

test('computeModelCost throws on a non-object model', () => {
  assert.throws(() => computeModelCost(null, 1, 1), TypeError);
  assert.throws(() => computeModelCost('gpt', 1, 1), TypeError);
});

// ---------------------------------------------------------------------------
// computeAll — sorting & shape
// ---------------------------------------------------------------------------
test('computeAll sorts ascending by total cost', () => {
  const models = [OPUS, GPT, SMALL];
  const rows = computeAll(models, 1_000_000, 100_000);
  const totals = rows.map((r) => r.totalCost);
  for (let i = 1; i < totals.length; i++) {
    assert.ok(totals[i] >= totals[i - 1], 'not sorted ascending');
  }
  // SMALL is cheapest, OPUS priciest here
  assert.equal(rows[0].model.id, 'tiny');
});

test('computeAll ties break by model name', () => {
  const a = { ...SMALL, id: 'b-model', name: 'Bravo' };
  const b = { ...SMALL, id: 'a-model', name: 'Alpha' };
  const rows = computeAll([a, b], 1000, 1000);
  assert.equal(rows[0].model.name, 'Alpha');
});

test('computeAll returns one row per model', () => {
  const rows = computeAll([OPUS, GPT, SMALL], 500, 500);
  assert.equal(rows.length, 3);
});

test('computeAll throws when models is not an array', () => {
  assert.throws(() => computeAll('nope', 1, 1), TypeError);
});

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
test('formatUSD renders normal amounts with two decimals and separators', () => {
  assert.equal(formatUSD(0), '$0.00');
  assert.equal(formatUSD(1.5), '$1.50');
  assert.equal(formatUSD(1234.5), '$1,234.50');
});

test('formatUSD keeps precision for sub-cent amounts', () => {
  const s = formatUSD(0.000125);
  assert.ok(s.startsWith('$0.000'), `got ${s}`);
  assert.ok(!s.includes('NaN'));
});

test('formatUSD handles non-finite input gracefully', () => {
  assert.equal(formatUSD(NaN), '$0.00');
  assert.equal(formatUSD(Infinity), '$0.00');
});

test('formatTokens adds thousands separators', () => {
  assert.equal(formatTokens(1000), '1,000');
  assert.equal(formatTokens(1234567), '1,234,567');
  assert.equal(formatTokens(0), '0');
});

// ---------------------------------------------------------------------------
// Markdown export
// ---------------------------------------------------------------------------
test('toMarkdown produces a valid table with a header row per model', () => {
  const rows = computeAll([GPT, OPUS], 1000, 500, { callsPerDay: 5 });
  const md = toMarkdown(rows, { inputTokens: 1000, outputTokens: 500, callsPerDay: 5 });
  assert.ok(md.includes('| Model |'));
  assert.ok(md.includes('GPT-5'));
  assert.ok(md.includes('Claude Opus 5'));
  assert.ok(md.includes('1,000 tokens'));
  assert.ok(md.includes('calls/day'));
  // estimate marker present for the Claude row
  assert.ok(md.includes('*'));
  // one data row per model + header + separator
  const rowCount = md.split('\n').filter((l) => l.startsWith('| ')).length;
  assert.ok(rowCount >= 4);
});

test('round6 rounds to six decimal places', () => {
  assert.equal(round6(1 / 3), 0.333333);
  assert.equal(round6(2), 2);
});
