import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#10110F',
          900: '#191B17',
          850: '#1C1F1A',
          800: '#20231D',
          750: '#252921',
          700: '#2A2E26',
        },
        line: {
          DEFAULT: '#34382F',
          soft: '#2B2F27',
          strong: '#474D3F',
        },
        lime: {
          DEFAULT: '#D8FF3E',
          soft: '#E7FF8A',
          dim: '#A6C72F',
        },
        signal: {
          orange: '#FF7138',
          amber: '#FFC857',
          red: '#FF4D42',
          deep: '#A70F18',
          green: '#58C98A',
        },
        paper: '#F2F0E8',
        muted: '#92958A',
        faint: '#676B61',
      },
      fontFamily: {
        display: ['"Space Grotesk Variable"', 'Space Grotesk', 'sans-serif'],
        sans: ['"Inter Variable"', 'Inter', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '0.875rem', letterSpacing: '0.12em' }],
        technical: ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.14em' }],
        'display-sm': ['2.25rem', { lineHeight: '2.5rem', letterSpacing: '-0.035em' }],
        'display-md': ['3.25rem', { lineHeight: '3.25rem', letterSpacing: '-0.045em' }],
        'display-lg': ['4.5rem', { lineHeight: '4.25rem', letterSpacing: '-0.055em' }],
      },
      boxShadow: {
        panel: '0 24px 80px rgba(0, 0, 0, 0.24)',
        glow: '0 0 24px rgba(216, 255, 62, 0.12)',
        'glow-strong': '0 0 42px rgba(216, 255, 62, 0.18)',
      },
      backgroundImage: {
        'technical-grid':
          'linear-gradient(to right, rgba(52,56,47,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(52,56,47,0.22) 1px, transparent 1px)',
        'panel-sheen':
          'linear-gradient(135deg, rgba(216,255,62,0.025), transparent 45%), linear-gradient(180deg, rgba(255,255,255,0.012), transparent 30%)',
      },
      backgroundSize: {
        'grid-24': '24px 24px',
        'grid-40': '40px 40px',
      },
      keyframes: {
        'pulse-dot': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.8)' },
        },
        scan: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(1100%)' },
        },
        ticker: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        'pulse-dot': 'pulse-dot 2s ease-in-out infinite',
        scan: 'scan 7s linear infinite',
        ticker: 'ticker 36s linear infinite',
      },
    },
  },
  plugins: [],
} satisfies Config
