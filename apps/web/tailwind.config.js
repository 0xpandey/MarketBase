/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        canvas: '#F6F7F9',
        surface: '#FFFFFF',
        subtle: '#F1F4F7',
        hairline: '#E2E8F0',
        strong: '#CBD5E1',
        ink: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#64748B',
        },
        brand: {
          primary: '#0F766E',
          hover: '#115E59',
          tint: '#F0FDFA',
        },
      },
      borderRadius: {
        control: '4px',
        card: '6px',
        modal: '8px',
      },
      boxShadow: {
        popover: '0 4px 16px rgba(15, 23, 42, 0.08)',
      },
    },
  },
  plugins: [],
};
