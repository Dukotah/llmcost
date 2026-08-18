# LLMCost

[![CI](https://github.com/Dukotah/llmcost/actions/workflows/ci.yml/badge.svg)](https://github.com/Dukotah/llmcost/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-5eead4.svg)](LICENSE)

**Paste any text and instantly see the token count and estimated API cost across the major language models — so you can compare costs before your bill surprises you.**

**Live demo → https://dukotah.github.io/llmcost/**

LLMCost runs entirely in your browser. Nothing you paste is uploaded — token counting and cost math happen locally, offline, with zero network calls.

---

## Features

- **Exact GPT token counts.** LLMCost ships the real `o200k_base` byte-pair-encoding tokenizer (the one GPT-4o / GPT-4.1 / GPT-5 use) and runs the BPE merge locally. Counts are verified against the reference `gpt-tokenizer` library — not an approximation.
- **Honest estimates for Claude and Gemini.** Those providers do not publish downloadable tokenizers, so LLMCost scales the exact count by a documented per-family factor and labels those rows as estimates (with a tooltip explaining why). Anthropic's own docs note that their newer tokenizer produces ~30% more tokens for the same text — that adjustment is baked in.
- **Cost across 30+ current models** from Anthropic, OpenAI, Google, DeepSeek, and Groq — sorted cheapest-first, with input, output, per-call and estimated-monthly cost.
- **Context-window fit bar** per model — see at a glance whether your input plus expected output fits, and by how much it overflows when it doesn't.
- **Expected-output tokens + calls-per-day** inputs drive a monthly projection.
- **Cached-input fraction** applies each model's cache-read rate to the portion of input you expect to be a cache hit.
- **Copy as Markdown** — one click gives you a comparison table ready to paste into a PR or a doc.
- **Live counts** for tokens, characters (code points), and words as you type.
- **4 built-in examples** loadable in one click.

## How it works

1. You paste text. LLMCost runs the vendored `o200k_base` tokenizer in `src/tokenize.js` to get the **exact** GPT token count.
2. For non-GPT families, that base count is multiplied by a documented adjustment factor (`FAMILY_FACTORS`) to estimate the provider's token count.
3. `src/model.js` computes input/output/total/monthly cost per model from `data/pricing.json`, plus context-window fit. It's a pure function — the tests import the exact same code the page does.
4. Everything is rendered client-side. There is no backend and no telemetry.

The tokenizer, cost math, and example data are pure, dependency-free ES modules with no DOM access. `src/app.js` is the only file that touches the DOM, and user input is always inserted with `textContent` / DOM node construction — never `innerHTML` with raw input.

## Accuracy & honesty

- **GPT counts are exact.** The `o200k_base` rank table is vendored under `vendor/` with its MIT license header intact, and the BPE implementation is verified against `gpt-tokenizer` in the test suite.
- **Claude / Gemini / DeepSeek / Groq counts are estimates.** Their exact tokenizers are not publicly downloadable. LLMCost uses the exact GPT count scaled by a per-family factor. These rows are marked with an asterisk and a tooltip. Treat them as ballpark, not invoice-exact.
- **Prices change often.** Every price in `data/pricing.json` was verified against the provider's official documentation on the `lastVerified` date shown in the app. Every source is cited in [`data/SOURCES.md`](data/SOURCES.md). Re-check before making budget decisions.

## Limitations

- Estimates for non-GPT providers can be off for unusual content (heavy non-Latin scripts, lots of code, unusual whitespace). The factor is a conservative round number, not a per-string model.
- Vision, audio, tool-call overhead, batch discounts, and above-200k tiered Gemini pricing are **not** modeled — this is a text token-and-price calculator, not a full billing simulator.
- Pricing is a manual snapshot. It is only as current as `lastVerified`.

## Comparison

| | LLMCost | OpenAI Tokenizer page | tiktoken (Python) | Vendor pricing calculators |
| --- | --- | --- | --- | --- |
| Runs in the browser, nothing uploaded | ✅ | ✅ | ❌ (local script) | usually ✅ |
| Exact GPT token count | ✅ | ✅ | ✅ | rarely |
| Cost across **multiple providers** side by side | ✅ | ❌ | ❌ | ❌ (single vendor) |
| Claude / Gemini estimates (labelled) | ✅ | ❌ | ❌ | ❌ |
| Context-window fit indicator | ✅ | ❌ | ❌ | rarely |
| Monthly projection + calls/day | ✅ | ❌ | ❌ | sometimes |
| Copy-as-Markdown comparison | ✅ | ❌ | ❌ | ❌ |
| Open source, no account | ✅ | ✅ | ✅ | rarely |

Estimating an agent **loop**, not a single call? Cost grows quadratically as context accumulates each turn — see **[AgentBurn](https://dukotah.github.io/agentburn/)**.

## Local development

No build step, no runtime dependencies. Any static file server works:

```bash
git clone https://github.com/Dukotah/llmcost.git
cd llmcost
python3 -m http.server 8000
# open http://localhost:8000
```

Run the tests (Node 22+):

```bash
node --test
```

The suite covers the tokenizer against ground-truth fixtures (verified with the reference `gpt-tokenizer`), the cost/context math, caching, hostile and unicode input, the pricing-table schema, and the Markdown export.

## License

MIT © 2026 Dukotah. See [LICENSE](LICENSE).

Vendors the `o200k_base` BPE rank table from OpenAI's [tiktoken](https://github.com/openai/tiktoken) (MIT); its license header is retained in `vendor/o200k_base_ranks.js`.

---

MIT · Built in the open · Part of the Dukotah toolkit — [github.com/Dukotah](https://github.com/Dukotah)
