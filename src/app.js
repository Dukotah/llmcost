// src/app.js — thin DOM glue. All real logic lives in the pure modules it imports.
// Nothing here touches the network. User input is only ever inserted via
// textContent / DOM node construction — never innerHTML with raw input.

import { countTokensO200k } from './tokenize.js';
import { computeAll, formatUSD, formatTokens, toMarkdown } from './model.js';
import { EXAMPLES } from './examples.js';

const $ = (sel) => document.querySelector(sel);

let PRICING = null;
let lastRows = [];
let lastMeta = {};

const els = {
  input: $('#input'),
  tok: $('#tok-count'),
  chars: $('#char-count'),
  words: $('#word-count'),
  output: $('#output-tokens'),
  calls: $('#calls-per-day'),
  cached: $('#cached-fraction'),
  results: $('#results'),
  copyBtn: $('#copy-md'),
  examples: document.querySelector('.examples'),
  toast: $('#toast'),
  verified: $('#verified-date'),
};

// ---------------------------------------------------------------------------
// Load the pricing table (a static JSON asset shipped alongside the page — a
// same-origin file read, not a third-party network call).
// ---------------------------------------------------------------------------
async function loadPricing() {
  try {
    const res = await fetch('data/pricing.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    PRICING = await res.json();
    if (els.verified && PRICING.lastVerified) {
      els.verified.textContent = PRICING.lastVerified;
    }
    return true;
  } catch (err) {
    els.results.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'empty';
    const b = document.createElement('div');
    b.className = 'big';
    b.setAttribute('aria-hidden', 'true');
    b.textContent = '⚠️';
    const p = document.createElement('p');
    p.textContent =
      'Could not load the pricing table (data/pricing.json). Token counting still works above.';
    box.append(b, p);
    els.results.append(box);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Input helpers
// ---------------------------------------------------------------------------
function countWords(text) {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

function clampInt(el, min, max) {
  let v = parseInt(el.value, 10);
  if (!Number.isFinite(v)) v = min;
  if (v < min) v = min;
  if (max != null && v > max) v = max;
  return v;
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
function render() {
  const text = els.input.value;
  let baseTokens = 0;
  try {
    baseTokens = countTokensO200k(text);
  } catch {
    baseTokens = 0;
  }

  els.tok.textContent = formatTokens(baseTokens);
  els.chars.textContent = formatTokens([...text].length); // count code points, not UTF-16 units
  els.words.textContent = formatTokens(countWords(text));

  if (!PRICING) return; // pricing failed to load; counts still shown

  const outTokens = clampInt(els.output, 0, 100_000_000);
  const callsPerDay = clampInt(els.calls, 0, 10_000_000);
  const cachedPct = clampInt(els.cached, 0, 100);
  const cachedFraction = cachedPct / 100;

  const rows = computeAll(PRICING.models, baseTokens, outTokens, {
    callsPerDay,
    cachedFraction,
  });
  lastRows = rows;
  lastMeta = { inputTokens: baseTokens, outputTokens: outTokens, callsPerDay };

  if (baseTokens === 0 && outTokens === 0) {
    renderEmpty();
    return;
  }
  renderTable(rows);
}

function renderEmpty() {
  els.results.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'empty';
  const big = document.createElement('div');
  big.className = 'big';
  big.setAttribute('aria-hidden', 'true');
  big.textContent = '🧮';
  const p = document.createElement('p');
  p.textContent = 'Paste text or load an example to see token counts and per-model cost.';
  box.append(big, p);
  els.results.append(box);
}

function renderTable(rows) {
  els.results.innerHTML = '';
  const table = document.createElement('table');
  table.className = 'cost';

  const thead = document.createElement('thead');
  const htr = document.createElement('tr');
  const headers = [
    ['Model', 'l'],
    ['Tokens', ''],
    ['Input', ''],
    ['Output', ''],
    ['Total / call', ''],
    ['Est. monthly', ''],
    ['Context fit', 'l fit'],
  ];
  for (const [label, cls] of headers) {
    const th = document.createElement('th');
    if (cls) th.className = cls;
    th.textContent = label;
    htr.append(th);
  }
  thead.append(htr);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const r of rows) {
    tbody.append(rowEl(r));
  }
  table.append(tbody);
  els.results.append(table);
}

function rowEl(r) {
  const tr = document.createElement('tr');

  // Model + provider
  const tdModel = document.createElement('td');
  tdModel.className = 'l';
  const name = document.createElement('span');
  name.className = 'model-name';
  name.textContent = r.model.name;
  tdModel.append(name);
  if (!r.exact) {
    const est = document.createElement('span');
    est.className = 'est-mark';
    est.textContent = ' *';
    est.title = 'Token count is an estimate — this provider does not publish a downloadable tokenizer.';
    tdModel.append(est);
  }
  tdModel.append(document.createElement('br'));
  const prov = document.createElement('span');
  prov.className = 'model-provider';
  prov.textContent = r.model.provider;
  tdModel.append(prov);
  tr.append(tdModel);

  // tokens (input)
  tr.append(cell(formatTokens(r.inputTokens), 'mono'));
  // input $
  tr.append(cell(formatUSD(r.inputCost), 'mono'));
  // output $
  tr.append(cell(formatUSD(r.outputCost), 'mono'));
  // total
  tr.append(cell(formatUSD(r.totalCost), 'total-cell'));
  // monthly
  tr.append(cell(formatUSD(r.monthlyCost), 'mono'));

  // context fit bar
  const tdFit = document.createElement('td');
  tdFit.className = 'l fit';
  const bar = document.createElement('div');
  bar.className = 'fit-bar';
  const ratio = r.contextRatio;
  const fillPct = Math.min(100, Math.max(1, ratio * 100));
  const fill = document.createElement('span');
  fill.style.width = fillPct + '%';
  if (!r.fits) bar.classList.add('over');
  else if (ratio > 0.8) bar.classList.add('warn');
  bar.append(fill);
  const label = document.createElement('div');
  label.className = 'fit-label' + (r.fits ? '' : ' over');
  if (r.fits) {
    label.textContent =
      formatTokens(r.contextUsed) + ' / ' + formatTokens(r.model.context) +
      ' (' + Math.round(ratio * 100) + '%)';
  } else {
    label.textContent =
      'exceeds ' + formatTokens(r.model.context) + ' by ' +
      formatTokens(r.contextUsed - r.model.context);
  }
  tdFit.append(bar, label);
  tr.append(tdFit);

  return tr;
}

function cell(text, cls) {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = text;
  return td;
}

// ---------------------------------------------------------------------------
// Examples
// ---------------------------------------------------------------------------
function mountExamples() {
  for (const ex of EXAMPLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = ex.label;
    b.addEventListener('click', () => {
      els.input.value = ex.text;
      if (ex.output != null) els.output.value = String(ex.output);
      render();
      els.input.focus();
    });
    els.examples.append(b);
  }
}

// ---------------------------------------------------------------------------
// Copy as Markdown
// ---------------------------------------------------------------------------
async function copyMarkdown() {
  if (!lastRows.length) {
    toast('Nothing to copy yet — paste some text first.');
    return;
  }
  const md = toMarkdown(lastRows, lastMeta);
  try {
    await navigator.clipboard.writeText(md);
    toast('Markdown table copied to clipboard.');
  } catch {
    // Fallback: select-and-copy via a temporary textarea.
    const ta = document.createElement('textarea');
    ta.value = md;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast('Markdown table copied to clipboard.');
    } catch {
      toast('Copy failed — your browser blocked clipboard access.');
    }
    ta.remove();
  }
}

let toastTimer = null;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

// ---------------------------------------------------------------------------
// Wire up
// ---------------------------------------------------------------------------
function init() {
  mountExamples();
  els.input.addEventListener('input', render);
  for (const el of [els.output, els.calls, els.cached]) {
    el.addEventListener('input', render);
  }
  els.copyBtn.addEventListener('click', copyMarkdown);
  loadPricing().then(() => render());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
