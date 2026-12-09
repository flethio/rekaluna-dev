/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "var(--brand)",
          50: "color-mix(in srgb, var(--brand) 5%, var(--surface))",
          100: "color-mix(in srgb, var(--brand) 10%, var(--surface))",
          200: "color-mix(in srgb, var(--brand) 20%, var(--surface))",
          300: "color-mix(in srgb, var(--brand) 35%, var(--surface))",
          400: "color-mix(in srgb, var(--brand) 60%, var(--surface))",
          500: "var(--brand)",
          600: "var(--brand-hover)",
          700: "color-mix(in srgb, var(--brand-hover) 80%, var(--ink))",
          800: "color-mix(in srgb, var(--brand-hover) 65%, var(--ink))",
          900: "color-mix(in srgb, var(--brand-hover) 50%, var(--ink))",
        },
        surface: "var(--surface)",
        canvas: "var(--canvas)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        line: "var(--line)",
      },
      fontFamily: {
        sans: ["Host Grotesk", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        pop: "var(--shadow-pop)",
        ring: "var(--ring-brand)",
      },
      borderRadius: {
        xl: "12px",
        "2xl": "16px",
      },
      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "0.875rem" }],
      },
      transitionTimingFunction: {
        snappy: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      },
    },
  },
  plugins: [],
};
