# Model card: medimirror-efficientnet-b0 2026.12.08-cpu3

**Intended use:** Pre-screening guidance and tracking of pigmented skin spots. Says which of 7 patterns a photo most resembles and what to do next. Not a diagnosis.

**Not for:** diagnosis, or any use without a clinician's examination.

## Data

HAM10000, split by lesion_id (no lesion in two splits). Manifest SHA-256 `a16df3335d089ef87b30cc9b0953627503f113371e080093ad9f2d56de23d331`.

| split | images | lesions |
|---|---|---|
| train | 7105 | 5306 |
| val | 1467 | 1082 |
| test | 1443 | 1082 |

## Sealed test results (run once)

Top-1 accuracy 84.0% on all test images; 84.8% on the 94.5% where the app gives an answer (the rest get "can't tell"). Balanced accuracy 74.8% (69.2–79.5). ECE 0.030 after temperature scaling (T = 0.907). 95% CIs from a lesion-level bootstrap.

| class | sensitivity | specificity | AUROC |
|---|---|---|---|
| Melanoma | 55.9% (46.4–65.0) | 95.7% (94.5–97.1) | 0.907 (0.873–0.935) |
| Melanocytic Nevi | 92.6% (90.7–94.5) | 83.1% (78.7–87.4) | 0.955 (0.941–0.968) |
| Basal Cell Ca. | 88.2% (80.7–94.3) | 97.7% (96.6–98.6) | 0.989 (0.983–0.994) |
| Actinic Keratosis | 66.0% (51.5–79.4) | 98.9% (98.2–99.3) | 0.966 (0.945–0.984) |
| Benign Keratosis | 66.7% (58.0–75.1) | 96.8% (95.6–97.9) | 0.941 (0.909–0.965) |
| Dermatofibroma | 54.5% (17.9–80.5) | 99.8% (99.5–100.0) | 0.986 (0.960–0.999) |
| Vascular Lesion | 100.0% (100.0–100.0) | 99.8% (99.4–100.0) | 1.000 (1.000–1.000) |

## Decision policy on the test set

τ_urgent = 0.0717, τ_conf = 0.8558 (both fitted on validation only).

- Melanoma + BCC flagged "see a doctor soon": **90.7% (85.3–95.1)**
- Melanomas told "low concern" (the dangerous miss): **8.1% (3.6–13.9)**
- Abstained ("can't tell"): 5.5%

| true class | n | see a doctor soon | monitor | low concern | can't tell |
|---|---|---|---|---|---|
| Melanoma | 161 | 86.3% | 0.6% | 8.1% | 5.0% |
| Melanocytic Nevi | 958 | 22.0% | 0.0% | 73.7% | 4.3% |
| Basal Cell Ca. | 76 | 100.0% | 0.0% | 0.0% | 0.0% |
| Actinic Keratosis | 47 | 48.9% | 38.3% | 4.3% | 8.5% |
| Benign Keratosis | 162 | 44.4% | 0.0% | 41.4% | 14.2% |
| Dermatofibroma | 22 | 68.2% | 0.0% | 22.7% | 9.1% |
| Vascular Lesion | 17 | 11.8% | 76.5% | 0.0% | 11.8% |

## Release gates

| gate | target | result | pass |
|---|---|---|---|
| evaluation_integrity | lesion-disjoint, test once, manifest hashed | a16df3335d08 | yes |
| urgent_caught_val | >= 90% | 92.3% | yes |
| urgent_caught_test | >= 90% | 90.7% | yes |
| melanoma_low_concern_test | <= 5% | 8.1% | **NO** |
| calibration_ece_test | <= 0.05 | 0.030 | yes |
| onnx_parity | <= 1e-3 | 7.2e-06 | yes |
| gradcam_sanity | passes randomisation test | 0.15 | yes |

## Known limitations

- Trained on dermatoscope images, mostly from light-skinned patients, not phone photos.
- Seven pigmented-lesion classes only; anything else gets a forced, meaningless answer.
- A wrong 'low concern' is the most dangerous error; the app never says a spot is safe.
- Cannot replace an examination by a doctor.

Not yet measured (do not claim): performance by Fitzpatrick type V–VI (DDI / Fitzpatrick17k), on-device latency.
## Update 2026-12-08: melanoma threshold (plan v7, phase 4A)

The model file is unchanged. One rule was added to the decision policy: **P(melanoma) ≥ theta_mel → "see a doctor soon"**.
- `theta_mel` = 0.0217, fitted on validation only (target: ≤ 3% of melanomas told "low concern"), then checked once on the sealed test.
- Script: `ml/fit_mel_threshold.py`. The rule can only raise an outcome, never lower it.
- The rule is in `packages/core/src/policy.ts`, `services/api/app/policy.py` and `ml/train_ham10000.py`, with tests.

| Sealed test (HAM10000) | Before | After |
|---|---|---|
| Melanomas told "low concern" (gate ≤ 5%) | 8.1% | **3.7%** (passes) |
| Melanoma + BCC told "see a doctor soon" (gate ≥ 90%) | 90.7% | 96.6% |
| Moles (nevi) sent to a doctor: the cost | 22.0% | 33.2% |
| All photos sent to a doctor | 37.3% | 47.6% |
| "Can't tell" | 5.5% | 3.3% |

| External data (never trained on) | Melanomas told "low concern" before | After |
|---|---|---|
| ISIC 2018 test (1,511 dermatoscope images, 171 melanomas) | 5.3% | 4.1% |
| PAD-UFES-20 (2,298 **phone photos**, 52 melanomas) | 23.1% | **11.5%** (95% CI 3.7–21%) |

The app is used with phone photos, so a new release gate was added: **melanoma told "low concern" on phone photos ≤ 5%**. It fails (11.5%), so the app keeps showing the "preview model" note, now with the phone-photo number.
The fix is more phone-photo training data and a GPU run (plan v7, phase 4B), not a lower gate.
