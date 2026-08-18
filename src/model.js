// src/model.js — pure cost math + context-fit logic. No DOM, no I/O.
//
// Given an exact o200k_base input-token count, an expected output-token count,
// and the pricing table, compute per-model costs, context-window fit, and the
// monthly projection. Every number here is derived; nothing is fetched.

import { adjustedCount, isExactFamily } from './tokenize.js';

/**
 * Round a dollar amount for display without losing sub-cent precision on the
 * value used for sorting. We keep full precision internally and only format at
 * the UI edge, so this helper is intentionally minimal.
 * @param {number} n
 * @returns {number}
 */
export function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Compute the cost breakdown for a single model.
 *
 * @param {object} model a pricing.json model entry
 * @param {number} baseInputTokens exact o200k_base count of the input text
 * @param {number} expectedOutputTokens expected output tokens (>= 0)
 * @param {object} [opts]
 * @param {number} [opts.callsPerDay=1] multiplier for the monthly projection
 * @param {number} [opts.cachedFraction=0] fraction 0..1 of input billed at cacheRead
 * @returns {object} { model, inputTokens, outputTokens, exact, inputCost,
 *   outputCost, totalCost, monthlyCost, fits, contextUsed, contextRatio }
 */
export function computeModelCost(model, baseInputTokens, expectedOutputTokens, opts = {}) {
  if (!model || typeof model !== 'object') {
    throw new TypeError('computeModelCost requires a model object');
  }
  const inTokBase = clampNonNeg(baseInputTokens);
  const outTok = clampNonNeg(expectedOutputTokens);
  const callsPerDay = opts.callsPerDay == null ? 1 : clampNonNeg(opts.callsPerDay);
  let cachedFraction = opts.cachedFraction == null ? 0 : opts.cachedFraction;
  if (cachedFraction < 0) cachedFraction = 0;
  if (cachedFraction > 1) cachedFraction = 1;

  // Per-family adjusted input tokens (exact for GPT/o200k; estimate otherwise).
  const inputTokens = adjustedCount(inTokBase, model.family);
  const exact = isExactFamily(model.family);

  const perM = 1 / 1_000_000;

  // Split input into cached vs uncached portions.
  const cacheRate = typeof model.cacheRead === 'number' ? model.cacheRead : null;
  const canCache = cacheRate != null && cachedFraction > 0;
  const cachedTokens = canCache ? Math.round(inputTokens * cachedFraction) : 0;
  const uncachedTokens = inputTokens - cachedTokens;

  const inputCost =
    uncachedTokens * model.input * perM +
    cachedTokens * (cacheRate == null ? model.input : cacheRate) * perM;
  const outputCost = outTok * model.output * perM;
  const totalCost = inputCost + outputCost;

  const monthlyCost = totalCost * callsPerDay * 30;

  // Context fit: input + expected output vs the model's context window.
  const contextUsed = inputTokens + outTok;
  const contextRatio = model.context > 0 ? contextUsed / model.context : Infinity;
  const fits = contextUsed <= model.context;

  return {
    model,
    inputTokens,
    outputTokens: outTok,
    exact,
    inputCost: round6(inputCost),
    outputCost: round6(outputCost),
    totalCost: round6(totalCost),
    monthlyCost: round6(monthlyCost),
    cachedTokens,
    fits,
    contextUsed,
    contextRatio,
  };
}

/**
 * Compute costs across all models and return them sorted by total cost ascending.
 *
 * @param {object[]} models array of pricing.json model entries
 * @param {number} baseInputTokens exact o200k_base input count
 * @param {number} expectedOutputTokens expected output tokens
 * @param {object} [opts] forwarded to computeModelCost
 * @returns {object[]} sorted cost rows
 */
export function computeAll(models, baseInputTokens, expectedOutputTokens, opts = {}) {
  if (!Array.isArray(models)) throw new TypeError('models must be an array');
  const rows = models.map((m) => computeModelCost(m, baseInputTokens, expectedOutputTokens, opts));
  rows.sort((a, b) => {
    if (a.totalCost !== b.totalCost) return a.totalCost - b.totalCost;
    return a.model.name.localeCompare(b.model.name);
  });
  return rows;
}

function clampNonNeg(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return 0;
  return v;
}

/**
 * Format a USD amount for display. Chooses precision so tiny amounts stay
 * legible (e.g. $0.000123) while large amounts stay tidy (e.g. $1,234.56).
 * @param {number} n
 * @returns {string}
 */
export function formatUSD(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '$0.00';
  if (v === 0) return '$0.00';
  if (v < 0.01) {
    // show up to 6 significant-ish digits for sub-cent values
    return '$' + v.toFixed(6).replace(/0+$/, '').replace(/\.$/, '.0');
  }
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Format a token count with thousands separators.
 * @param {number} n
 * @returns {string}
 */
export function formatTokens(n) {
  const v = Math.round(Number(n) || 0);
  return v.toLocaleString('en-US');
}

/**
 * Build a Markdown comparison table from computed cost rows.
 * @param {object[]} rows output of computeAll
 * @param {object} [meta] { inputTokens, outputTokens, callsPerDay }
 * @returns {string}
 */
export function toMarkdown(rows, meta = {}) {
  const lines = [];
  const inTok = meta.inputTokens != null ? formatTokens(meta.inputTokens) : '?';
  const outTok = meta.outputTokens != null ? formatTokens(meta.outputTokens) : '0';
  lines.push(`# LLM cost comparison`);
  lines.push('');
  lines.push(`Input: ${inTok} tokens · Expected output: ${outTok} tokens` +
    (meta.callsPerDay ? ` · ${formatTokens(meta.callsPerDay)} calls/day` : ''));
  lines.push('');
  lines.push('| Model | Provider | Input $ | Output $ | Total / call | Est. monthly | Fits context |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | :---: |');
  for (const r of rows) {
    const fit = r.fits ? 'yes' : 'NO — exceeds';
    const est = r.exact ? '' : ' *';
    lines.push(
      `| ${r.model.name}${est} | ${r.model.provider} | ${formatUSD(r.inputCost)} | ` +
      `${formatUSD(r.outputCost)} | ${formatUSD(r.totalCost)} | ${formatUSD(r.monthlyCost)} | ${fit} |`
    );
  }
  lines.push('');
  lines.push('`*` = token count is an estimate (non-GPT tokenizer not publicly available).');
  lines.push('');
  lines.push('_Generated by LLMCost — https://dukotah.github.io/llmcost/_');
  return lines.join('\n');
}
