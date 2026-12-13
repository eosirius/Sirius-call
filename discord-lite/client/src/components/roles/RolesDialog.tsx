import { useState } from "react";
import { reorderRoles, type Group } from "../../lib/api";
import { roleDotClass, roleTextClass } from "../../lib/roles";
import { ChevronDownIcon, PlusIcon } from "../icons";
import Modal from "../Modal";
import EveryoneEditor from "./EveryoneEditor";
import RoleEditor from "./RoleEditor";

type Selection = "everyone" | "new" | string;

const MAX_ROLES = 20;

/**
 * "Cargos" da constelação (só o Comandante): a lista de cargos personalizados, do mais alto ao mais baixo, as permissões
 * de todos e o editor de cada cargo. Mexer na ordem muda quem manda em quem: o cargo de cima manda no de baixo.
 */
export default function RolesDialog({ group, onClose, onChanged }: { group: Group; onClose: () => void; onChanged: () => Promise<void> }) {
  const [selected, setSelected] = useState<Selection>(group.roles[0]?.id ?? "everyone");
  const [problem, setProblem] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const role = group.roles.find((r) => r.id === selected) ?? null;
  // O cargo escolhido foi apagado (por aqui ou por outro aparelho): cai em "todos".
  const view: Selection = selected === "everyone" || selected === "new" || role ? selected : "everyone";

  async function move(index: number, by: -1 | 1) {
    const ids = group.roles.map((r) => r.id);
    const target = index + by;
    if (target < 0 || target >= ids.length || moving) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setProblem(null);
    setMoving(true);
    try {
      await reorderRoles(group.id, ids);
      await onChanged();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Não foi possível mudar a ordem.");
    } finally {
      setMoving(false);
    }
  }

  const rowBase = "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <Modal title={`Cargos de ${group.name}`} size="lg" onClose={onClose}>
      <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Cargos" className="min-w-0 space-y-2">
          <button
            type="button"
            onClick={() => setSelected("new")}
            disabled={group.roles.length >= MAX_ROLES}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlusIcon className="h-4 w-4" />
            Criar cargo
          </button>
          <p className="px-1 text-[11px] leading-snug text-gray-400">
            O cargo de cima manda no de baixo. Comandante e Oficial ficam sempre acima destes; Tripulante, abaixo.
          </p>

          <ul className="max-h-72 space-y-0.5 overflow-y-auto">
            {group.roles.map((r, index) => {
              const holders = Object.values(group.roleHolders).filter((ids) => ids.includes(r.id)).length;
              return (
                <li key={r.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelected(r.id)}
                    aria-current={view === r.id ? "true" : undefined}
                    className={`${rowBase} ${view === r.id ? "bg-surface-600 text-ink" : "text-gray-200 hover:bg-surface-600/60"}`}
                  >
                    <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${roleDotClass(r.color)}`} />
                    <span className={`min-w-0 flex-1 truncate font-medium ${roleTextClass(r.color)}`}>
                      {r.icon ? `${r.icon} ` : ""}
                      {r.name}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-gray-400" title={`${holders} ${holders === 1 ? "pessoa" : "pessoas"}`}>
                      {holders}
                    </span>
                  </button>
                  <span className="flex shrink-0 flex-col">
                    <button
                      type="button"
                      onClick={() => void move(index, -1)}
                      disabled={index === 0 || moving}
                      aria-label={`Subir o cargo ${r.name}`}
                      title="Subir"
                      className="rounded px-1 text-gray-400 outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30"
                    >
                      <ChevronDownIcon className="h-3.5 w-3.5 rotate-180" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void move(index, 1)}
                      disabled={index === group.roles.length - 1 || moving}
                      aria-label={`Descer o cargo ${r.name}`}
                      title="Descer"
                      className="rounded px-1 text-gray-400 outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30"
                    >
                      <ChevronDownIcon className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </li>
              );
            })}
            {group.roles.length === 0 && <li className="px-2 py-1 text-xs text-gray-400">Nenhum cargo criado ainda.</li>}
          </ul>

          <div className="h-px bg-surface-600" />
          <button
            type="button"
            onClick={() => setSelected("everyone")}
            aria-current={view === "everyone" ? "true" : undefined}
            className={`${rowBase} w-full ${view === "everyone" ? "bg-surface-600 text-ink" : "text-gray-200 hover:bg-surface-600/60"}`}
          >
            <span className="min-w-0 flex-1 truncate font-medium">Permissões padrão (todos)</span>
          </button>
          {problem && (
            <p role="alert" className="rounded bg-red-500/10 px-2.5 py-1.5 text-xs text-red-400">
              {problem}
            </p>
          )}
        </nav>

        <div className="min-w-0">
          {view === "everyone" && <EveryoneEditor key={`everyone:${group.everyone.join()}`} group={group} onChanged={onChanged} />}
          {view === "new" && <RoleEditor key="new" group={group} role={null} onChanged={onChanged} onCreated={(created) => setSelected(created.id)} onDeleted={() => setSelected("everyone")} />}
          {role && view === role.id && (
            <RoleEditor
              key={role.id}
              group={group}
              role={role}
              onChanged={onChanged}
              onCreated={(created) => setSelected(created.id)}
              onDeleted={() => setSelected(group.roles.find((r) => r.id !== role.id)?.id ?? "everyone")}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
