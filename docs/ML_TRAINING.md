# Training the skin-check model: what we do now, and how to do it better

Written for whoever trains or reviews the MediMirror skin model. Status as of 2026-12-08.

## 1. What the model is today

- **Architecture:** EfficientNet-B0 (timm), 224 px input, 7 HAM10000 classes, exported to ONNX.
  - The phone runs it with onnxruntime-web; the API runs the same file.
- **Training hardware:** this laptop's CPU (no GPU). One epoch over HAM10000 takes about 25 minutes.
- **Data**
  - **HAM10000:** 10,015 dermatoscope images of 7,470 lesions.
  - **Split:** lesion-disjoint train/val/test, so no lesion appears in two sets. The split hash is logged as `a16df3335d08`.
- **Runs**
  - **`cpu3`:** in the app now, as a preview.
  - **`phone1`:** `cpu3` fine-tuned on HAM10000 plus PAD-UFES-20 phone photos.

## 2. Why phone photos go wrong

| | Dermatoscope (HAM10000) | Phone photo |
|---|---|---|
| Light | ring light, no glare | room light, shadows, glare |
| Distance | lens on the skin, spot fills the picture | 10–30 cm, spot is small |
| Colour | calibrated | phone auto-colour, JPEG |
| Skin | mostly fair (Europe, Australia) | Indian skin, types III–VI |

A model trained only on HAM10000 sees phone photos as unfamiliar data.

**`cpu3` on PAD-UFES-20 phone photos:**

| Check | Result |
|---|---|
| Melanoma shown as "low concern" | 23.1% |
| Common moles shown as "low concern" | 30% |
| Melanoma shown as "low concern", Fitzpatrick III–IV | 36% |

**Fixes already in the app**
- The person now frames the spot (zoom and drag) before the check.
- Photos that are too blurry or too dark get "can't tell".

**Fix in training**
- Add phone photos, split by patient (`phone1`).

## 3. How to train it better

Do these in order. Each later step builds on the one before.

### 3.1 More of the right data (largest gain)

| Dataset | Images | Kind | Licence (check before use) | Use for |
|---|---|---|---|---|
| PAD-UFES-20 | 2,298 | smartphone, Brazil, biopsy-backed for cancers | CC BY 4.0 | training plus phone test (in use) |
| ISIC 2019 / 2020 | 25k / 33k | dermatoscope | CC BY-NC (2020: CC BY-NC) | more lesions, more melanoma |
| Derm7pt | ~1,000 cases | clinical plus dermatoscope pairs | research | phone-like clinical views |
| MIDAS (Stanford) | ~3,800 | clinical plus dermatoscope, biopsy-proven | research use agreement | paired views |
| DDI (Stanford) | 656 | clinical, skin types V–VI, biopsy-proven | research use agreement | testing on dark skin |
| Fitzpatrick17k | 16.5k | clinical, labelled skin type | research, noisy labels | skin-tone balance (filter carefully) |

**Most important missing data: Indian phone photos with biopsy or dermatologist labels.**
- **Partners:** a dermatology department, for example a medical college, with approval from its ethics committee.
- **Consent:** each patient gives written consent.
- **Quality:** labels are reviewed by two dermatologists.
- **Target:** even 1,500–3,000 images would change results more than any model change.
- **Testing:** keep the dataset as a separate test set by Fitzpatrick type, and never train on its test part.

**Rules that must not change**
- Splits are by lesion and by patient.
- The test set is used once per release.
- External sets are kept apart for testing.

### 3.2 A GPU (the same code runs about 20–40 times faster)

| Option | Cost | Note |
|---|---|---|
| Kaggle notebooks | free (about 30 GPU hours a week) | upload HAM10000; enough for B0–B3 |
| Google Colab (T4) | free or paid tier | sessions can stop |
| AWS g5.xlarge (A10G) or SageMaker training job | about US$1 an hour | 6 epochs of B3 at 300 px in about 1 hour; data stays in an Indian region (ap-south-1) |

