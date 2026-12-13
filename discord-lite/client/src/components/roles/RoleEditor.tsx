import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { createRole, deleteRole, updateRole, type CustomRole, type Group, type Permission } from "../../lib/api";
import { ROLE_COLORS, roleTextClass } from "../../lib/roles";
import { PrimaryButton, SecondaryButton } from "../account/controls";
import Field, { FormError } from "../auth/Field";
import { EmojiPanel } from "../chat/EmojiStickerPicker";
import ConfirmButton from "../groups/ConfirmButton";
import Presence from "../Presence";
import PermissionList from "./PermissionList";
import RoleMembersTab from "./RoleMembersTab";
import Toggle from "./Toggle";

type Tab = "display" | "permissions" | "members";

interface Draft {
  name: string;
  color: string | null;
  icon: string | null;
  hoist: boolean;
  mentionable: boolean;
  permissions: Permission[];
}

const EMPTY: Draft = { name: "", color: "blue", icon: null, hoist: false, mentionable: false, permissions: [] };

function toDraft(role: CustomRole | null): Draft {
  return role ? { name: role.name, color: role.color, icon: role.icon, hoist: role.hoist, mentionable: role.mentionable, permissions: [...role.permissions] } : EMPTY;
}

function sameDraft(a: Draft, b: Draft): boolean {
  return (
    a.name === b.name &&
    a.color === b.color &&
    a.icon === b.icon &&
    a.hoist === b.hoist &&
    a.mentionable === b.mentionable &&
    [...a.permissions].sort().join() === [...b.permissions].sort().join()
  );
}

interface RoleEditorProps {
  group: Group;
  /** null = criando um cargo novo. */
  role: CustomRole | null;
  onChanged: () => Promise<void>;
  /** Depois de criar: seleciona o cargo novo. */
  onCreated: (role: CustomRole) => void;
  onDeleted: () => void;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "display", label: "Exibição" },
  { id: "permissions", label: "Permissões" },
  { id: "members", label: "Membros" },
];

