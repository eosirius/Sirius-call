import { useState } from "react";
import { setMemberCustomRoles, type Group, type GroupMember } from "../../lib/api";
import { roleDotClass, roleTextClass } from "../../lib/roles";
import Modal from "../Modal";
import Toggle from "./Toggle";

/** Os cargos personalizados de uma pessoa: uma chave por cargo (só o Comandante abre isto). */
export default function MemberRolesDialog({ group, member, onClose, onChanged }: { group: Group; member: GroupMember; onClose: () => void; onChanged: () => Promise<void> }) {
  const [ids, setIds] = useState<string[]>(member.roleIds);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function toggle(roleId: string, on: boolean) {
    const next = on ? [...ids.filter((id) => id !== roleId), roleId] : ids.filter((id) => id !== roleId);
    setProblem(null);
    setBusy(roleId);
    try {
      setIds(await setMemberCustomRoles(group.id, member.id, next));
      await onChanged();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Não foi possível mudar os cargos.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal title={`Cargos de ${member.name}`} onClose={onClose}>
      <div className="space-y-3 p-4">
        {group.roles.length === 0 ? (
          <p className="text-sm text-gray-400">Esta constelação ainda não tem cargos. Crie um em "Cargos" no menu da constelação.</p>
        ) : (
          <ul className="divide-y divide-surface-600/60 rounded-xl bg-surface-800/70">
            {group.roles.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
                <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${roleDotClass(r.color)}`} />
                <span className={`min-w-0 flex-1 truncate text-sm font-medium ${roleTextClass(r.color)}`}>
                  {r.icon ? `${r.icon} ` : ""}
                  {r.name}
                </span>
                <Toggle checked={ids.includes(r.id)} onChange={(on) => void toggle(r.id, on)} label={`${member.name} tem o cargo ${r.name}`} disabled={busy !== null} />
              </li>
            ))}
          </ul>
        )}
        {problem && (
          <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}
