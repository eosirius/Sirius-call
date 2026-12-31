// O que dizer quando o navegador recusa o microfone ou a câmera. `name` é o `DOMException.name` do getUserMedia.

export type MediaProblemKind = "denied" | "missing" | "busy" | "other";

export interface MediaProblem {
  kind: MediaProblemKind;
  /** `what` = "microfone" ou "câmera". */
  text: string;
}

const KINDS: Record<string, MediaProblemKind> = {
  NotAllowedError: "denied",
  PermissionDeniedError: "denied",
  SecurityError: "denied",
  NotFoundError: "missing",
  DevicesNotFoundError: "missing",
  OverconstrainedError: "missing",
  ConstraintNotSatisfiedError: "missing",
  NotReadableError: "busy",
  TrackStartError: "busy",
  AbortError: "busy",
};

export function mediaProblem(name: unknown, what: "microfone" | "câmera"): MediaProblem {
  const kind = typeof name === "string" && Object.prototype.hasOwnProperty.call(KINDS, name) ? KINDS[name] : "other";
  switch (kind) {
    case "denied":
      return { kind, text: `O navegador bloqueou o ${what}. Libere a permissão do site nas configurações do navegador.` };
    case "missing":
      return { kind, text: `Não encontrei esse ${what}. Ele pode ter sido desconectado: escolha outro na lista.` };
    case "busy":
      return { kind, text: `Não consegui abrir o ${what}: outro programa pode estar usando. Feche-o e tente de novo.` };
    default:
      return { kind, text: `Não foi possível abrir o ${what}.` };
  }
}
