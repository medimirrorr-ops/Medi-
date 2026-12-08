import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, softmax, gradcamFor, type ModelMeta } from '../src/policy.ts';

const meta: ModelMeta = {
  name: 'test',
  version: '0',
  classes: [
    { id: 'mel', label: 'Melanoma', group: 'urgent' },
    { id: 'nv', label: 'Melanocytic Nevi', group: 'low_concern' },
    { id: 'bcc', label: 'Basal Cell Ca.', group: 'urgent' },
    { id: 'akiec', label: 'Actinic Keratosis', group: 'monitor' },
    { id: 'bkl', label: 'Benign Keratosis', group: 'low_concern' },
    { id: 'df', label: 'Dermatofibroma', group: 'low_concern' },
    { id: 'vasc', label: 'Vascular Lesion', group: 'monitor' },
  ],
  input: { shape: [1, 3, 224, 224], mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], scale: 1 / 255 },
  calibration: { temperature: 1 },
  policy: { theta_urgent: 0.2, theta_conf: 0.4 },
  gradcam: { passed: true },
};

/** Logits whose softmax (T=1) equals the given probabilities. */
const L = (...p: number[]) => p.map(Math.log);

test('softmax sums to 1 and respects temperature', () => {
  const p = softmax([1, 2, 3]);
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-12);
  const flat = softmax([1, 2, 3], 10);
  assert.ok(Math.max(...flat) < Math.max(...p));
  assert.throws(() => softmax([1], 0));
});

test('quality failure always gives cant_tell', () => {
  const r = decide(L(0.9, 0.02, 0.02, 0.02, 0.02, 0.01, 0.01), meta, { qualityPassed: false });
  assert.equal(r.outcome, 'cant_tell');
  assert.equal(r.reason, 'quality');
});

test('urgent sum at threshold flags see_a_doctor_soon even when nevus is top', () => {
  const r = decide(L(0.1, 0.7, 0.1, 0.025, 0.025, 0.025, 0.025), meta, { qualityPassed: true });
  assert.equal(r.topClass, 'nv');
  assert.equal(r.outcome, 'see_a_doctor_soon');
});

test('low confidence abstains', () => {
  const r = decide(L(0.05, 0.3, 0.05, 0.2, 0.2, 0.1, 0.1), meta, { qualityPassed: true });
  assert.equal(r.outcome, 'cant_tell');
  assert.equal(r.reason, 'low_confidence');
});

test('monitor and low concern groups', () => {
  assert.equal(decide(L(0.05, 0.1, 0.05, 0.6, 0.1, 0.05, 0.05), meta).outcome, 'monitor');
  assert.equal(decide(L(0.05, 0.1, 0.05, 0.05, 0.1, 0.05, 0.6), meta).outcome, 'monitor');
  assert.equal(decide(L(0.05, 0.8, 0.05, 0.025, 0.025, 0.025, 0.025), meta).outcome, 'low_concern');
});

test('escalation only raises risk', () => {
  const low = L(0.05, 0.8, 0.05, 0.025, 0.025, 0.025, 0.025);
  assert.equal(decide(low, meta, { qualityPassed: true, escalation: { bleeding: true } }).outcome, 'see_a_doctor_soon');
  assert.equal(decide(low, meta, { qualityPassed: true, escalation: { growthMm: 1.2 } }).outcome, 'see_a_doctor_soon');
  assert.equal(decide(low, meta, { qualityPassed: true, escalation: { growthMm: 0.3 } }).outcome, 'low_concern');
  assert.equal(decide(low, meta, { qualityPassed: true, escalation: { changed: true } }).outcome, 'see_a_doctor_soon');
  const r = decide(low, meta, { qualityPassed: false, escalation: { bleeding: true } });
  assert.equal(r.outcome, 'see_a_doctor_soon', 'bleeding spot gets a doctor referral even from a bad photo');
});

test('rejects wrong number of logits', () => {
  assert.throws(() => decide([1, 2, 3], meta));
});

test('gradcam is hidden unless the sanity check passed', () => {
  const cam = new Float32Array(7 * 2 * 2).map((_, i) => i - 5);
  const g = gradcamFor(cam, [1, 7, 2, 2], 1, meta)!;
  assert.equal(g.length, 4);
  assert.equal(Math.max(...g), 1);
  assert.equal(gradcamFor(cam, [1, 7, 2, 2], 1, { ...meta, gradcam: { passed: false } }), null);
});

test('optional melanoma threshold (theta_mel) can only raise the outcome', () => {
  // urgent sum 0.13 is below theta_urgent 0.2, nevus is top and confident: low concern without theta_mel
  const logits = L(0.12, 0.8, 0.01, 0.02, 0.03, 0.01, 0.01);
  assert.equal(decide(logits, meta).outcome, 'low_concern');
  const withMel = { ...meta, policy: { ...meta.policy, theta_mel: 0.1 } };
  const r = decide(logits, withMel);
  assert.equal(r.outcome, 'see_a_doctor_soon');
  assert.equal(r.reason, 'urgent');
  // melanoma below theta_mel: unchanged
  assert.equal(decide(L(0.05, 0.87, 0.01, 0.02, 0.03, 0.01, 0.01), withMel).outcome, 'low_concern');
});