With a GPU, the following become practical:
- **Larger inputs:** 300–448 px.
- **Larger models:** EfficientNet-B3/B4, ConvNeXt-Tiny, or a ViT-S that starts from DINOv2 weights.
- **More training:** 20–30 epochs.
- **Ensembles:** combining several models.

On the phone, B0 stays the model that runs offline. The larger models run on the API.

### 3.3 Training methods

- **Phone-like augmentation**
  - **Already in the pipeline:**
    - crop-zoom, flips and rotation;
    - colour jitter and blur;
    - JPEG re-encoding (`PhoneJPEG`).
  - **Still to add:**
    - white-balance shifts;
    - glare spots and shadows;
    - zoom-out, so the spot is small inside the picture.
- **Class balance**
  - Keep the sampler (`--sampler-power`).
  - Try focal loss for the rare classes (df, vasc, akiec).
- **Melanoma and BCC first**
  - Set the decision thresholds on the validation set so melanoma sensitivity meets the target (`--sens-target`).
  - Never lower the risk of melanoma or BCC to gain accuracy elsewhere.
- **Calibration:** temperature scaling on validation, so "confidence" means something.
- **Saying "can't tell"**
  - Out-of-distribution score: energy or maximum-softmax.
  - Quality gate (already there).
  - Return "can't tell" rather than guess on unfamiliar photos.
- **Test-time augmentation:** average over flips and small rotations. It costs about 4× time on the API and is too slow on the phone.

### 3.4 Start from a stronger model

- **Option A, a medical image foundation model**
  - Google's Derm Foundation (part of Health AI Developer Foundations) gives image embeddings trained on many skin photos.
  - We would add a small classifier on top.
  - It usually works much better on phone photos than ImageNet weights.
  - **Check first:** its terms of use, and whether it can be used in a product in India.
  - It runs on a server, not on the phone.
- **Option B, self-supervised pretraining**
  - DINOv2 ViT-S/14 fine-tuned on the data in 3.1.
  - It needs a GPU.

## 4. Who can train it better

- **A machine-learning engineer with a GPU budget** can run 3.2–3.4 in a week of work and about ₹10,000–30,000 of cloud time. This is the fastest improvement.
- **A dermatology partner** brings the data in 3.1, which no amount of compute replaces.
  - **Partner:** for example a medical college or a teledermatology service.
  - **Same partner:** they also review results.
- **Published research teams** (ISIC challenge winners) reach about 0.60–0.65 balanced accuracy on ISIC 2019's hidden test set with ensembles of large models.
  - That is dermatoscope data.
  - On phone photos, published systems still drop sharply, so external testing on phone photos stays mandatory.

## 5. Release gate (unchanged)

A model goes into the app only if all of these hold on the held-out test sets:
- **HAM10000 test:** melanoma sensitivity is at least the gate, and BCC sensitivity is at least the gate.
- **Phone test** (PAD-UFES-20 test patients, never trained on): melanoma shown as "low concern" is lower than the current model's, overall and for Fitzpatrick III–VI.
- **Golden parity:** the browser and Python give the same outputs on the golden images.
- **Model card:** updated with every number, including the ones that got worse.

The skin check remains guidance, not a diagnosis. Before it could be sold as a medical device, CDSCO rules for software as a medical device apply (see `docs/REGULATORY.md`).

## 6. Commands

```bash
# phone photos (PAD-UFES-20, CC BY 4.0) into ml/data/pad_ufes
ml/.venv/Scripts/python ml/prepare_pad_ufes.py <folder with train-*.parquet>

# fine-tune the current model on HAM10000 + phone photos (CPU, about 3 hours)
cd ml && .venv/Scripts/python train_ham10000.py --data-dir data/ham10000 --extra-data data/pad_ufes \
  --init runs/cpu3/best.pt --out runs/phone1 --epochs 6 --head-epochs 0 --lr 5e-5 --select mix --sampler-power 0.3

# on a GPU: bigger model and input
python train_ham10000.py --arch efficientnet_b3 --img-size 300 --epochs 25 --batch-size 48 --extra-data data/pad_ufes ...
```
