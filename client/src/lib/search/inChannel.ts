/** "Buscar neste canal" (Ctrl+Shift+F): abre a busca já com o filtro `em:canal`. Puro, sem React. */

/** O texto inicial da busca para procurar só neste canal: `em:geral ` ou `em:"sala de jogos" `. Sem canal (ou nome vazio): vazio. */
export function channelSearchPrefix(channelName: string | null | undefined): string {
  // O servidor aceita até 40 caracteres no filtro e não entende aspas dentro do nome.
  const clean = (channelName ?? "").replace(/"/g, "").replace(/^#\s*/, "").replace(/\s+/g, " ").trim().slice(0, 40).trim();
  if (clean === "") return "";
  return /\s/.test(clean) ? `em:"${clean}" ` : `em:${clean} `;
}

interface KeyLike {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/** Ctrl+Shift+F (Cmd+Shift+F no Mac), sem Alt. */
export function isChannelSearchKey(e: KeyLike): boolean {
  return (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "f";
}
