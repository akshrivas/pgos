/** @type {import('tailwindcss').Config} */
const { colors } = require('./src/ui/tokens');

module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors,
      borderRadius: { xl: '14px', '2xl': '18px', '3xl': '24px' },
    },
  },
  plugins: [],
};
