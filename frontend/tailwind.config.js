/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cinema: {
          black: '#07060a',
          burgundy: '#3b0a18',
          red: '#8b1126',
          amber: '#f59e0b',
          gold: '#d4af37',
          purple: '#7c3aed',
          surface: '#121018',
          panel: 'rgba(14, 12, 20, 0.85)',
        },
      },
      fontFamily: {
        display: ['"Cinzel"', 'Georgia', 'serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
