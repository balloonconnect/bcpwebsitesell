import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#FFFFFF",
        bone: "#F8F1EB", // "soft"
        ink: "#111111",
        mute: "#6F6F6F",
        line: "rgba(17,17,17,0.12)",
        clay: "#4D1224", // accent (burgundy)
        accent: "#4D1224",
        blush: "#C77B8C", // accent-light
        flame: "#F55A3A", // highlight
        brand: "#F07818", // BCP logo orange
        "flame-strong": "#C42000",
      },
      fontFamily: {
        script: ["var(--font-script)", "cursive"],
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      letterSpacing: { label: "0.14em", wide: "0.3em" },
      maxWidth: { site: "1440px" },
      transitionTimingFunction: { soft: "cubic-bezier(0.22, 1, 0.36, 1)" },
    },
  },
  plugins: [],
};
export default config;
