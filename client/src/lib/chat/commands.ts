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
  { name: "enquete", usage: "/enquete Pergunta? | opção 1 | opção 2", description: "Cria uma enquete de 2 a 10 opções. Marcas: --anonima (voto secreto) e --multipla." },
  { name: "lembrar", usage: "/lembrar 20min tirar a pizza", description: "Lembrete só seu: 20min, 2h30m, amanhã 9h, 25/12 20:00. Também: /lembrar lista e /lembrar cancelar." },
  { name: "evento", usage: "/evento sexta 20h Noite de jogos | traga o controle", description: "Marca um evento no canal com Vou / Talvez / Não vou. Horário como no /lembrar (sexta 20h, 25/12 20:00, amanhã 9h)." },
  { name: "eventos", usage: "/eventos", description: "Lista os próximos eventos das suas constelações." },
  { name: "aniversarios", usage: "/aniversarios", description: "Mostra os próximos aniversários de quem está nas suas constelações." },
  { name: "quem", usage: "/quem [pergunta]", description: "Sorteia uma pessoa deste canal. Ex.: /quem paga a pizza?" },
  { name: "times", usage: "/times 2 Ana, Bia, Caio, Duda", description: "Sorteia times: o número de times e depois os nomes (separe com |, vírgula ou espaço)." },
  { name: "ordem", usage: "/ordem Ana, Bia, Caio", description: "Sorteia a ordem em que cada um joga." },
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
