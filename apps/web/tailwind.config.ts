import type { Config } from 'tailwindcss';

// Indian-script fallbacks (see src/app/fonts.ts). The browser picks per glyph.
const SCRIPTS = ['--font-deva', '--font-beng', '--font-guru', '--font-gujr', '--font-taml', '--font-telu', '--font-knda', '--font-mlym', '--font-orya', '--font-arab'].map((v) => `var(${v})`);

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#2F6F6B', dark: '#1F4D4A', deep: '#163836', tint: '#E3EEEC', soft: '#C9DEDA' },
        paper: { DEFAULT: '#F4F1EA', light: '#FBF9F4', card: '#FFFFFF' },
        ink: { DEFAULT: '#18211F', soft: '#4C5855', faint: '#636D6A' },
        line: { DEFAULT: '#E3DED3', strong: '#CFC8BA' },
        sun: '#E9B949',
        urgent: { DEFAULT: '#A3382A', bg: '#FBE9E5', line: '#F0C6BD' },
        monitor: { DEFAULT: '#9A6212', bg: '#FBF0DD', line: '#EED3A4' },
        low: { DEFAULT: '#256B45', bg: '#E5F2EA', line: '#BCDCC8' },
        unsure: { DEFAULT: '#46525E', bg: '#ECEEF1', line: '#CDD3DA' },
      },
      fontFamily: {
        sans: ['var(--font-sans)', ...SCRIPTS, 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', ...SCRIPTS, 'Georgia', 'serif'],
      },
      borderRadius: { xl: '14px', '2xl': '20px', '3xl': '28px' },
      boxShadow: {
        card: '0 1px 2px rgba(24,33,31,.04), 0 4px 16px -4px rgba(24,33,31,.06)',
        lift: '0 2px 4px rgba(24,33,31,.05), 0 16px 40px -12px rgba(24,33,31,.18)',
      },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'none' } },
        scan: { '0%,100%': { transform: 'translateY(-45%)' }, '50%': { transform: 'translateY(45%)' } },
        pulse2: { '0%,100%': { opacity: '.5' }, '50%': { opacity: '1' } },
        fill: { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } },
      },
      animation: {
        'fade-up': 'fade-up .35s cubic-bezier(.2,.8,.2,1) both',
        scan: 'scan 2.2s ease-in-out infinite',
        pulse2: 'pulse2 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
