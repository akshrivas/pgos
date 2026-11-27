// Design tokens shared by Tailwind (className) and JS (icon colours, gradients).
// Palette: deep ink + emerald, quiet neutrals. Status colours always ship with a text label.
const colors = {
  ink: { DEFAULT: '#0B1220', soft: '#334155', muted: '#64748B', faint: '#94A3B8' },
  canvas: '#F5F6F8',
  surface: { DEFAULT: '#FFFFFF', sunken: '#F1F3F6' },
  line: { DEFAULT: '#E7E9EE', strong: '#D5D9E0' },
  brand: { DEFAULT: '#047857', dark: '#065F46', deep: '#064E3B', soft: '#ECFDF5', tint: '#D1FAE5' },
  occupied: { DEFAULT: '#059669', bg: '#ECFDF5' },
  vacant: { DEFAULT: '#64748B', bg: '#F1F5F9' },
  notice: { DEFAULT: '#D97706', bg: '#FFFBEB' },
  blocked: { DEFAULT: '#DC2626', bg: '#FEF2F2' },
  info: { DEFAULT: '#2563EB', bg: '#EFF6FF' },
};

module.exports = { colors };
