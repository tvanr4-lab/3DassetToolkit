/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#1a1a1e',
        panel: '#242429',
        'panel-hover': '#2d2d34',
        border: '#35353d',
        accent: '#f97316',
        'accent-hover': '#ea580c',
      },
    },
  },
  plugins: [],
};
