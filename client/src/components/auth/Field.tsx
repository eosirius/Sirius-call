import type { InputHTMLAttributes } from "react";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
}

/** Campo de texto com rótulo, no mesmo estilo em todas as telas de entrada. */
export default function Field({ id, label, ...inputProps }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold uppercase text-gray-300">
        {label}
      </label>
      <input
        id={id}
        {...inputProps}
        className="w-full rounded-lg border border-surface-600 bg-surface-900/80 px-3 py-2 text-white placeholder-gray-500 outline-none focus:border-accent focus:ring-2 focus:ring-accent/40"
      />
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
      {message}
    </p>
  );
}

export function SubmitButton({ disabled, loading, children }: { disabled: boolean; loading: boolean; children: string }) {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      className="w-full rounded-lg bg-accent py-2 font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? "Aguarde..." : children}
    </button>
  );
}
