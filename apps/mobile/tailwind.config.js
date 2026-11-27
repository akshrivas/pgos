/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0F766E', dark: '#115E59', light: '#CCFBF1' },
        ink: { DEFAULT: '#111827', muted: '#6B7280', faint: '#9CA3AF' },
        surface: { DEFAULT: '#FFFFFF', subtle: '#F3F4F6', line: '#E5E7EB' },
        // Bed status colours (FR-2.5). Always shown with a text label too (FSD §9 accessibility).
        occupied: { DEFAULT: '#15803D', bg: '#DCFCE7' },
        vacant: { DEFAULT: '#374151', bg: '#FFFFFF' },
        notice: { DEFAULT: '#B45309', bg: '#FEF3C7' },
        blocked: { DEFAULT: '#B91C1C', bg: '#FEE2E2' },
      },
    },
  },
  plugins: [],
};
