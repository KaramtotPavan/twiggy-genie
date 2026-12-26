import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        twiggy: {
          indigo: "#4F46E5",
          cobalt: "#3730A3",
          teal: "#0D9488",
          surface: "#F5F7FF",
        },
      },
    },
  },
  plugins: [],
};

export default config;
