/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#090909", 2: "#141414", 3: "#1c1c1c", line: "#262626" },
        gold: { DEFAULT: "#F7A823", light: "#FFD873", deep: "#E2620B" },
        pumpkin: "#FF7A00",
        mute: "#A1A1AA",
        ok: "#22C55E",
        bad: "#EF4444",
        warn: "#EAB308",
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "\"SF Pro Text\"", "Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
        display: ["-apple-system", "BlinkMacSystemFont", "\"SF Pro Display\"", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(255,255,255,.04) inset, 0 12px 32px -12px rgba(0,0,0,.8)",
        gold: "0 8px 24px -8px rgba(255,122,0,.5)",
      },
      backgroundImage: {
        "gold-grad": "linear-gradient(135deg,#FFE08A 0%,#F7A823 45%,#E2620B 100%)",
      },
      keyframes: {
        fill: { from: { transform: "scaleX(0)" }, to: { transform: "scaleX(1)" } },
        rise: { from: { opacity: "0" }, to: { opacity: "1" } },
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
      },
      animation: {
        fill: "fill .9s cubic-bezier(.2,.8,.2,1) both",
        rise: "rise .35s ease-out both",
        shimmer: "shimmer 2.4s linear infinite",
      },
    },
  },
  plugins: [],
};
