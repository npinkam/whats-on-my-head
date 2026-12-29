/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './components/**/*.{js,vue,ts}',
    './layouts/**/*.vue',
    './pages/**/*.vue',
    './plugins/**/*.{js,ts}',
    './app.vue',
  ],
  theme: {
    extend: {
      colors: { sun: '#ffd43b', ink: '#10194f' },
      fontFamily: { sans: ['Gabarito Variable', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
}
