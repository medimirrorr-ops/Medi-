/**
 * MediMirror decision policy. The single source of truth for web, API parity tests and mobile.
 * Mirrors `policy()` in ml/train_ham10000.py. Thresholds come from meta.json, never from code.
 *
 * Order of rules:
 *   0. Photo-quality gate failed            -> cant_tell
 *   1. P(urgent classes) >= theta_urgent    -> see_a_doctor_soon
 *      or P(melanoma) >= theta_mel (optional) -> see_a_doctor_soon
 *   2. top probability < theta_conf         -> cant_tell
 *   3. top class in monitor group           -> monitor
 *   4. otherwise                            -> low_concern ("not an all-clear")
 *   5. Escalation (user-reported bleeding or change, or measured growth) can only move the
 *      outcome UP to see_a_doctor_soon. Nothing ever lowers risk after the model.
 */

export type Outcome = 'see_a_doctor_soon' | 'monitor' | 'low_concern' | 'cant_tell';
export type ClassGroup = 'urgent' | 'monitor' | 'low_concern';

export interface ModelMeta {
  name: string;
  version: string;
  classes: { id: string; label: string; group: ClassGroup }[];
  input: { shape: number[]; mean: number[]; std: number[]; scale: number };
  calibration: { temperature: number };
  policy: { theta_urgent: number; theta_conf: number; theta_mel?: number };
  gradcam?: { passed: boolean };
}

export interface Escalation {
  bleeding?: boolean;
  /** User reports a recent change in size, shape or colour (the E in ABCDE). */
  changed?: boolean;
  /** Growth in mm since the previous scan of the same spot, if measured with the ruler. */
  growthMm?: number;
}

export interface PolicyResult {
  outcome: Outcome;
  probabilities: Record<string, number>;
  topClass: string;
  topProbability: number;
  urgentScore: number;
  escalated: boolean;
  reason: 'quality' | 'urgent' | 'low_confidence' | 'monitor' | 'low_concern' | 'escalation';
}

/** Growth at or above this is treated as a change worth a doctor's look. */
export const GROWTH_ESCALATION_MM = 1.0;

export function softmax(logits: ArrayLike<number>, temperature = 1): number[] {
  if (!(temperature > 0)) throw new Error('temperature must be > 0');
  const z = Array.from(logits, (v) => v / temperature);
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export function decide(
  logits: ArrayLike<number>,
  meta: ModelMeta,
  opts: { qualityPassed: boolean; escalation?: Escalation } = { qualityPassed: true },
): PolicyResult {
  if (logits.length !== meta.classes.length) {
    throw new Error(`expected ${meta.classes.length} logits, got ${logits.length}`);
  }
  const p = softmax(logits, meta.calibration.temperature);
  const probabilities: Record<string, number> = {};
  meta.classes.forEach((c, i) => (probabilities[c.id] = p[i]));

  let top = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[top]) top = i;
  const urgentScore = meta.classes.reduce((s, c, i) => (c.group === 'urgent' ? s + p[i] : s), 0);
  const base = { probabilities, topClass: meta.classes[top].id, topProbability: p[top], urgentScore };

  // optional melanoma rule (plan v7, 4A): P(melanoma) alone can also send to a doctor soon
  const melIdx = meta.classes.findIndex((c) => c.id === 'mel');
  const melHit = meta.policy.theta_mel != null && melIdx >= 0 && p[melIdx] >= meta.policy.theta_mel;

  let outcome: Outcome;
  let reason: PolicyResult['reason'];
  if (!opts.qualityPassed) {
    outcome = 'cant_tell';
    reason = 'quality';
  } else if (urgentScore >= meta.policy.theta_urgent || melHit) {
    outcome = 'see_a_doctor_soon';
    reason = 'urgent';
  } else if (p[top] < meta.policy.theta_conf) {
    outcome = 'cant_tell';
    reason = 'low_confidence';
  } else if (meta.classes[top].group === 'monitor') {
    outcome = 'monitor';
    reason = 'monitor';
  } else {
    outcome = 'low_concern';
    reason = 'low_concern';
  }

  const esc = opts.escalation;
  const shouldEscalate =
    !!esc && (esc.bleeding === true || esc.changed === true || (esc.growthMm ?? 0) >= GROWTH_ESCALATION_MM);
  if (shouldEscalate && outcome !== 'see_a_doctor_soon') {
    return { ...base, outcome: 'see_a_doctor_soon', escalated: true, reason: 'escalation' };
  }
  return { ...base, outcome, escalated: false, reason };
}

/** Grad-CAM for the top class from the ONNX `cam` output ([1, C, h, w]); null if not allowed. */
export function gradcamFor(
  cam: Float32Array,
  dims: readonly number[],
  classIndex: number,
  meta: ModelMeta,
): Float32Array | null {
  if (!meta.gradcam?.passed) return null;
  const [, c, h, w] = dims;
  if (classIndex < 0 || classIndex >= c) return null;
  const out = cam.slice(classIndex * h * w, (classIndex + 1) * h * w);
  let max = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(0, out[i]);
    if (out[i] > max) max = out[i];
  }
  if (max === 0) return null;
  for (let i = 0; i < out.length; i++) out[i] /= max;
  return out;
}
