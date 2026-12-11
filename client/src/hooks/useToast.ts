import { useCallback, useEffect, useRef, useState } from "react";

export interface ToastMessage {
  message: string;
  tone: "error" | "success" | "info";
}

/** Aviso passageiro: aparece e some sozinho depois de alguns segundos. */
export function useToast(durationMs = 6000) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback(
    (message: string, tone: ToastMessage["tone"] = "success") => {
      clearTimeout(timer.current);
      setToast({ message, tone });
      timer.current = setTimeout(() => setToast(null), durationMs);
    },
    [durationMs]
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return { toast, show };
}
