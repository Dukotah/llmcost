import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/examples.js';
import { countTokensO200k } from '../src/tokenize.js';

test('there are between 2 and 4 built-in examples (per the quality bar)', () => {
  assert.ok(EXAMPLES.length >= 2 && EXAMPLES.length <= 4, `got ${EXAMPLES.length}`);
});

test('every example has a unique id, a label, non-trivial text, and an output hint', () => {
  const ids = new Set();
  for (const ex of EXAMPLES) {
    assert.equal(typeof ex.id, 'string');
    assert.ok(ex.id.length > 0);
    assert.ok(!ids.has(ex.id), `duplicate example id ${ex.id}`);
    ids.add(ex.id);
    assert.equal(typeof ex.label, 'string');
    assert.ok(ex.label.length > 0);
    assert.equal(typeof ex.text, 'string');
    assert.ok(ex.text.trim().length > 100, `${ex.id} text too short`);
    assert.equal(typeof ex.output, 'number');
    assert.ok(ex.output > 0);
  }
});

test('every example tokenizes to a non-trivial count', () => {
  for (const ex of EXAMPLES) {
    const n = countTokensO200k(ex.text);
    assert.ok(n > 20, `${ex.id} produced only ${n} tokens`);
  }
});
