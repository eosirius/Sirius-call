import { useMemo, useSyncExternalStore } from "react";
import { collapsedCategories, collapsedSnapshot, subscribeCollapsed } from "../lib/groups/collapsed";

/** As categorias que este aparelho recolheu, atualizando quando qualquer janela muda. */
export function useCollapsedCategories(): ReadonlySet<string> {
  const snapshot = useSyncExternalStore(subscribeCollapsed, collapsedSnapshot, () => "");
  return useMemo(() => collapsedCategories(), [snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
}
