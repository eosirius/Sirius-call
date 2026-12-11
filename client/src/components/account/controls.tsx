import type { ButtonHTMLAttributes, ReactNode } from "react";

const base =
  "rounded-lg px-3 py-2 text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";

/** Botão cheio (ação principal). Fundo de destaque com texto escuro, como no resto do app. */
export function PrimaryButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`${base} bg-accent text-surface-900 hover:bg-accent-hover ${className}`} />;
}

export function SecondaryButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`${base} bg-surface-600 font-medium hover:bg-surface-600/70 ${className}`} />;
}

export function LinkButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`rounded text-sm text-gray-300 underline outline-none transition hover:text-white focus-visible:ring-2 focus-visible:ring-accent ${className}`} />;
}

/** Aviso de sucesso (verde do tema). */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-lg bg-speaking/10 px-3 py-2 text-sm text-speaking">
      {children}
    </p>
  );
}

/** Aviso de que o servidor ainda não envia mensagens de verdade (modo de teste). */
export function TestModeNote({ channel }: { channel: "email" | "phone" }) {
  return (
    <p className="rounded-lg bg-surface-800 px-3 py-2 text-xs text-gray-400">
      O envio de {channel === "email" ? "e-mail" : "SMS"} ainda não está configurado neste servidor (modo de teste): o código aparece só no log do servidor.
    </p>
  );
}

/** Campo do código de 6 dígitos. */
export function codeInputProps(value: string, onChange: (v: string) => void) {
  return {
    value,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6)),
    inputMode: "numeric" as const,
    autoComplete: "one-time-code",
    maxLength: 6,
    placeholder: "000000",
  };
}
