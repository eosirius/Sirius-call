import type { ToastMessage } from "../hooks/useToast";

/** Aviso no alto da tela. Vermelho para erro, verde para sucesso, neutro para informação. */
export default function Toast({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  return (
    <p
      role={toast.tone === "error" ? "alert" : "status"}
      className={`ui-drop fixed inset-x-0 top-4 z-[60] mx-auto w-fit max-w-[90vw] rounded px-4 py-2 text-sm font-medium shadow-lg ${
        toast.tone === "error" ? "bg-red-500 text-white" : toast.tone === "info" ? "bg-surface-600 text-white" : "bg-speaking text-surface-900"
      }`}
    >
      {toast.message}
    </p>
  );
}
