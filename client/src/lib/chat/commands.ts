// Comandos de barra do chat. Quem executa é o servidor (server/src/chat/commands.ts); aqui só ficam os nomes para o
// autocompletar. A lista é espelhada no servidor: o teste de paridade confere as duas.

export interface SlashCommand {
  name: string;
  usage: string;
  description: string;
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: "roll", usage: "/roll [NdM+K]", description: "Rola dados (padrão 1d6). Ex.: /roll 2d6+3 ou /roll 20" },
  { name: "flip", usage: "/flip", description: "Cara ou coroa." },
  { name: "escolher", usage: "/escolher a | b | c", description: "Sorteia uma das opções (separe com |, vírgula ou ' ou ')." },
  { name: "me", usage: "/me ação", description: "Descreve o que você está fazendo." },
  { name: "shrug", usage: "/shrug [texto]", description: "Põe ¯\\_(ツ)_/¯ no fim do texto." },
  { name: "tableflip", usage: "/tableflip [texto]", description: "Vira a mesa: (╯°□°)╯︵ ┻━┻" },
  { name: "unflip", usage: "/unflip [texto]", description: "Põe a mesa de volta: ┬─┬ ノ( ゜-゜ノ)" },
];

/** O trecho "/algo" no começo do texto, se o cursor ainda está nele (sem espaço antes do cursor). */
export function commandQuery(draft: string, caret: number): string | null {
  const head = draft.slice(0, caret);
  const m = /^\/([\p{L}]{0,20})$/u.exec(head);
  return m ? m[1].toLowerCase() : null;
}

/** Comandos que combinam com o que foi digitado. Se já está escrito por inteiro, a lista some (Enter envia). */
export function matchCommands(query: string | null): SlashCommand[] {
  if (query === null) return [];
  if (SLASH_COMMANDS.some((c) => c.name === query)) return [];
  return SLASH_COMMANDS.filter((c) => c.name.startsWith(query));
}
