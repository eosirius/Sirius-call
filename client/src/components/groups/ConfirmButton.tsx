import { useEffect, useState } from "react";

interface ConfirmButtonProps {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  className?: string;
}

/** Botão de ação perigosa: o primeiro clique pede confirmação, o segundo executa. Volta ao normal em 4 segundos. */
export default function ConfirmButton({ label, confirmLabel = "Confirmar?", onConfirm, className = "" }: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      className={`rounded px-2 py-1 text-xs transition ${
        armed ? "bg-red-500 text-white" : "text-gray-400 hover:bg-surface-600 hover:text-red-400"
      } ${className}`}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}
