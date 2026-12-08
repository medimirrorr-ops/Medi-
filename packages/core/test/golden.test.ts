import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { decide, type ModelMeta } from '../src/policy.ts';

// Python policy (ml/train_ham10000.py) and this TS policy must agree on every golden image.
const dirs = ['../../../ml/artifacts', '../../../ml/out_smoke'].map((d) => new URL(d + '/', import.meta.url));
const dir = dirs.find((d) => existsSync(new URL('meta.json', d)));

test('TS policy matches Python policy on golden images', { skip: !dir && 'no ML artifacts yet' }, () => {
  const meta: ModelMeta = JSON.parse(readFileSync(new URL('meta.json', dir!), 'utf8'));
  const golden = JSON.parse(readFileSync(new URL('golden/golden.json', dir!), 'utf8'));
  assert.ok(golden.items.length > 0);
  for (const item of golden.items) {
    const r = decide(item.logits, meta, { qualityPassed: true });
    assert.equal(r.outcome, item.outcome, item.file);
    meta.classes.forEach((c, i) => assert.ok(Math.abs(r.probabilities[c.id] - item.probs[i]) < 1e-5, `${item.file} ${c.id}`));
  }
});
