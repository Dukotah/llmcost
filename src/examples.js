// src/examples.js — built-in sample inputs, loadable in one click. Pure data.

export const EXAMPLES = [
  {
    id: 'blog-post',
    label: 'Blog post draft',
    output: 800,
    text: `Title: Why Your AI Bill Surprised You This Month

Most teams reach for the biggest model by default. It feels safe. But the
difference between a flagship model and a fast one is often 20x on price and
almost invisible on quality for everyday tasks like summarization, extraction,
and routing.

Here is the mistake: you measured the demo, not the bill. A single call looks
cheap. Ten thousand calls a day, each carrying a growing conversation history,
is a different animal. Cost scales with tokens, and tokens scale with context.

Before you ship, paste a representative prompt into a token counter, multiply by
your expected daily volume, and compare a few models side by side. The cheapest
model that clears your quality bar is almost never the one you reached for first.`,
  },
  {
    id: 'system-prompt',
    label: 'Agent system prompt',
    output: 1200,
    text: `You are a coding agent operating inside a user's repository. Follow these rules:

1. Read before you write. Never edit a file you have not opened this session.
2. Prefer the smallest change that satisfies the request. Do not refactor
   unrelated code.
3. All shell commands use absolute paths. The working directory resets between
   calls, so never rely on a prior 'cd'.
4. When you finish a task, run the test suite and report the exact pass/fail
   count. Do not claim success without evidence.
5. If a request is ambiguous, ask one clarifying question rather than guessing.
6. Escape any user-provided text before rendering it into HTML.
7. Commit only when asked. If on the default branch, create a branch first.

Available tools: read_file, write_file, run_command, search. Each tool call is
billed as input tokens on every subsequent turn, so keep tool outputs tight.`,
  },
  {
    id: 'json-payload',
    label: 'JSON API payload',
    output: 400,
    text: `{
  "user": { "id": 48213, "name": "Ada Lovelace", "plan": "pro", "seats": 12 },
  "usage": {
    "period": "2026-08",
    "requests": 184920,
    "input_tokens": 41230550,
    "output_tokens": 9847210,
    "cache_read_tokens": 22100000
  },
  "models": ["gpt-5", "claude-sonnet-5", "gemini-3.7-flash"],
  "flags": { "prompt_caching": true, "batch": false, "streaming": true },
  "notes": "High cache-hit ratio this month; migrate routing tier to a mini model."
}`,
  },
  {
    id: 'chat-transcript',
    label: 'Support chat transcript',
    output: 250,
    text: `User: My deploy is failing with "exit code 137" during the build step.
Agent: Exit 137 means the process was killed, almost always by the OOM killer —
your build ran out of memory. Two quick fixes: raise the runner's memory, or
lower Node's heap ceiling with NODE_OPTIONS=--max-old-space-size.
User: It's a Next.js build on a 2GB runner.
Agent: 2GB is tight for a Next build. Bump the runner to 4GB if you can. If not,
set NODE_OPTIONS="--max-old-space-size=1536" so Node garbage-collects sooner
instead of getting killed, and disable source maps in production to cut memory.
User: Setting the heap flag fixed it. Thanks!
Agent: Glad it's green. Long term, 4GB will build faster — the flag trades memory
for GC pressure, so builds get slower as the app grows.`,
  },
];
