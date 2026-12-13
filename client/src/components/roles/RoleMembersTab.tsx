import { useState } from "react";
import { useGroupMembers } from "../../hooks/useGroupMembers";
import { setMemberCustomRoles, type CustomRole, type Group } from "../../lib/api";
import Avatar from "../Avatar";
import Toggle from "./Toggle";

/** Quem tem este cargo: uma chave por pessoa (só contas; convidados não recebem cargos). */
export default function RoleMembersTab({ group, role, onChanged }: { group: Group; role: CustomRole; onChanged: () => Promise<void> }) {
  const { members, error, reload } = useGroupMembers(group.id, 30_000);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();

  async function toggle(memberId: string, current: string[], on: boolean) {
    setProblem(null);
    setBusyId(memberId);
    try {
      const next = on ? [...current.filter((id) => id !== role.id), role.id] : current.filter((id) => id !== role.id);
      await setMemberCustomRoles(group.id, memberId, next);
      await Promise.all([reload(), onChanged()]);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Não foi possível mudar os cargos.");
    } finally {
      setBusyId(null);
    }
  }

  const shown = (members ?? []).filter((m) => !m.guest && (!needle || m.name.toLowerCase().includes(needle)));

  return (
    <div className="space-y-3">
      <input
        type="search"
        aria-label="Buscar membro"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar membro"
        className="w-full rounded-lg border border-surface-600 bg-surface-900/80 px-3 py-2 text-sm text-ink placeholder-gray-500 outline-none focus:border-accent focus:ring-2 focus:ring-accent/40"
      />
      {(error || problem) && (
        <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {problem ?? error}
        </p>
      )}
      {members === null && !error && <p className="text-sm text-gray-400">Carregando membros...</p>}
      {members !== null && shown.length === 0 && <p className="text-sm text-gray-400">Ninguém encontrado.</p>}
      <ul className="max-h-72 divide-y divide-surface-600/60 overflow-y-auto rounded-xl bg-surface-800/70">
        {shown.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-3 py-2">
            <Avatar avatar={m.avatar} name={m.name} frame={m.frame} className="h-8 w-8 text-xs" />
            <span className="min-w-0 flex-1 truncate text-sm">{m.name}</span>
            <Toggle checked={m.roleIds.includes(role.id)} onChange={(on) => void toggle(m.id, m.roleIds, on)} label={`${m.name} tem o cargo ${role.name}`} disabled={!m.canSetRoles || busyId === m.id} />
          </li>
        ))}
      </ul>
    </div>
  );
}
