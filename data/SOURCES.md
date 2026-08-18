# Pricing & model sources

**Last verified: 2026-08-17.** All prices are USD per 1 million tokens (MTok), taken
from each provider's official documentation. LLM pricing changes often — treat these
as a snapshot and re-check the source links before making budget decisions.

## Anthropic — Claude

- Models overview: <https://platform.claude.com/docs/en/about-claude/models/overview>
- Pricing: <https://platform.claude.com/docs/en/about-claude/pricing>

| Model | Input | Output | Cache read | Context |
| --- | ---: | ---: | ---: | ---: |
| Claude Fable 5 | $10 | $50 | $1 | 1M |
| Claude Opus 5 | $5 | $25 | $0.50 | 1M |
| Claude Sonnet 5 | $2 | $10 | $0.20 | 1M |
| Claude Haiku 4.5 | $1 | $5 | $0.10 | 200k |
| Claude Opus 4.8 (legacy) | $5 | $25 | $0.50 | 1M |
| Claude Sonnet 4.6 (legacy) | $3 | $15 | $0.30 | 1M |

Note (direct from Anthropic docs): "Claude 4.7 and later models … use a newer tokenizer …
This tokenizer produces approximately 30% more tokens for the same text." That is why
LLMCost applies a higher estimate factor to the new-tokenizer Claude models than to the
legacy ones. Anthropic does not publish a downloadable tokenizer, so Claude counts here
are estimates, not exact.

## OpenAI — GPT

- Pricing: <https://developers.openai.com/api/docs/pricing> (redirect from
  <https://platform.openai.com/docs/pricing>)

| Model | Input | Cached input | Output | Context |
| --- | ---: | ---: | ---: | ---: |
| GPT-5.6 Sol | $5 | $0.50 | $30 | 400k |
| GPT-5.6 Terra | $2 | $0.20 | $12 | 400k |
| GPT-5.6 Luna | $0.20 | $0.02 | $1.20 | 400k |
| GPT-5.5 | $5 | $0.50 | $30 | 400k |
| GPT-5.4 | $2.50 | $0.25 | $15 | 400k |
| GPT-5.4 Mini | $0.75 | $0.075 | $4.50 | 400k |
| GPT-5.4 Nano | $0.20 | $0.02 | $1.25 | 400k |
| GPT-5 | $1.25 | $0.125 | $10 | 400k |
| GPT-5 Mini | $0.25 | $0.025 | $2 | 400k |
| GPT-5 Nano | $0.05 | $0.005 | $0.40 | 400k |
| GPT-4.1 | $2 | $0.50 | $8 | 1,047,576 |
| GPT-4.1 Mini | $0.40 | $0.10 | $1.60 | 1,047,576 |
| GPT-4.1 Nano | $0.10 | $0.025 | $0.40 | 1,047,576 |
| GPT-4o | $2.50 | $1.25 | $10 | 128k |
| GPT-4o Mini | $0.15 | $0.075 | $0.60 | 128k |

GPT-family token counts are EXACT: LLMCost vendors the o200k_base BPE rank table
(the tokenizer used by GPT-4o / GPT-4.1 / GPT-5) and runs the byte-pair-encoding
merge locally. Verified against the reference `gpt-tokenizer` npm package at build time.

## Google — Gemini

- Pricing: <https://ai.google.dev/gemini-api/docs/pricing>

| Model | Input (≤200k) | Output (≤200k) | Cache read | Context |
| --- | ---: | ---: | ---: | ---: |
| Gemini 3.1 Pro | $2 | $12 | $0.20 | 1M |
| Gemini 3.7 Flash | $0.75 | $3.75 | $0.075 | 1M |
| Gemini 3.5 Flash | $1.50 | $9 | $0.15 | 1M |
| Gemini 3.5 Flash-Lite | $0.30 | $2.50 | $0.03 | 1M |
| Gemini 2.5 Pro | $1.25 | $10 | $0.125 | 1M |
| Gemini 2.5 Flash | $0.30 | $2.50 | $0.03 | 1M |
| Gemini 2.5 Flash-Lite | $0.10 | $0.40 | $0.01 | 1M |

LLMCost uses the standard (≤200k-token) tier rates. Some Gemini Pro models charge a
higher rate above 200k input tokens; that tiering is not modeled here — see the source
for the >200k rates. Gemini's tokenizer is not publicly downloadable, so Gemini counts
are estimates.

## DeepSeek

- Pricing / models: <https://api-docs.deepseek.com/quick_start/pricing>,
  cross-checked at <https://benchlm.ai/deepseek/api-pricing>

| Model | Input (cache miss) | Input (cache hit) | Output | Context |
| --- | ---: | ---: | ---: | ---: |
| DeepSeek V4 Pro | $0.435 | $0.003625 | $0.87 | 1M |
| DeepSeek V4 Flash | $0.14 | $0.0028 | $0.28 | 1M |

DeepSeek has signaled a broader price increase without a published effective date; these
are the rates published as of 2026-08-17. DeepSeek's tokenizer is not the same as
o200k_base; LLMCost uses the exact GPT count as a close proxy for DeepSeek token counts.

## Groq (hosted open models)

- Pricing: <https://groq.com/pricing/> (cross-checked via CloudZero and eesel Groq guides)

| Model | Input | Output | Context |
| --- | ---: | ---: | ---: |
| Kimi K2 (Groq) | $1 | $3 | 256k |
| Llama 4 Scout (Groq) | $0.11 | $0.34 | 131k |

Groq hosts open-weight models whose native tokenizers differ from o200k_base; the exact
GPT count is used as a proxy for their token counts.
