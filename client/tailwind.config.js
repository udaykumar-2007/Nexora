import typography from '@tailwindcss/typography';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: '#0B0D12',
          secondary: '#121722',
          card: '#171D29',
          elevated: '#1E2636',
        },
        accent: {
          violet: '#8B5CF6',
          cyan: '#06B6D4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 30px -8px rgba(139, 92, 246, 0.35)',
        'glow-cyan': '0 0 30px -8px rgba(6, 182, 212, 0.3)',
      },
    },
  },
  plugins: [typography],
};
