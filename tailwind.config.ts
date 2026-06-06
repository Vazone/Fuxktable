import type { Config } from "tailwindcss"

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17201B",
        paper: "#F7F4EF",
        line: "#D7D3CA",
        moss: "#42715D",
        berry: "#8E3F52",
        gold: "#B7791F",
        sky: "#2F6F8F"
      },
      boxShadow: {
        soft: "0 10px 30px rgba(23, 32, 27, 0.08)"
      }
    }
  },
  plugins: []
}

export default config
