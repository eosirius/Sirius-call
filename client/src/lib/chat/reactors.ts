/** Quem reagiu: o texto que aparece ao passar o mouse numa reação ("Você, Ana e Bia reagiram com 👍"). Puro, sem React. */

export const REACTORS_SHOWN = 3;

function join(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

/**
 * `users` são os ids de quem reagiu (na ordem em que reagiram). `nameOf` devolve o nome mostrado de alguém ou null se não
 * sabemos (convidado, conversa direta, lista ainda não carregada): esses entram como "N pessoa(s)". Você aparece primeiro, como "você".
 */
export function reactorsLabel(emoji: string, users: string[], selfId: string, nameOf: (id: string) => string | null): string {
  if (users.length === 0) return `Ninguém reagiu com ${emoji}`;
  const mine = users.includes(selfId);
  const names: string[] = [];
  let unknown = 0;
  for (const id of users) {
    if (id === selfId) continue;
    const name = nameOf(id);
    if (name && name.trim() !== "") names.push(name.trim());
    else unknown++;
  }
  const entries = [...(mine ? ["você"] : []), ...names];
  const shown = entries.slice(0, REACTORS_SHOWN);
  const hidden = entries.length - shown.length + unknown;
  // Com gente além dos nomes mostrados, o fim vira "N pessoa(s)" (os desconhecidos entram nessa conta).
  const parts = hidden > 0 && shown.length > 0 ? [...shown, hidden === 1 ? "1 pessoa" : `${hidden} pessoas`] : shown.length > 0 ? shown : [hidden === 1 ? "1 pessoa" : `${hidden} pessoas`];
  const who = join(parts);
  const plural = users.length > 1;
  const sentence = `${who} ${plural ? "reagiram" : "reagiu"} com ${emoji}`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
