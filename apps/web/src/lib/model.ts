'use client';

import type { ModelMeta } from '@core/policy';

export interface FullMeta extends ModelMeta {
  smoke_test_only?: boolean;
  release_gates?: Record<string, { target: string; value: string; pass: boolean }>;
  created?: string;
  metrics?: {
    test?: {
      balanced_accuracy: number;
      urgent_caught: number;
      melanoma_told_low_concern: number;
      per_class: Record<string, { sensitivity: number; specificity: number; auroc: number }>;
    };
  };
}

/** A real model that has not passed every release gate is shown as a preview, with its melanoma miss rate. */
export function previewMiss(m: FullMeta | null | undefined): number | null {
  if (!m || m.smoke_test_only || !m.release_gates) return null;
  const failed = Object.entries(m.release_gates).filter(([, g]) => !g.pass);
  if (!failed.length) return null;
  // the worst failing melanoma gate (for example on phone photos), else the sealed-test number
  const misses = failed.filter(([k]) => k.startsWith('melanoma')).map(([, g]) => parseFloat(g.value)).filter((v) => Number.isFinite(v));
  if (misses.length) return Math.max(...misses);
  return Math.round((m.metrics?.test?.melanoma_told_low_concern ?? 0) * 1000) / 10;
}

export interface RunResult {
  logits: number[];
  cam: Float32Array | null;
  camDims: number[] | null;
  ms: number;
}

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
let metaPromise: Promise<FullMeta> | null = null;

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker('/workers/inference.js');
  worker.onmessage = (e) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    e.data.ok ? p.resolve(e.data) : p.reject(new Error(e.data.error));
  };
  worker.onerror = (e) => {
    pending.forEach((p) => p.reject(new Error(e.message || 'WORKER_ERROR')));
    pending.clear();
  };
  return worker;
}

function call<T>(msg: object, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...msg, id }, transfer);
  });
}

/** Loads (and integrity-checks) the model once. Safe to call many times. */
export function loadModel(): Promise<FullMeta> {
  if (!metaPromise) {
    metaPromise = call<{ meta: FullMeta }>({ type: 'load' })
      .then((r) => r.meta)
      .catch((e) => {
        metaPromise = null;
        throw e;
      });
  }
  return metaPromise;
}

export async function runModel(pixels: Uint8ClampedArray, size: number): Promise<RunResult> {
  const copy = new Uint8ClampedArray(pixels);
  return call<RunResult>({ type: 'run', pixels: copy, size }, [copy.buffer]);
}

export function modelErrorMessage(code: string): string {
  if (code.includes('MODEL_NOT_INSTALLED')) return 'model_missing';
  if (code.includes('INTEGRITY')) return 'model_integrity';
  return 'model_error';
}
