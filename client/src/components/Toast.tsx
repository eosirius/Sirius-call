import type { ToastMessage } from "../hooks/useToast";

/** Aviso no alto da tela. Vermelho para erro, verde para sucesso. */
export default function Toast({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  return (
    <p
      role={toast.tone === "error" ? "alert" : "status"}
      className={`fixed left-1/2 top-4 z-[60] max-w-[90vw] -translate-x-1/2 rounded px-4 py-2 text-sm font-medium shadow-lg ${
        toast.tone === "error" ? "bg-red-500 text-white" : "bg-speaking text-surface-900"
      }`}
    >
      {toast.message}
    </p>
  );
}
