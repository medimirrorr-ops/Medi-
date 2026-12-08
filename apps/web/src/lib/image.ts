'use client';

import type { Quality } from './db';

/** Thresholds for a 256 px analysis frame. Provisional: calibrate on real phone photos (Phase 5). */
export const QUALITY = { minBrightness: 55, maxBrightness: 225, minFocus: 14, maxGlare: 0.06 };

type Source = HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement;

function sourceSize(src: Source): [number, number] {
  if (src instanceof HTMLVideoElement) return [src.videoWidth, src.videoHeight];
  if (src instanceof HTMLImageElement) return [src.naturalWidth, src.naturalHeight];
  return [src.width, src.height];
}

/** Draws the centre square of a source into a size x size canvas (what the guide frame shows). */
export function squareCrop(src: Source, size: number, zoom = 1): HTMLCanvasElement {
  const [w, h] = sourceSize(src);
  const side = Math.min(w, h) / zoom;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  return c;
}

export function resizeCanvas(src: HTMLCanvasElement, size: number): ImageData {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size);
}

/** Brightness, focus (variance of the Laplacian on the centre) and glare. */
export function assessQuality(img: ImageData): Quality {
  const { width: w, height: h, data } = img;
  const gray = new Float32Array(w * h);
  let sum = 0;
  let glare = 0;
  for (let i = 0; i < w * h; i++) {
    const g = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    gray[i] = g;
    sum += g;
    if (g > 248) glare++;
  }
  const brightness = sum / (w * h);
  const m = Math.floor(w * 0.15);
  let n = 0;
  let s1 = 0;
  let s2 = 0;
  for (let y = m; y < h - m; y++) {
    for (let x = m; x < w - m; x++) {
      const i = y * w + x;
      const lap = gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w] - 4 * gray[i];
      s1 += lap;
      s2 += lap * lap;
      n++;
    }
  }
  const focus = s2 / n - (s1 / n) ** 2;
  const glareFrac = glare / (w * h);
  const lightingOk = brightness >= QUALITY.minBrightness && brightness <= QUALITY.maxBrightness;
  const focusOk = focus >= QUALITY.minFocus;
  const glareOk = glareFrac <= QUALITY.maxGlare;
  return {
    passed: lightingOk && focusOk && glareOk,
    brightness: Math.round(brightness),
    focus: Math.round(focus * 10) / 10,
    glare: Math.round(glareFrac * 1000) / 1000,
    lightingOk,
    focusOk,
    glareOk,
  };
}

export function canvasToBlob(c: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', quality));
}

export async function fileToCanvas(file: File, size: number): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const c = squareCrop(bmp, size);
  bmp.close();
  return c;
}

/** Colour the Grad-CAM (values 0..1, camSize x camSize) as a translucent warm overlay. */
export function camToDataUrl(cam: number[], camSize: number, out = 256): string {
  const small = document.createElement('canvas');
  small.width = small.height = camSize;
  const sctx = small.getContext('2d')!;
  const id = sctx.createImageData(camSize, camSize);
  // "Jet" colours, as in most Grad-CAM figures: blue (little attention) → green → yellow → red (most attention).
  // Areas the model ignored stay see-through so the skin shows.
  const ch = (x: number) => Math.round(255 * Math.min(1, Math.max(0, 1.5 - Math.abs(x))));
  for (let i = 0; i < cam.length; i++) {
    const v = Math.min(1, Math.max(0, cam[i]));
    id.data[i * 4] = ch(4 * v - 3);
    id.data[i * 4 + 1] = ch(4 * v - 2);
    id.data[i * 4 + 2] = ch(4 * v - 1);
    id.data[i * 4 + 3] = v < 0.1 ? 0 : Math.round(255 * (0.3 + 0.5 * v));
  }
  sctx.putImageData(id, 0, 0);
  const big = document.createElement('canvas');
  big.width = big.height = out;
  const bctx = big.getContext('2d')!;
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(small, 0, 0, out, out);
  return big.toDataURL('image/png');
}
