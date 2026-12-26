/** @type {import('tailwindcss').Config} */
module.exports = {
  // NOTE: Update this to include the paths to all files that contain Nativewind classes.
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#d4a24c",
          dark: "#a4772f",
          light: "#e3bc70",
        },
        gold: {
          200: "#f3e9cb",
          400: "#e3bc70",
          500: "#d4a24c",
          600: "#a4772f",
          700: "#805b24",
        },
        background: {
          primary: "#fcfaf5",
          secondary: "#f4efe4",
          tertiary: "#eae1d0",
        },
        accent: {
          gold: "#d4a843", // royal gold
        },
      },
    },
  },
  plugins: [],
};
