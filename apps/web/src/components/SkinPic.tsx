/**
 * Simple drawings of how a kind of skin problem usually looks, for Sahayak's condition cards. Our own artwork (no
 * photos, nothing taken from books): one picture per pattern, not per disease, and always labelled "drawing".
 */
export type Pic =
  | 'ring' | 'plaque' | 'blisters' | 'bumps' | 'target' | 'welts' | 'light' | 'dark_patch' | 'spot' | 'lump' | 'wound' | 'redness' | 'hair' | 'nail';

const SKIN = '#d9a77f';
const SKIN_D = '#c48c63';
const RED = '#c2544a';
const PINK = '#e08a7a';

// Fixed scatter so the drawing is the same on the server and in the browser.
const DOTS: [number, number][] = [[22, 24], [40, 18], [58, 30], [76, 20], [96, 28], [30, 44], [50, 52], [70, 46], [88, 56], [104, 44], [20, 66], [42, 72], [64, 68], [84, 76], [100, 68]];

function Art({ pic }: { pic: Pic }) {
  switch (pic) {
    case 'ring':
      return (
        <>
          <ellipse cx="60" cy="45" rx="30" ry="24" fill={PINK} opacity=".35" />
          <ellipse cx="60" cy="45" rx="30" ry="24" fill="none" stroke={RED} strokeWidth="5" strokeDasharray="3 2" />
          <ellipse cx="60" cy="45" rx="18" ry="13" fill={SKIN} />
        </>
      );
    case 'plaque':
      return (
        <>
          <path d="M28 30c10-14 44-16 60-6s14 34-4 42-46 8-56-6-8-20 0-30z" fill={RED} opacity=".75" />
          {DOTS.slice(0, 10).map(([x, y], i) => (
            <path key={i} d={`M${x * 0.6 + 30} ${y * 0.6 + 22}h7`} stroke="#f3ece4" strokeWidth="2.4" strokeLinecap="round" />
          ))}
        </>
      );
    case 'blisters':
      return (
        <>
          <ellipse cx="60" cy="46" rx="34" ry="22" fill={PINK} opacity=".45" />
          {[[44, 40], [54, 34], [64, 40], [74, 36], [50, 50], [62, 52], [72, 48], [82, 44]].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="5" fill="#fbf3e6" stroke={RED} strokeWidth="1.4" />
              <circle cx={x - 1.5} cy={y - 1.5} r="1.3" fill="#fff" />
            </g>
          ))}
        </>
      );
    case 'bumps':
      return (
        <>
          {DOTS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 ? 3 : 4} fill={RED} opacity=".8" />
          ))}
        </>
      );
    case 'target':
      return (
        <>
          {[[40, 40], [82, 52]].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="17" fill={PINK} opacity=".55" />
              <circle cx={x} cy={y} r="11" fill={SKIN} />
              <circle cx={x} cy={y} r="6" fill={RED} />
            </g>
          ))}
        </>
      );
    case 'welts':
      return (
        <>
          <path d="M18 30c12-12 30-4 30 8s-20 18-30 8-6-10 0-16z" fill="#f2c1b5" stroke={PINK} strokeWidth="2" />
          <path d="M60 50c14-14 40-8 42 6s-22 22-36 14-12-14-6-20z" fill="#f2c1b5" stroke={PINK} strokeWidth="2" />
          <path d="M66 18c8-6 22-2 20 6s-16 10-22 4z" fill="#f2c1b5" stroke={PINK} strokeWidth="2" />
        </>
      );
    case 'light':
      return (
        <>
          <path d="M26 28c8-10 26-8 30 2s-6 22-18 22-20-14-12-24z" fill="#f4e6d6" />
          <path d="M70 46c10-8 28-4 28 8s-12 20-24 16-12-18-4-24z" fill="#f4e6d6" />
          <circle cx="86" cy="24" r="6" fill="#f4e6d6" />
        </>
      );
    case 'dark_patch':
      return (
        <>
          <path d="M22 34c8-12 30-14 38-2s-4 26-18 26-28-12-20-24z" fill="#8a5a3c" opacity=".55" />
          <path d="M66 32c10-10 30-8 32 4s-10 24-22 22-18-18-10-26z" fill="#8a5a3c" opacity=".55" />
        </>
      );
    case 'spot':
      return (
        <>
          <circle cx="42" cy="44" r="9" fill="#5b3a26" />
          <path d="M74 32c10-4 20 2 18 12s4 16-6 18-20-2-20-12 0-14 8-18z" fill="#3a2418" />
          <path d="M78 40c4-2 8 0 8 4s-6 6-8 2z" fill="#7a4a2c" />
        </>
      );
    case 'lump':
      return (
        <>
          <ellipse cx="60" cy="52" rx="30" ry="9" fill={SKIN_D} opacity=".7" />
          <path d="M32 52c0-20 12-30 28-30s28 10 28 30z" fill="#e2b28c" stroke={SKIN_D} strokeWidth="2" />
          <path d="M46 34c4-6 10-8 16-8" stroke="#f6dcc6" strokeWidth="3" strokeLinecap="round" fill="none" />
        </>
      );
    case 'wound':
      return (
        <>
          <ellipse cx="60" cy="46" rx="32" ry="22" fill="#8a5a3c" opacity=".35" />
          <ellipse cx="60" cy="46" rx="20" ry="13" fill="#b5463c" />
          <ellipse cx="60" cy="46" rx="12" ry="7" fill="#e6c26c" opacity=".8" />
        </>
      );
    case 'redness':
      return <path d="M14 40c10-22 40-26 60-18s36 10 34 30-30 28-54 24-50-12-40-36z" fill={RED} opacity=".45" />;
    case 'hair':
      return (
        <>
          {Array.from({ length: 34 }, (_, i) => {
            const x = 8 + (i % 17) * 6.5;
            const y = i < 17 ? 14 : 70;
            return <path key={i} d={`M${x} ${y}l2 ${i < 17 ? 14 : -14}`} stroke="#2b1d14" strokeWidth="2" strokeLinecap="round" />;
          })}
          {Array.from({ length: 12 }, (_, i) => (
            <path key={`m${i}`} d={`M${8 + i * 9.5} 36l2 14`} stroke="#2b1d14" strokeWidth="2" strokeLinecap="round" opacity={i > 3 && i < 9 ? 0 : 1} />
          ))}
          <ellipse cx="62" cy="44" rx="20" ry="11" fill="#e8c09c" />
        </>
      );
    case 'nail':
      return (
        <>
          <path d="M38 88V36c0-14 10-22 22-22s22 8 22 22v52z" fill={SKIN_D} />
          <path d="M44 62V38c0-10 7-16 16-16s16 6 16 16v24z" fill="#e8d28a" stroke="#b89a4a" strokeWidth="1.5" />
          <path d="M48 44h24M48 52h24" stroke="#b89a4a" strokeWidth="1.5" />
        </>
      );
  }
}

export function SkinPic({ pic, label, className }: { pic: string; label: string; className?: string }) {
  return (
    <figure className={className}>
      <svg viewBox="0 0 120 90" className="block h-full w-full" role="img" aria-label={label}>
        <rect width="120" height="90" rx="10" fill={SKIN} />
        <Art pic={pic as Pic} />
      </svg>
    </figure>
  );
}
