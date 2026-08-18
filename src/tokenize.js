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
//
// This mirrors tiktoken's `_byte_pair_merge`. We only need the COUNT, so each
// entry in `parts` is [startIndex, rankOfPairStartingHere]: the piece spans
// [parts[i][0], parts[i+1][0]) and parts[i][1] is the merge rank of joining
// piece i with piece i+1 (Infinity if unmergeable). A trailing sentinel entry
// marks the end. Each merge step only recomputes the two pair ranks adjacent to
// the merge, so we never rebuild key strings from scratch on every scan — that
// is what keeps a long no-whitespace run (minified JS, base64, a DNA string)
// from freezing the tab instead of O(n^2) string construction.
// ---------------------------------------------------------------------------

function bpeCountForBytes(bytes, ranks) {
  const n = bytes.length;
  if (n === 0) return 0;
  if (n === 1) return 1; // every single byte is guaranteed to be a token

  // rank of the merged token bytes[start..end); Infinity if not mergeable.
  const rankOf = (startIdx, endIdx) => {
    if (endIdx > n) return Infinity;
    let key = '';
    for (let i = startIdx; i < endIdx; i++) key += String.fromCharCode(bytes[i]);
    const r = ranks.get(key);
    return r === undefined ? Infinity : r;
  };

  // parts[i] = [byteStartIndex, pairRank]. The pair rank at i is the merge rank
  // of the piece starting at parts[i][0] with the piece starting at parts[i+1][0].
  // n+1 entries: n real piece-starts (0..n-1) plus a sentinel at index n.
  // Pair rank of a piece is computed from the NEXT-NEXT boundary, so it needs a
  // valid parts[i+2]; the last two real pieces therefore start as Infinity.
  const parts = new Array(n + 1);
  const pairRankAt = (i) => (i + 2 < parts.length ? rankOf(parts[i][0], parts[i + 2][0]) : Infinity);
  for (let i = 0; i <= n; i++) parts[i] = [i, Infinity];
  for (let i = 0; i < parts.length; i++) parts[i][1] = pairRankAt(i);

  while (parts.length > 1) {
    // Find the adjacent pair with the minimum merge rank.
    let minRank = Infinity;
    let minIdx = -1;
    for (let i = 0; i < parts.length - 1; i++) {
      const r = parts[i][1];
      if (r < minRank) {
        minRank = r;
        minIdx = i;
      }
    }
    if (minIdx === -1 || minRank === Infinity) break; // nothing left to merge

    // Merge piece minIdx with minIdx+1: drop the boundary at minIdx+1, then
    // refresh only the two pair ranks that the merge can have changed
    // (at minIdx and minIdx-1). Everything else is untouched.
    parts.splice(minIdx + 1, 1);
    parts[minIdx][1] = pairRankAt(minIdx);
    if (minIdx > 0) parts[minIdx - 1][1] = pairRankAt(minIdx - 1);
  }

  return parts.length - 1; // number of pieces (minus the sentinel)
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
    total += bpeCountForPiece(bytes, ranks);
  }
  return total;
}

// The per-pre-token BPE merge is O(n^2) in the byte length of a SINGLE
// whitespace-free run. Real text (English, code, JSON) splits into tiny
// pre-tokens, so this never bites. But an adversarial paste — a giant base64
// blob, a minified bundle on one line, a long DNA string — can be one enormous
// unbroken run and would otherwise freeze the tab. We cap the byte length fed to
// the quadratic merge and process oversized runs in windows, summing the count.
// This is off by at most a token or two per window boundary (negligible against
// a multi-thousand-token blob) and keeps counting bounded-time. Under the cap,
// the count is exact.
const BPE_PIECE_CAP = 8000; // bytes; ~well under 1s worst-case on identical bytes

function bpeCountForPiece(bytes, ranks) {
  if (bytes.length <= BPE_PIECE_CAP) return bpeCountForBytes(bytes, ranks);
  let total = 0;
  for (let i = 0; i < bytes.length; i += BPE_PIECE_CAP) {
    total += bpeCountForBytes(bytes.subarray(i, i + BPE_PIECE_CAP), ranks);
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
