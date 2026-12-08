/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Paleta "Sirius": azul-noturno profundo, com luz de estrela em ciano e um toque de nebulosa índigo.
        surface: {
          900: "#060913", // o céu mais fundo
          800: "#0B1221", // painéis
          700: "#111A2E", // cartões e janelas
          600: "#1B2742", // botões e realces
        },
        accent: {
          DEFAULT: "#38BDF8", // ciano estelar
          hover: "#7DD3FC", // ciano claro (a luz da estrela)
        },
        nebula: "#6366F1", // índigo da nebulosa
        speaking: "#5EEAD4", // quem está falando / online (verde-água de aurora, distinto do ciano dos botões)
        // Cinzas levemente azulados, no lugar do cinza neutro do Discord.
        gray: {
          100: "#F1F5F9",
          200: "#E2E8F0",
          300: "#CBD5E1",
          400: "#94A3B8",
          500: "#64748B",
        },
      },
      backgroundImage: {
        "star-gradient": "linear-gradient(135deg, #0EA5E9 0%, #6366F1 100%)",
      },
      keyframes: {
        // Brilho pulsante da estrelinha de quem está falando. Só opacity/transform: não pesa.
        "star-pulse": {
          "0%, 100%": { opacity: "0.55", transform: "scale(0.85) rotate(0deg)" },
          "50%": { opacity: "1", transform: "scale(1.15) rotate(12deg)" },
        },
      },
      animation: {
        "star-pulse": "star-pulse 1.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
