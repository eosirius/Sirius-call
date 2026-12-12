/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Todas as cores vêm de variáveis CSS (styles/themes.css), uma lista por tema: a troca de tema vale para o app
        // inteiro sem mexer nos componentes. As variáveis guardam "R G B" para o Tailwind aceitar /opacidade.
        surface: {
          900: "rgb(var(--surface-900) / <alpha-value>)", // o céu mais fundo
          800: "rgb(var(--surface-800) / <alpha-value>)", // painéis
          700: "rgb(var(--surface-700) / <alpha-value>)", // cartões e janelas
          600: "rgb(var(--surface-600) / <alpha-value>)", // botões e realces
        },
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)", // a cor de destaque (no Azul, o ciano estelar)
          hover: "rgb(var(--accent-hover) / <alpha-value>)", // a mesma, mais clara
        },
        // O "branco" dos textos fortes e dos aros de foco: branco nos temas escuros, quase preto nos claros (Branco e Rosa).
        // Quem fica sobre cor fixa (selo vermelho, avatar de gradiente) continua com `text-white`.
        ink: "rgb(var(--ink) / <alpha-value>)",
        nebula: "rgb(var(--nebula) / <alpha-value>)", // segunda cor do tema (no Azul, o índigo da nebulosa)
        speaking: "rgb(var(--speaking) / <alpha-value>)", // quem está falando / online (distinta do destaque)
        // Cinzas de texto, com o tom de cada tema.
        gray: {
          100: "rgb(var(--gray-100) / <alpha-value>)",
          200: "rgb(var(--gray-200) / <alpha-value>)",
          300: "rgb(var(--gray-300) / <alpha-value>)",
          400: "rgb(var(--gray-400) / <alpha-value>)",
          500: "rgb(var(--gray-500) / <alpha-value>)",
        },
      },
      backgroundImage: {
        "star-gradient": "linear-gradient(135deg, rgb(var(--grad-a)) 0%, rgb(var(--grad-b)) 100%)",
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
