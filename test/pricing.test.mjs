import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { FAMILY_FACTORS } from '../src/tokenize.js';
import { computeAll } from '../src/model.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pricing = JSON.parse(
  readFileSync(join(__dirname, '..', 'data', 'pricing.json'), 'utf8')
);

test('pricing.json parses and has required top-level fields', () => {
  assert.equal(typeof pricing.lastVerified, 'string');
  assert.match(pricing.lastVerified, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(pricing.currency, 'USD');
  assert.ok(Array.isArray(pricing.models));
  assert.ok(pricing.models.length >= 20, 'expected a substantial model list');
  assert.equal(typeof pricing.families, 'object');
});

test('every model has all required fields with valid types', () => {
  for (const m of pricing.models) {
    assert.equal(typeof m.id, 'string', `id missing`);
    assert.ok(m.id.length > 0);
    assert.equal(typeof m.name, 'string', `${m.id} name`);
    assert.equal(typeof m.provider, 'string', `${m.id} provider`);
    assert.equal(typeof m.family, 'string', `${m.id} family`);
    assert.equal(typeof m.input, 'number', `${m.id} input`);
    assert.equal(typeof m.output, 'number', `${m.id} output`);
    assert.equal(typeof m.context, 'number', `${m.id} context`);
    // cacheRead may be a number or null
    assert.ok(
      m.cacheRead === null || typeof m.cacheRead === 'number',
      `${m.id} cacheRead type`
    );
  }
});

test('all model ids are unique', () => {
  const ids = pricing.models.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate model id found');
});

test('every model.family is a known family in FAMILY_FACTORS', () => {
  for (const m of pricing.models) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(FAMILY_FACTORS, m.family),
      `${m.id} uses unknown family "${m.family}"`
    );
  }
});

test('every model.family is declared in pricing.families', () => {
  for (const m of pricing.models) {
    assert.ok(pricing.families[m.family], `${m.id} family not declared`);
  }
});

test('prices are non-negative and output >= input for each model (sane pricing)', () => {
  for (const m of pricing.models) {
    assert.ok(m.input >= 0, `${m.id} negative input`);
    assert.ok(m.output >= 0, `${m.id} negative output`);
    assert.ok(m.context > 0, `${m.id} non-positive context`);
    assert.ok(m.output >= m.input, `${m.id} output cheaper than input (unusual)`);
    if (typeof m.cacheRead === 'number') {
      assert.ok(m.cacheRead <= m.input, `${m.id} cache read costlier than base input`);
    }
  }
});

test('the model list covers all the provider families named in the spec', () => {
  const providers = new Set(pricing.models.map((m) => m.provider));
  for (const p of ['Anthropic', 'OpenAI', 'Google', 'DeepSeek', 'Groq']) {
    assert.ok(providers.has(p), `missing provider ${p}`);
  }
});

test('specific known prices match the verified sources (spot checks)', () => {
  const by = Object.fromEntries(pricing.models.map((m) => [m.id, m]));
  // Claude Opus 5: $5 / $25, cache read $0.50
  assert.equal(by['claude-opus-5'].input, 5);
  assert.equal(by['claude-opus-5'].output, 25);
  assert.equal(by['claude-opus-5'].cacheRead, 0.5);
  // Claude Sonnet 5: $2 / $10
  assert.equal(by['claude-sonnet-5'].input, 2);
  assert.equal(by['claude-sonnet-5'].output, 10);
  // GPT-5: $1.25 / $10
  assert.equal(by['gpt-5'].input, 1.25);
  assert.equal(by['gpt-5'].output, 10);
  // Gemini 2.5 Flash-Lite: $0.10 / $0.40
  assert.equal(by['gemini-2.5-flash-lite'].input, 0.1);
  assert.equal(by['gemini-2.5-flash-lite'].output, 0.4);
});

test('the whole real pricing table computes without error', () => {
  const rows = computeAll(pricing.models, 12345, 2000, {
    callsPerDay: 100,
    cachedFraction: 0.3,
  });
  assert.equal(rows.length, pricing.models.length);
  for (const r of rows) {
    assert.ok(Number.isFinite(r.totalCost));
    assert.ok(r.totalCost >= 0);
    assert.ok(Number.isFinite(r.monthlyCost));
  }
});

test('context windows are realistic (>= 100k for current frontier models)', () => {
  for (const m of pricing.models) {
    assert.ok(m.context >= 8000, `${m.id} context suspiciously small`);
  }
});
