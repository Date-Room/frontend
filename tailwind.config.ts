import typography from "@tailwindcss/typography";
import tailwindcssAnimate from "tailwindcss-animate";
import type { Config } from "tailwindcss";
import colors from "tailwindcss/colors";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', '"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'],
        serif: ['"Playfair Display"', '"Amiri"', 'Georgia', 'serif'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        /* Ink for a surface that stays dark in BOTH themes — a scrim over a
           photo, a video control, in-room chrome. Theme-independent on
           purpose: `cream` becomes dark ink on paper, which vanishes on a
           black scrim. Same hex as dark-mode cream, so nothing shifts in
           dark mode. */
        ondark: "#F8F7F3",
        /* The chrome/content edge. A complete colour, not channels, because
           it carries its own alpha — so no `/opacity` suffix on this one. */
        hairline: "var(--hairline)",
        /* The accent as a FILL, plus the ink that survives it. Separate from
           `primary` because the two have opposite constraints: an accent used
           as text on the page must be dark enough to read against it, while a
           fill only owes contrast to its own label and can stay saturated. */
        fill: {
          DEFAULT: "hsl(var(--primary-fill))",
          alt: "hsl(var(--primary-fill-alt))",
          foreground: "hsl(var(--on-fill))",
        },
        /* Admin only: what a number or state means. Defined on `.theme-admin`. */
        good: "hsl(var(--good))",
        warn: "hsl(var(--warn))",
        bad: "hsl(var(--bad))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        // Lovable-parity landing palette (warm candlelit; collision-free names)
        lpbg: "#120c09",
        lpcream: "#f3eadd",
        lpmuted: "#a1968d",
        lpcard: "#1c1411",
        lppeach: "#f0ad7f",
        lppeachsoft: "#efc8aa",
        lpember: "#c7692c",
        lpborder: "#342c28",
        // Brand colors
        cream: "hsl(var(--cream))",
        rosegold: "hsl(var(--rosegold))",
        champagne: "hsl(var(--champagne))",
        romantic: "hsl(var(--romantic))",
        ember: "hsl(var(--ember))",
        sage: "hsl(var(--sage))",
        // Accents used widely as bg-amber / bg-rose (+ opacity variants).
        // `amber` is a CSS var so a themed room can retint every amber accent
        // (activities included) to match its background; defaults to the brand
        // amber at :root. Channels are space-separated HSL for /opacity support.
        amber: "hsl(var(--amber) / <alpha-value>)",
        // Product rose stays the bare `rose`; numeric steps restore Tailwind's
        // scale so status utilities (rose-300/400/500) actually render.
        rose: { ...colors.rose, DEFAULT: "#D4826A" },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "2xl": "1.25rem",
        "3xl": "1.5rem",
        "4xl": "2rem",
      },
      // ── Room type scale ────────────────────────────────────────────────
      // Four sizes, and everything in the room experience lands on one of
      // them. The floor is 12px: the room had 230 usages below that (down to
      // 8px), which was the real readability problem — more so than the serif.
      // `display` is the ONLY Playfair size; it's one title per screen.
      // Numerals-as-graphics (capture countdown, scoreboards, timers) sit
      // outside this scale on purpose.
      fontSize: {
        label: ["0.75rem", { lineHeight: "1.35", fontWeight: "500" }],
        body: ["0.9375rem", { lineHeight: "1.5" }],
        title: ["1.25rem", { lineHeight: "1.25", fontWeight: "600" }],
        display: [
          "clamp(1.75rem, 1.4rem + 1.6vw, 2.125rem)",
          { lineHeight: "1.15", fontWeight: "600" },
        ],
      },
      boxShadow: {
        glow: "var(--shadow-glow)",
        "glow-lg": "var(--shadow-glow-lg)",
        card: "var(--shadow-card)",
        "card-hover": "var(--shadow-card-hover)",
        glass: "0 8px 32px rgba(0, 0, 0, 0.3), inset 0 0 80px rgba(212, 130, 106, 0.02)",
      },
      backdropBlur: {
        xs: "2px",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in-slow": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-out": {
          to: { opacity: "0" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-down": {
          from: { opacity: "0", transform: "translateY(-20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.9)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "float-up": {
          "0%": { transform: "translate(-50%, 0) scale(0.8)", opacity: "0" },
          "20%": { opacity: "1" },
          "100%": { transform: "translate(-50%, -180px) scale(1.2)", opacity: "0" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "0.4", transform: "scale(1)" },
          "50%": { opacity: "1", transform: "scale(1.15)" },
        },
        "candle-flicker": {
          "0%, 100%": { opacity: "0.8", transform: "scale(1)" },
          "25%": { opacity: "1", transform: "scale(1.05)" },
          "50%": { opacity: "0.9", transform: "scale(0.98)" },
          "75%": { opacity: "1", transform: "scale(1.02)" },
        },
        breathe: {
          "0%, 100%": { transform: "scale(1)" },
          "50%": { transform: "scale(1.02)" },
        },
        "gradient-shift": {
          "0%": { backgroundPosition: "0% 50%" },
          "50%": { backgroundPosition: "100% 50%" },
          "100%": { backgroundPosition: "0% 50%" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.5s ease-out both",
        "fade-in-slow": "fade-in-slow 1.4s ease-out both",
        "fade-out": "fade-out 0.9s ease-out forwards",
        "slide-up": "slide-up 0.6s ease-out both",
        "slide-down": "slide-down 0.6s ease-out both",
        "scale-in": "scale-in 0.3s ease-out both",
        "float-up": "float-up 2.2s ease-out forwards",
        shimmer: "shimmer 3s ease-in-out infinite",
        "pulse-glow": "pulse-glow 2.2s ease-in-out infinite",
        "candle-flicker": "candle-flicker 3s ease-in-out infinite",
        breathe: "breathe 4s ease-in-out infinite",
        "gradient-shift": "gradient-shift 8s ease infinite",
      },
    },
  },
  plugins: [tailwindcssAnimate, typography],
} satisfies Config;
