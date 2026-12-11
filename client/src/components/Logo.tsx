import { useId } from "react";

/** Estrela de 4 pontas (a marca do Sirius-call): gradiente de luz de estrela para nebulosa, com um núcleo branco. */
export function StarMark({ className = "h-8 w-8", glow = true }: { className?: string; glow?: boolean }) {
  // Cada estrela na tela precisa de um id próprio para o gradiente. O useId traz ":" que atrapalha o url(#...).
  const gradientId = `star-${useId().replace(/:/g, "")}`;

  return (
    <svg viewBox="0 0 24 24" className={`${glow ? "logo-glow " : ""}${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: "rgb(var(--logo-a))" }} />
          <stop offset="0.5" style={{ stopColor: "rgb(var(--accent))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--nebula))" }} />
        </linearGradient>
      </defs>
      <path
        d="M12 1.5c.55 6.2 4.3 9.95 10.5 10.5-6.2.55-9.95 4.3-10.5 10.5-.55-6.2-4.3-9.95-10.5-10.5 6.2-.55 9.95-4.3 10.5-10.5Z"
        fill={`url(#${gradientId})`}
      />
      <circle cx="12" cy="12" r="1.6" fill="#fff" />
    </svg>
  );
}

/** Estrela + nome. `size` "lg" é para a tela de entrada; "sm" para cabeçalhos. */
export default function Logo({ size = "sm" }: { size?: "sm" | "lg" }) {
  const large = size === "lg";
  return (
    <span className="inline-flex items-center gap-2">
      <StarMark className={large ? "h-10 w-10" : "h-5 w-5"} />
      <span className={`font-bold tracking-wide ${large ? "text-3xl" : ""}`}>
        Sirius<span className="text-accent">-call</span>
      </span>
    </span>
  );
}
