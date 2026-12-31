import type { FriendStatus, Presence } from "../../lib/api";

export const STATUS_LABEL: Record<FriendStatus, string> = {
  online: "Online",
  idle: "Ausente",
  dnd: "Não perturbar",
  "in-call": "Em chamada",
  offline: "Offline",
};

/** Os nomes dos modos que a própria pessoa escolhe no menu de status. */
export const PRESENCE_LABEL: Record<Presence, string> = {
  online: "Disponível",
  idle: "Ausente",
  dnd: "Não perturbar",
  invisible: "Invisível",
};

type DotKind = FriendStatus | "invisible";

const COLORS: Record<DotKind, string> = {
  online: "bg-speaking",
  idle: "bg-amber-400",
  dnd: "bg-red-500",
  "in-call": "bg-accent",
  offline: "bg-gray-500",
  invisible: "bg-gray-500",
};

/** A bolinha em si (sem posição): cor por modo, e uma barra no Não perturbar para não depender só da cor. */
export function DotShape({ kind, className = "" }: { kind: DotKind; className?: string }) {
  return (
    <span className={`relative block h-3 w-3 shrink-0 rounded-full ${COLORS[kind]} ${kind === "invisible" ? "ring-2 ring-inset ring-gray-500 !bg-transparent" : ""} ${className}`}>
      {kind === "dnd" && <span aria-hidden="true" className="absolute left-[2px] right-[2px] top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-surface-900" />}
    </span>
  );
}

/** A bolinha de status no canto do avatar (a cor e o texto no leitor de tela dizem o mesmo). */
export default function StatusDot({ status, className = "" }: { status: FriendStatus; className?: string }) {
  return (
    <span role="img" aria-label={STATUS_LABEL[status]} className={`absolute -bottom-0.5 -right-0.5 block rounded-full border-2 border-surface-700 ${className}`}>
      <DotShape kind={status} />
    </span>
  );
}
