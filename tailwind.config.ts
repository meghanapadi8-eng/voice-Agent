import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "Noto Sans Telugu", "sans-serif"],
        telugu: ["Noto Sans Telugu", "sans-serif"],
      },
      colors: {
        leaf: {
          50: "#eff7eb",
          100: "#dcefd3",
          500: "#43833a",
          600: "#34702c",
          700: "#285923",
          900: "#173d19",
        },
        ink: "#1d2b20",
        muted: "#788078",
        canvas: "#f5f7f0",
      },
      boxShadow: {
        card: "0 8px 32px rgba(34, 55, 37, 0.055)",
        lift: "0 16px 40px rgba(34, 55, 37, 0.12)",
      },
      keyframes: {
        "soft-pulse": {
          "0%, 100%": { transform: "scale(1)", opacity: "0.68" },
          "50%": { transform: "scale(1.08)", opacity: "0.25" },
        },
      },
      animation: {
        "soft-pulse": "soft-pulse 2.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
