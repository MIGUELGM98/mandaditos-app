/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        primary: {
          DEFAULT: '#FF5A1F',
          light: '#FF8A5C',
          soft: '#FFF1EB',
          dark: '#E0440D',
        },
        alert: '#E85D5D',
        success: '#16A34A',
        ink: {
          DEFAULT: '#1F2430',
          soft: '#5B6272',
          mute: '#9AA0AC',
        },
        surface: '#F5F6FA',
      },
      boxShadow: {
        card: '0 2px 10px rgba(16, 24, 40, 0.08)',
        sheet: '0 -6px 24px rgba(16, 24, 40, 0.12)',
      },
      borderRadius: {
        card: '16px',
      },
    },
  },
  plugins: [],
};
