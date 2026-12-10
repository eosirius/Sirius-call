import type { Role } from "../lib/api";
import { ROLE_LABEL } from "../lib/roles";

interface RoleTagProps {
  role: Role | null | undefined;
  /** Mostra também o Tripulante (o padrão esconde: só quem tem cargo "aparece"). */
  showMember?: boolean;
  className?: string;
}

/**
 * O cargo de alguém, em texto pequeno e sem fundo nem animação: de propósito diferente do selo de conquista
 * (que é uma pílula colorida), para os dois não competirem. Comandante em ciano, Oficial em cinza claro.
 */
export default function RoleTag({ role, showMember = false, className = "" }: RoleTagProps) {
  if (!role || (role === "member" && !showMember)) return null;
  const tone = role === "owner" ? "text-accent-hover" : role === "moderator" ? "text-gray-300" : "text-gray-400";
  return <span className={`shrink-0 text-[11px] font-medium leading-4 ${tone} ${className}`}>{ROLE_LABEL[role]}</span>;
}
