/**
 * Link de uma mensagem: `https://site/?canal=<canal>&msg=<id>`. Abre o app no canal e rola até a mensagem
 * (o mesmo `?canal=` que os avisos já usam, com `msg=` a mais). Só vale para quem já pode ler o canal:
 * o servidor continua decidindo o acesso, o link em si não dá permissão nenhuma.
 */

export interface MessageLinkTarget {
  channelId: string;
  /** null = só abre o canal. */
  messageId: number | null;
}

/** Monta o link. `base` é a origem + caminho do app (ex.: `https://site/`); qualquer query/hash dele é descartada. */
export function buildMessageLink(base: string, channelId: string, messageId: number): string {
  const url = new URL(base);
  url.search = "";
  url.hash = "";
  url.searchParams.set("canal", channelId);
  url.searchParams.set("msg", String(messageId));
  return url.toString();
}

/** Lê `?canal=` e `?msg=` (o `msg` precisa ser um inteiro positivo; qualquer outra coisa é ignorada). */
export function readMessageLink(search: string): MessageLinkTarget | null {
  const params = new URLSearchParams(search);
  const channelId = params.get("canal");
  if (!channelId) return null;
  const raw = params.get("msg");
  const n = raw !== null && /^[0-9]{1,15}$/.test(raw) ? Number(raw) : NaN;
  return { channelId, messageId: Number.isSafeInteger(n) && n > 0 ? n : null };
}

/** Tira `canal` e `msg` da barra de endereço, mantendo o resto. */
export function stripMessageLink(search: string): string {
  const params = new URLSearchParams(search);
  params.delete("canal");
  params.delete("msg");
  const query = params.toString();
  return query ? `?${query}` : "";
}
