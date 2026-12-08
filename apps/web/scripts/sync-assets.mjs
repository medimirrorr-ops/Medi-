// Copies the onnxruntime-web runtime and the trained model into public/ so the app works offline.
// Model source: ml/artifacts (real Kaggle run) if present, else ml/out_smoke (pipeline test only).
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

const ortDist = join(root, 'node_modules', 'onnxruntime-web', 'dist');
const ortOut = join(root, 'public', 'ort');
mkdirSync(ortOut, { recursive: true });
for (const f of readdirSync(ortDist)) {
  if (/^ort\.wasm\.min\.js$|^ort-wasm-simd-threaded\.(wasm|mjs)$/.test(f)) cpSync(join(ortDist, f), join(ortOut, f));
}

const sources = [join(repo, 'ml', 'artifacts'), join(repo, 'ml', 'out_smoke')];
const src = sources.find((d) => existsSync(join(d, 'meta.json')) && existsSync(join(d, 'medimirror.onnx')));
const modelOut = join(root, 'public', 'model');
if (!src) {
  console.warn('[sync-assets] No model found in ml/artifacts or ml/out_smoke. The app will show "model not installed".');
} else {
  rmSync(modelOut, { recursive: true, force: true });
  mkdirSync(modelOut, { recursive: true });
  cpSync(join(src, 'medimirror.onnx'), join(modelOut, 'medimirror.onnx'));
  cpSync(join(src, 'meta.json'), join(modelOut, 'meta.json'));
  if (existsSync(join(src, 'golden'))) cpSync(join(src, 'golden'), join(modelOut, 'golden'), { recursive: true });
  console.log(`[sync-assets] model from ${src}`);
}
