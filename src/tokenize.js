// src/tokenize.js — exact o200k_base BPE token counting, pure & dependency-free.
//
// This is the GPT-family tokenizer (o200k_base) used by GPT-4o / GPT-4.1 / GPT-5
// families. We vendor the raw BPE rank table (vendor/o200k_base_ranks.js) and
// implement the byte-pair-encoding merge loop and the o200k_base pre-tokenization
// regex here, so counts are EXACT for the GPT path — no approximation, no network.
//
// For Claude and Gemini, exact tokenizers are not publicly published, so we apply
// documented per-family adjustment factors on top of the o200k_base byte count.
// Those are honest ESTIMATES and are labelled as such in the UI. See adjustedCount.

import { O200K_BASE_RANKS } from '../vendor/o200k_base_ranks.js';

// ---------------------------------------------------------------------------
// Rank table: base64 line -> its zero-based index is the BPE rank.
// We key the map by a string of char codes 0..255 (one char per byte) so we can
// do O(1) lookups of a byte-run's rank during the merge loop.
// ---------------------------------------------------------------------------

let _ranks = null; // Map<string(byteseq), rank:number>

function bytesToKey(bytes) {
  // Build a key string where each char code equals a byte value (0..255).
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

function decodeBase64ToBytes(b64) {
  // Portable base64 -> byte array. Works in browser and Node without Buffer.
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node fallback.
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

export function getRanks() {
  if (_ranks) return _ranks;
  const map = new Map();
  const lines = O200K_BASE_RANKS.split('\n');
  let rank = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === '') continue; // trailing blank line from the template literal
    const bytes = decodeBase64ToBytes(line);
    map.set(bytesToKey(bytes), rank);
    rank++;
  }
  _ranks = map;
  return map;
}

// ---------------------------------------------------------------------------
// o200k_base pre-tokenization regex (the canonical split used by tiktoken's
// o200k_base encoding). Splits text into "words" before BPE is applied to each.
// ---------------------------------------------------------------------------

const O200K_PAT = new RegExp(
  "[^\\r\\n\\p{L}\\p{N}]?[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]*[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]+(?:'(?:[sS]|[dD]|[mM]|[tT]|[lL][lL]|[vV][eE]|[rR][eE]))?|" +
  "[^\\r\\n\\p{L}\\p{N}]?[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]+[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]*(?:'(?:[sS]|[dD]|[mM]|[tT]|[lL][lL]|[vV][eE]|[rR][eE]))?|" +
  "\\p{N}{1,3}|" +
  " ?[^\\s\\p{L}\\p{N}]+[\\r\\n/]*|" +
  "\\s*[\\r\\n]+|" +
  "\\s+(?!\\S)|" +
  "\\s+",
  'gu'
);

// UTF-8 encoder (browser + node both have TextEncoder).
const _enc = new TextEncoder();

// ---------------------------------------------------------------------------
// BPE merge for a single pre-token's byte sequence -> number of merged tokens.
// This mirrors tiktoken's byte_pair_encode; we only need the COUNT, so we track
// piece boundaries as an array of [start,end) ranges over the byte array.
// ---------------------------------------------------------------------------

function bpeCountForBytes(bytes, ranks) {
  if (bytes.length === 0) return 0;
  if (bytes.length === 1) return 1; // every single byte is guaranteed to be a token

  // parts[i] = start index of piece i; the piece spans [parts[i], parts[i+1]).
  // We keep a sentinel end so the final piece is [parts[n-1], parts[n]).
  const parts = [];
  for (let i = 0; i <= bytes.length; i++) parts.push(i);

  const rankOf = (startIdx, endIdx) => {
    // rank of the merged token bytes[start..end); Infinity if not mergeable.
    if (endIdx > bytes.length) return Infinity;
    let key = '';
    for (let i = startIdx; i < endIdx; i++) key += String.fromCharCode(bytes[i]);
    const r = ranks.get(key);
    return r === undefined ? Infinity : r;
  };

  // getRank of pair at position i in parts: merge piece i and i+1.
  const pairRank = (i) => {
    if (i + 2 >= parts.length) return Infinity; // no pair beyond the end
    return rankOf(parts[i], parts[i + 2]);
  };

  while (parts.length > 2) {
    // Find the adjacent pair with the minimum merge rank.
    let minRank = Infinity;
    let minIdx = -1;
    for (let i = 0; i < parts.length - 2; i++) {
      const r = pairRank(i);
      if (r < minRank) {
        minRank = r;
        minIdx = i;
      }
    }
    if (minIdx === -1 || minRank === Infinity) break; // nothing left to merge
    // Merge: remove the boundary at minIdx+1 (join piece minIdx and minIdx+1).
    parts.splice(minIdx + 1, 1);
  }

  return parts.length - 1; // number of pieces
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Exact o200k_base token count for `text` (the GPT-family BPE count).
 * Pure function. Empty string -> 0.
 * @param {string} text
 * @returns {number}
 */
export function countTokensO200k(text) {
  if (typeof text !== 'string') {
    throw new TypeError('countTokensO200k expects a string');
  }
  if (text.length === 0) return 0;
  const ranks = getRanks();
  let total = 0;
  // Match pre-tokens, then BPE each.
  const matches = text.match(O200K_PAT);
  if (!matches) return 0;
  for (const piece of matches) {
    const bytes = _enc.encode(piece);
    total += bpeCountForBytes(bytes, ranks);
  }
  return total;
}

// ---------------------------------------------------------------------------
// Per-family adjustment factors (honest estimates).
//
// Only the GPT family (o200k_base) is exact. Anthropic and Google do not publish
// downloadable tokenizers, so we scale the exact o200k_base count by a documented
// factor to approximate each family's token count for the SAME text.
//
//  - openai:  1.00  (exact — this IS o200k_base)
//  - anthropic-legacy (Sonnet 4.6 and earlier): ~1.15. Anthropic's older
//    tokenizer runs a bit denser than o200k for typical English/code.
//  - anthropic-new (Opus 4.7+ / Sonnet 5 / Opus 5 / Fable 5): Anthropic's own
//    docs state the 4.7-era tokenizer produces "approximately 30% more tokens
//    for the same text" than the prior generation -> ~1.15 * 1.30 ≈ 1.50 vs
//    o200k. We encode that directly as 1.50.
//  - google (Gemini): ~1.08. Gemini's SentencePiece runs slightly denser than
//    o200k for mixed English/code.
//
// These are transparently labelled "estimate" in the UI with a tooltip. They are
// deliberately conservative round numbers, not false precision.
// ---------------------------------------------------------------------------

export const FAMILY_FACTORS = {
  openai: 1.0,
  'anthropic-legacy': 1.15,
  'anthropic-new': 1.5,
  google: 1.08,
};

/**
 * Whether a family's count is exact (true only for the GPT/o200k path).
 * @param {string} family
 * @returns {boolean}
 */
export function isExactFamily(family) {
  return family === 'openai';
}

/**
 * Adjusted token count for a model family, given the exact o200k base count.
 * @param {number} baseCount exact o200k_base count
 * @param {string} family one of FAMILY_FACTORS keys
 * @returns {number} rounded token estimate for that family
 */
export function adjustedCount(baseCount, family) {
  const factor = FAMILY_FACTORS[family];
  if (factor === undefined) {
    throw new RangeError(`unknown token family: ${family}`);
  }
  if (factor === 1.0) return baseCount;
  return Math.round(baseCount * factor);
}
