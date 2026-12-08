/* MediMirror on-device inference worker. Photos never leave the device.
 * Loads onnxruntime-web (WASM), verifies the model's SHA-256 against meta.json, runs the model.
 * Messages: {type:'load'} -> {meta, backend}; {type:'run', pixels:Uint8ClampedArray(RGBA), size} -> {logits, cam, camDims, ms}
 */
importScripts('/ort/ort.wasm.min.js');
ort.env.wasm.wasmPaths = '/ort/';
ort.env.wasm.numThreads = 1;

let session = null;
let meta = null;

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function load() {
  if (session) return;
  const metaRes = await fetch('/model/meta.json', { cache: 'no-cache' });
  if (!metaRes.ok) throw new Error('MODEL_NOT_INSTALLED');
  meta = await metaRes.json();
  const modelRes = await fetch('/model/' + (meta.onnx && meta.onnx.file ? meta.onnx.file : 'medimirror.onnx'));
  if (!modelRes.ok) throw new Error('MODEL_NOT_INSTALLED');
  const buf = await modelRes.arrayBuffer();
  if (meta.onnx && meta.onnx.sha256) {
    const got = await sha256Hex(buf);
    if (got !== meta.onnx.sha256) throw new Error('MODEL_INTEGRITY_FAILED');
  }
  session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}

function toTensor(pixels, size) {
  const [, , h, w] = meta.input.shape;
  if (size !== h || size !== w) throw new Error('BAD_INPUT_SIZE');
  const plane = h * w;
  const data = new Float32Array(3 * plane);
  const { mean, std } = meta.input;
  const scale = meta.input.scale || 1 / 255;
  for (let i = 0; i < plane; i++) {
    data[i] = (pixels[i * 4] * scale - mean[0]) / std[0];
    data[plane + i] = (pixels[i * 4 + 1] * scale - mean[1]) / std[1];
    data[2 * plane + i] = (pixels[i * 4 + 2] * scale - mean[2]) / std[2];
  }
  return new ort.Tensor('float32', data, [1, 3, h, w]);
}

self.onmessage = async (e) => {
  const { id, type } = e.data;
  try {
    if (type === 'load') {
      await load();
      self.postMessage({ id, ok: true, meta, backend: 'wasm' });
    } else if (type === 'run') {
      await load();
      const t0 = performance.now();
      const out = await session.run({ [meta.input.name]: toTensor(e.data.pixels, e.data.size) });
      const logits = Array.from(out.logits.data);
      const cam = out.cam ? new Float32Array(out.cam.data) : null;
      self.postMessage(
        { id, ok: true, logits, cam, camDims: out.cam ? out.cam.dims : null, ms: Math.round(performance.now() - t0) },
        cam ? [cam.buffer] : [],
      );
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
