'use client';

// After "Take photo" or "Upload": the person moves and zooms the photo so the spot fills the circle. The model was
// trained on close-ups where the spot fills most of the picture; a whole arm with a tiny spot in it gives poor
// answers. Drag with a finger or the mouse; zoom with the slider, two fingers or the mouse wheel.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, ZoomIn } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { Button } from './ui';

const OUT = 512;
const MAX_ZOOM = 6;

/** Load a photo with the phone's rotation applied, at most 2048 px on its longer side (enough to zoom in 4x). */
export async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

type View = { zoom: number; cx: number; cy: number };

function clamp(v: View, w: number, h: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const half = Math.min(w, h) / zoom / 2;
  return { zoom, cx: Math.min(w - half, Math.max(half, v.cx)), cy: Math.min(h - half, Math.max(half, v.cy)) };
}

function draw(src: HTMLCanvasElement, v: View, to: HTMLCanvasElement) {
  const side = Math.min(src.width, src.height) / v.zoom;
  const ctx = to.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, v.cx - side / 2, v.cy - side / 2, side, side, 0, 0, to.width, to.height);
}

export function Cropper({ src, onDone, onCancel }: { src: HTMLCanvasElement; onDone: (c: HTMLCanvasElement) => void; onCancel: () => void }) {
  const { t } = useT();
  const view = useRef<HTMLCanvasElement>(null);
  const [v, setV] = useState<View>(() => clamp({ zoom: 1.6, cx: src.width / 2, cy: src.height / 2 }, src.width, src.height));
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);

  const set = useCallback((f: (o: View) => View) => setV((o) => clamp(f(o), src.width, src.height)), [src]);

  useEffect(() => {
    if (view.current) draw(src, v, view.current);
  }, [src, v]);

  // source pixels per screen pixel, for dragging
  const scale = () => Math.min(src.width, src.height) / v.zoom / (view.current?.clientWidth || 1);

  function down(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = null;
  }
  function move(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) {
        const k = d / pinch.current;
        set((o) => ({ ...o, zoom: o.zoom * k }));
      }
      pinch.current = d;
      return;
    }
    const k = scale();
    set((o) => ({ ...o, cx: o.cx - (now.x - prev.x) * k, cy: o.cy - (now.y - prev.y) * k }));
  }
  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
  }

  function use() {
    const c = document.createElement('canvas');
    c.width = c.height = OUT;
    draw(src, v, c);
    onDone(c);
  }

  return (
    <div className="space-y-4" data-testid="cropper">
      <div className="text-center">
        <h3 className="text-[17px] font-semibold text-ink">{t('sk.crop.title')}</h3>
        <p className="mt-1 text-sm text-ink-soft">{t('sk.crop.help')}</p>
      </div>
      <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-3xl bg-ink shadow-lift">
        <canvas
          ref={view}
          width={OUT}
          height={OUT}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onWheel={(e) => set((o) => ({ ...o, zoom: o.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1) }))}
          aria-label={t('sk.crop.help')}
          data-testid="crop-area"
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[56%] w-[56%] rounded-full border-4 border-dashed border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,.25)]" />
        </div>
      </div>
      <label className="mx-auto flex max-w-md items-center gap-3 text-sm font-semibold text-ink-soft">
        <ZoomIn className="h-5 w-5 shrink-0" />
        <span className="sr-only">{t('sk.crop.zoom')}</span>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.05}
          value={v.zoom}
          onChange={(e) => set((o) => ({ ...o, zoom: Number(e.target.value) }))}
          className="w-full accent-brand"
          data-testid="crop-zoom"
        />
      </label>
      <div className="flex flex-wrap justify-center gap-3">
        <Button variant="secondary" icon={RotateCcw} onClick={onCancel}>{t('scan.photo.retake')}</Button>
        <Button icon={Check} onClick={use} data-testid="crop-use">{t('sk.crop.use')}</Button>
      </div>
    </div>
  );
}
