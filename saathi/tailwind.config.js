/** @type {import('tailwindcss').Config} */
// Anek is one family drawn for all these scripts, so every language looks the same.
const anek = ['Latin', 'Devanagari', 'Bangla', 'Telugu', 'Tamil', 'Gujarati', 'Kannada', 'Odia', 'Malayalam', 'Gurmukhi'].map((s) => `"Anek ${s} Variable"`);
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      fontFamily: { sans: [...anek, '"Noto Sans Arabic Variable"', 'system-ui', 'sans-serif'] },
      colors: {
        // black and white; red only for money owed, overdue, warnings and undoing
        brand: { 50: '#f2f2f1', 100: '#e6e6e4', 600: '#161616', 700: '#161616', 800: '#000000' },
        ink: '#161616', muted: '#575755', line: '#e4e4e1', canvas: '#fafaf9',
      },
      boxShadow: { card: '0 1px 2px rgb(0 0 0 / 0.04)', sheet: '0 -6px 24px rgb(0 0 0 / 0.06)' },
    },
  },
  plugins: [],
};
