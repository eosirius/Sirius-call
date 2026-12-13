import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { setEveryonePermissions, type Group, type Permission } from "../../lib/api";
import { MEMBER_DEFAULT } from "../../lib/roles";
import { PrimaryButton, SecondaryButton } from "../account/controls";
import { FormError } from "../auth/Field";
import PermissionList from "./PermissionList";

/** O que TODOS os membros podem fazer (o "@everyone" do Discord). Cargos somam permissões por cima disto. */
export default function EveryoneEditor({ group, onChanged }: { group: Group; onChanged: () => Promise<void> }) {
  const [value, setValue] = useState<Permission[]>(() => [...group.everyone]);
  const { loading, error, run } = useAsyncAction();
  const dirty = [...value].sort().join() !== [...group.everyone].sort().join();

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h3 className="text-base font-semibold">Permissões padrão (todos)</h3>
        <p className="mt-1 text-xs text-gray-400">
          Valem para todo mundo na constelação, inclusive convidados. Os cargos abaixo somam permissões por cima destas. Comandante e Oficiais sempre podem falar, escrever e entrar nas chamadas.
        </p>
      </div>
      <PermissionList value={value} onChange={setValue} />
      <div className="space-y-2 border-t border-surface-600 pt-3">
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton
            disabled={loading || !dirty}
            onClick={() =>
              void run(async () => {
                await setEveryonePermissions(group.id, value);
                await onChanged();
              }, "Não foi possível salvar as permissões.")
            }
          >
            {loading ? "Aguarde..." : "Salvar permissões"}
          </PrimaryButton>
          <SecondaryButton disabled={loading} onClick={() => setValue([...MEMBER_DEFAULT])}>
            Restaurar o padrão
          </SecondaryButton>
        </div>
      </div>
    </div>
  );
}
