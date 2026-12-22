/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}', './private/*/ui/**/*.{js,jsx}'],
  // Werden dynamisch zusammengesetzt (`fit-${gruppe}`) und sonst beim Build entfernt.
  safelist: ['fit-passt', 'fit-eng', 'fit-weit', 'fit-offen'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--canvas)',
        surface: 'var(--surface)',
        tile: 'var(--tile)',
        ink: { DEFAULT: 'var(--ink)', 2: 'var(--ink-2)', 3: 'var(--ink-3)' },
        line: { DEFAULT: 'var(--line)', strong: 'var(--line-strong)' },
        accent: { DEFAULT: 'var(--accent)', hover: 'var(--accent-hover)', tint: 'var(--accent-tint)' },
        tight: { DEFAULT: 'var(--tight)', tint: 'var(--tight-tint)' },
        loose: { DEFAULT: 'var(--loose)', tint: 'var(--loose-tint)' },
      },
      fontFamily: {
        sans: ['Questrial', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { pill: 'var(--r-pill)', card: 'var(--r-card)' },
      transitionTimingFunction: { out: 'cubic-bezier(.16,1,.3,1)' },
    },
  },
  plugins: [],
};
