import { useState } from "react";
import type { Permission } from "../../lib/api";
import { PERMISSION_GROUPS } from "../../lib/roles";
import { SearchIcon } from "../icons";
import Toggle from "./Toggle";

/** A lista de permissões com chave de ligar/desligar, por assunto e com busca (a mesma no cargo e em "todos"). */
export default function PermissionList({ value, onChange, disabled = false }: { value: Permission[]; onChange: (next: Permission[]) => void; disabled?: boolean }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  function toggle(id: Permission, on: boolean) {
    onChange(on ? [...value.filter((p) => p !== id), id] : value.filter((p) => p !== id));
  }

  const groups = PERMISSION_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !needle || `${item.label} ${item.hint}`.toLowerCase().includes(needle)),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="space-y-4">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          aria-label="Buscar permissão"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar permissões"
          className="w-full rounded-lg border border-surface-600 bg-surface-900/80 py-2 pl-9 pr-3 text-sm text-ink placeholder-gray-500 outline-none focus:border-accent focus:ring-2 focus:ring-accent/40"
        />
      </div>

      {groups.length === 0 && <p className="text-sm text-gray-400">Nenhuma permissão encontrada.</p>}

      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{group.title}</h3>
          <ul className="divide-y divide-surface-600/60 rounded-xl bg-surface-800/70">
            {group.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="block text-xs text-gray-400">{item.hint}</span>
                </span>
                <Toggle checked={value.includes(item.id)} onChange={(on) => toggle(item.id, on)} label={item.label} disabled={disabled} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
