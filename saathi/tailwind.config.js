/** @type {import('tailwindcss').Config} */
// Anek is one family drawn for all these scripts, so every language looks the same.
const anek = ['Latin', 'Devanagari', 'Bangla', 'Telugu', 'Tamil', 'Gujarati', 'Kannada', 'Odia', 'Malayalam', 'Gurmukhi'].map((s) => `"Anek ${s} Variable"`);
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      fontFamily: { sans: ['"DM Sans Variable"', ...anek, '"Noto Sans Arabic Variable"', 'system-ui', 'sans-serif'] },
      colors: {
        // black and white; red only for money owed, overdue, warnings and undoing
        // the design tokens: see :root in index.css
        brand: { 50: '#F3F3F1', 100: '#E9E9E6', 600: '#111111', 700: '#111111', 800: '#000000' },
        ink: '#111111', muted: '#707070', line: '#F0F0F0', canvas: '#FFFFFF', fill: '#F5F5F3', fill2: '#F3F3F1', off: '#E2E2DF',
        red: { 50: '#FBEFEE', 100: '#F6DCDA', 400: '#C4281C', 500: '#C4281C', 600: '#C4281C', 700: '#C4281C', 800: '#A32117', 900: '#A32117' },
      },
      boxShadow: { card: '0 1px 3px rgb(0 0 0 / 0.08)', sheet: '0 -10px 40px rgb(0 0 0 / 0.10)' },
    },
  },
  plugins: [],
};
