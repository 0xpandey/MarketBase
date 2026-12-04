/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        erp: {
          canvas: '#FFFFFF',
          section: '#F8FAFC',
          navy: '#0F172A',
          slate: '#475569',
          border: '#E2E8F0',
          accent: '#0F766E',
          accentHover: '#115E59',
          gold: '#B45309',
          goldTint: '#FFFBEB',
        },
      },
      borderRadius: {
        control: '4px',
        card: '6px',
        modal: '8px',
      },
    },
  },
  plugins: [],
};
