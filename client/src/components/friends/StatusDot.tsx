import type { FriendStatus } from "../../lib/api";

export const STATUS_LABEL: Record<FriendStatus, string> = {
  online: "Online",
  "in-call": "Em chamada",
  offline: "Offline",
};

const COLORS: Record<FriendStatus, string> = {
  online: "bg-speaking",
  "in-call": "bg-accent",
  offline: "bg-gray-500",
};

/** A bolinha de status no canto do avatar (a cor e o texto no leitor de tela dizem o mesmo). */
export default function StatusDot({ status, className = "" }: { status: FriendStatus; className?: string }) {
  return (
    <span
      role="img"
      aria-label={STATUS_LABEL[status]}
      className={`absolute -bottom-0.5 -right-0.5 block h-3 w-3 rounded-full border-2 border-surface-700 ${COLORS[status]} ${className}`}
    />
  );
}
