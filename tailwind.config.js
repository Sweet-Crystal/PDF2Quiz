/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: {
          50: '#fcfaf5',
          100: '#f7f3e9',
          200: '#eee6d4',
          300: '#dfd3b8',
          400: '#c7b693',
        },
        brand: {
          50: '#eef7f3',
          100: '#d5ece1',
          200: '#aed9c6',
          500: '#2d7a5e',
          600: '#23634c',
          700: '#1c4f3d',
        },
        ink: {
          900: '#222621',
          700: '#414940',
          500: '#6b746a',
          400: '#8f978e',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 2px 10px -2px rgba(34, 38, 33, 0.06), 0 1px 3px rgba(34, 38, 33, 0.04)',
      },
    },
  },
  plugins: [],
};
