# MediMirror ML

`train_ham10000.py` runs the whole Phase 1 pipeline in one go. Your laptop has no GPU,
so the real training runs on Kaggle (free, about 1–1.5 hours on a T4).

## Train on Kaggle

1. kaggle.com → **Create → New Notebook**.
2. Right panel → **Add Input** → search `skin-cancer-mnist-ham10000` (by kmader) → Add.
3. Settings: **Accelerator: GPU T4 x2** (use T4, not P100), **Internet: On**.
4. Upload `train_ham10000.py` (File → Upload, or drag it into the notebook), then run:

   ```
   !pip install -q timm onnx onnxruntime
   !python /kaggle/working/train_ham10000.py --out /kaggle/working/out
   ```
   If you uploaded it as a dataset instead, use its path under `/kaggle/input/...`.

5. When it finishes, download `/kaggle/working/out` (right panel → Output). The files that matter:

| File | Use |
|---|---|
| `medimirror.onnx` | the model (logits + Grad-CAM), goes into the web app and the API |
| `meta.json` | temperature, thresholds, classes, preprocessing, all metrics, release gates |
| `golden/` | 10 pre-resized test images + expected logits; the app must reproduce them |
| `MODEL_CARD.md` | the honest results table, for the pitch and the limits page |
| `split_manifest.csv` | which image went to train, val or test (hash is in meta.json) |
| `history.csv`, `logits.npz`, `gradcam/` | training curves, raw outputs, heatmap examples |

Put them in `ml/artifacts/` in this repo and tell Claude. Phase 2 picks them up from there.

## Phase 4B (plan v7): a bigger model that also learns from phone photos

The model in `artifacts/` (EfficientNet-B0, 224 px, dermatoscope images only) passes every gate except phone photos:
on PAD-UFES-20, 11.5% of melanomas are still told "low concern" (target ≤ 5%). The next run trains a larger model
at a higher resolution, on HAM10000 **plus** the PAD-UFES-20 phone photos. It needs a GPU, so it runs on Kaggle (free).

1. **Upload the phone photos once.** Zip the folder `ml/data/pad_ufes` (already prepared on this laptop, about
   2,300 images) → kaggle.com → **Create → New Dataset** → name it `medimirror-pad-ufes` → keep it **Private** → Create.
2. **New notebook** → **Add Input**: `skin-cancer-mnist-ham10000` (by kmader) and your `medimirror-pad-ufes`.
   Settings: **Accelerator: GPU T4 x2**, **Internet: On**. **Session options → Persistence: Files only** helps if the
   session drops.
3. Upload `train_ham10000.py` and run (about 4–5 hours; Kaggle allows 12 hours per session, 30 GPU hours a week):

   ```
   !pip install -q timm onnx onnxruntime
   !cp -r /kaggle/input/medimirror-pad-ufes /kaggle/working/pad_ufes
   !python /kaggle/working/train_ham10000.py --out /kaggle/working/out \
       --arch efficientnet_b3 --img-size 320 --batch-size 32 \
       --extra-data /kaggle/working/pad_ufes --version 2026.12-b3-phone
   ```
   (If the folder inside the dataset has another name, point `--extra-data` at the folder that holds `eval_labels.csv`.)
   Out of GPU memory? Use `--batch-size 24`. Short on time? `--img-size 288`.
4. Download `/kaggle/working/out` and put it in **`ml/runs/b3-phone/`** (not in `artifacts/` yet), then tell Claude.
   Claude checks it against the current model on the same sealed tests and swaps it in only if it is better.

Rules for this run, so the numbers stay honest:

- PAD-UFES-20 is split **by patient** inside the script: one person's photos are never in both training and test.
- The phone-photo gate is then measured **only on the PAD-UFES test split** (`eval_labels_test.csv`), never on
  photos the model trained on. The current 11.5% was measured on all of PAD-UFES because the current model never saw it.
- The HAM10000 sealed test, the ISIC 2018 external test and the melanoma threshold (`fit_mel_threshold.py`, fitted on
  validation only) are run again exactly as before.
- If the new model is not better on the melanoma numbers, the current one stays.

## Smoke test (local, CPU, synthetic images)

Checks the pipeline end to end in a couple of minutes. The numbers are meaningless.

```
ml/.venv/Scripts/python ml/train_ham10000.py --smoke --out ml/out_smoke
```

## What the script does

1. **Audit:** images, lesions, classes and diagnosis methods → `audit.json`.
2. **Split by lesion_id:** 71/14.5/14.5, stratified by diagnosis. No lesion appears in two splits (asserted).
3. **Train EfficientNet-B0:** 2 epochs head-only, then up to 30 epochs of full fine-tuning (AdamW, warmup + cosine, AMP, label smoothing). Phone-like augmentation (JPEG, blur, low resolution, colour, rotation). Sampler weight is count^-0.5, so rare classes are seen more often without overfitting. The best epoch is chosen by **validation balanced accuracy**, with early stopping.
4. **Calibrate:** temperature scaling on validation.
5. **Thresholds (validation only):** τ_urgent catches ≥ 92% of melanoma + BCC on validation (margin over the 90% gate); τ_conf abstains on the least confident 10%.
6. **Sealed test, run once:** per-class sensitivity, specificity and AUROC with lesion-level bootstrap 95% CIs, ECE, policy table, and the dangerous number: melanomas told "low concern".
7. **Grad-CAM:** for EfficientNet the CAM is computed in the forward pass and exported in the ONNX, so the browser gets a *true* Grad-CAM. Verified against autograd and with a weight-randomisation sanity check. The app shows it only if `meta.json → gradcam.passed` is true.
8. **Export:** ONNX opset 17, parity with PyTorch checked (≤ 1e-3), golden set, `meta.json`, `MODEL_CARD.md`.

If a release gate fails, the script still finishes and reports it. The fix is to soften
or hide the feature, never to lower the gate.

## Why there is no automatic "this is not skin" refusal (checked 8 Dec 2026)
Two simple detectors were measured, both on all 10,015 HAM10000 images plus 1,511 ISIC 2018 test images (real lesions), and on 87 photos that are not skin (Windows wallpapers and app screenshots):

| Detector | Result |
|---|---|
| Skin-colour share (YCbCr, Chai & Ngan) | Some real dermoscopy images have a skin-colour share of 0 (blue/purple tint), so no threshold can accept every real lesion. |
| Model energy (logsumexp of the logits) | The threshold that keeps every ISIC 2018 lesion catches only 9 of the 87 non-skin photos. |

A refusal that rejects real lesion photos would delay care, so neither detector is used. The app instead:
- asks for a retake when the quality check fails (blur, dark, glare);
- tells people to photograph only the spot, close up and in daylight;
- returns "Can't tell from this photo" when the model is unsure.

A proper detector needs a labelled set of non-skin photos; that is future work.
