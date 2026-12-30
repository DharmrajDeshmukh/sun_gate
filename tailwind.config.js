/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
      colors: {
        gate: {
          navy: '#1e3a5f',
          blue: '#2a6bb5',
          header: '#2e2e2e',
          answered: '#4caf50',
          notAnswered: '#e53935',
          marked: '#7b1fa2',
          notVisited: '#e0e0e0',
          active: '#1565c0',
          bg: '#f4f6f9',
        },
      },
    },
  },
  plugins: [],
};
