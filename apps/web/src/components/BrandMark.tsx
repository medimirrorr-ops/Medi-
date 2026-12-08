// The MediMirror app icon (the brand owner's artwork, public/brand/source/app-icon.png, rendered to WebP by
// scripts/brand.mjs). Same picture on light and dark backgrounds.
export function BrandMark({ className }: { className?: string; light?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/mark-64.webp" srcSet="/brand/mark-64.webp 64w, /brand/mark-192.webp 192w" sizes="40px" width={36} height={36} alt="" className={className} decoding="async" />
  );
}

/** "Medi" in ink, "Mirror" in brand green, like the logo files. */
export function Wordmark({ light, className }: { light?: boolean; className?: string }) {
  return (
    <span className={`font-display font-semibold tracking-tight ${className ?? 'text-xl'}`} lang="en">
      <span className={light ? 'text-white' : 'text-[#0F4D43]'}>Medi</span>
      <span className={light ? 'text-white/90' : 'text-[#267A66]'}>Mirror</span>
    </span>
  );
}