/** O editor de um cargo, com as abas Exibição (nome, cor, ícone, opções), Permissões e Membros (quem tem o cargo). */
export default function RoleEditor({ group, role, onChanged, onCreated, onDeleted }: RoleEditorProps) {
  const [tab, setTab] = useState<Tab>("display");
  const [draft, setDraft] = useState<Draft>(() => toDraft(role));
  const [picking, setPicking] = useState(false);
  const { loading, error, run } = useAsyncAction();
  const saved = toDraft(role);
  const dirty = !sameDraft(draft, saved);
  const name = draft.name.trim().replace(/\s+/g, " ");
  const tabs = role ? TABS : TABS.filter((t) => t.id !== "members");

  function patch(change: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...change }));
  }

  function save() {
    if (name.length === 0 || loading) return;
    void run(async () => {
      const body = { ...draft, name };
      if (role) {
        await updateRole(group.id, role.id, body);
        await onChanged();
      } else {
        const created = await createRole(group.id, body);
        await onChanged();
        onCreated(created);
      }
    }, "Não foi possível salvar o cargo.");
  }

  function remove() {
    if (!role) return;
    void run(async () => {
      await deleteRole(group.id, role.id);
      await onChanged();
      onDeleted();
    }, "Não foi possível apagar o cargo.");
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-base font-semibold">
          {role ? `Editar cargo — ${role.name}` : "Novo cargo"}
        </h3>
        {role && <ConfirmButton label="Apagar cargo" confirmLabel="Apagar mesmo?" onConfirm={remove} />}
      </div>

      <div role="tablist" aria-label="Seções do cargo" className="flex gap-1 border-b border-surface-600">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${tab === t.id ? "border-accent text-ink" : "border-transparent text-gray-400 hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "display" && (
        <div role="tabpanel" className="space-y-4">
          <Field id="role-name" label="Nome do cargo" value={draft.name} onChange={(e) => patch({ name: e.target.value })} maxLength={24} placeholder="Novo cargo" autoComplete="off" />

          <fieldset>
            <legend className="mb-1 text-xs font-semibold uppercase text-gray-300">Cor do cargo</legend>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={draft.color === null}
                aria-label="Cor padrão"
                title="Cor padrão"
                onClick={() => patch({ color: null })}
                className={`h-7 w-7 rounded-full border border-dashed border-gray-400 text-[10px] text-gray-300 outline-none focus-visible:ring-2 focus-visible:ring-accent ${draft.color === null ? "ring-2 ring-ink" : ""}`}
              >
                —
              </button>
              {ROLE_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={draft.color === c.id}
                  aria-label={c.label}
                  title={c.label}
                  onClick={() => patch({ color: c.id })}
                  className={`h-7 w-7 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent ${c.dot} ${draft.color === c.id ? "ring-2 ring-ink ring-offset-2 ring-offset-surface-700" : ""}`}
                />
              ))}
            </div>
          </fieldset>

          <div>
            <p className="mb-1 text-xs font-semibold uppercase text-gray-300">Ícone do cargo</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPicking((open) => !open)}
                aria-expanded={picking}
                aria-label={draft.icon ? `Ícone atual ${draft.icon}. Trocar` : "Escolher um emoji"}
                className="flex h-10 min-w-[2.5rem] items-center justify-center rounded-lg bg-surface-800 px-3 text-xl outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
              >
                {draft.icon ?? <span className="text-sm text-gray-400">Escolher emoji</span>}
              </button>
              {draft.icon && (
                <SecondaryButton onClick={() => patch({ icon: null })} className="py-1.5">
                  Tirar ícone
                </SecondaryButton>
              )}
            </div>
            {/* Na própria página (e não flutuando): a janela rola e um painel solto seria cortado. */}
            <Presence show={picking}>
              <div className="ui-pop mt-2 h-[18rem] w-full max-w-xs origin-top-left overflow-hidden rounded-2xl bg-surface-800 panel">
                <EmojiPanel
                  onEmoji={(emoji) => {
                    patch({ icon: emoji });
                    setPicking(false);
                  }}
                />
              </div>
            </Presence>
          </div>

          <ul className="divide-y divide-surface-600/60 rounded-xl bg-surface-800/70">
            <li className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Exibir membros separadamente</span>
                <span className="block text-xs text-gray-400">Quem tem este cargo aparece num grupo próprio na lista de membros.</span>
              </span>
              <Toggle checked={draft.hoist} onChange={(v) => patch({ hoist: v })} label="Exibir membros separadamente" />
            </li>
            <li className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Permitir que qualquer um @mencione o cargo</span>
                <span className="block text-xs text-gray-400">Sem isto, só quem pode mencionar todos usa @{name || "cargo"}.</span>
              </span>
              <Toggle checked={draft.mentionable} onChange={(v) => patch({ mentionable: v })} label="Permitir que qualquer um mencione o cargo" />
            </li>
          </ul>

          <p className="text-xs text-gray-400">
            Prévia:{" "}
            <span className={`text-sm font-semibold ${roleTextClass(draft.color)}`}>
              {draft.icon ? `${draft.icon} ` : ""}
              {name || "Novo cargo"}
            </span>
          </p>
        </div>
      )}

      {tab === "permissions" && (
        <div role="tabpanel">
          <PermissionList value={draft.permissions} onChange={(permissions) => patch({ permissions })} />
        </div>
      )}

      {tab === "members" && role && (
        <div role="tabpanel">
          <RoleMembersTab group={group} role={role} onChanged={onChanged} />
        </div>
      )}

      {tab !== "members" && (
        <div className="space-y-2 border-t border-surface-600 pt-3">
          <FormError message={error} />
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton onClick={save} disabled={loading || name.length === 0 || (role !== null && !dirty)}>
              {loading ? "Aguarde..." : role ? "Salvar alterações" : "Criar cargo"}
            </PrimaryButton>
            {role && dirty && (
              <SecondaryButton onClick={() => setDraft(saved)} disabled={loading}>
                Descartar
              </SecondaryButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
