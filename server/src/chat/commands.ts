import { randomInt } from "node:crypto";
import { parseEventCommand, type NewEvent } from "./events.js";
import { parsePollCommand, type NewPoll } from "./polls.js";

// Comandos de barra do chat (/roll, /flip, /escolher, /me, /shrug, /tableflip, /unflip).
// Quem decide o resultado é o SERVIDOR (o dado de ninguém pode ser "viciado" no navegador): a mensagem que o app manda é o texto
// do comando, e aqui ele vira o texto final, que segue o caminho de sempre (permissão de escrever, timeout, modo lento, AutoMod,
// menções, etc.). Comando desconhecido ("/etc/hosts", "/xyz") é só um texto comum. "//texto" manda "/texto" sem executar nada.
// A lista abaixo é espelhada em client/src/lib/chat/commands.ts (o teste confere as duas).

export interface CommandSpec {
  name: string;
  usage: string;
  description: string;
}

export const COMMANDS: readonly CommandSpec[] = [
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

export const COMMAND_LIMITS = { maxDice: 20, maxSides: 1000, maxModifier: 1000, maxChoices: 20, maxChoiceChars: 100, maxTeams: 8, maxPlayers: 30, maxNameChars: 30, maxQuestionChars: 100 } as const;

export type CommandOutcome = { kind: "none" } | { kind: "replace"; body: string } | { kind: "poll"; poll: NewPoll } | { kind: "event"; event: NewEvent } | { kind: "pick"; question: string } | { kind: "error"; message: string };

/**
 * "/lembrar ..." é pessoal: não vira mensagem do canal. A rota o atende ANTES de chamar o envio de mensagens e responde só a quem
 * escreveu (chat/reminders.ts). Devolve os argumentos, ou null se o texto não é esse comando.
 */
export function reminderArgs(body: string): string | null {
  const m = /^\/lembrar(?:[ \t]+([\s\S]*))?$/iu.exec(body.trim());
  return m ? (m[1] ?? "").trim() : null;
}

/** "/eventos" (a lista) também é pessoal: a rota o atende antes do envio, como o /lembrar. */
export function isEventsListCommand(body: string): boolean {
  return /^\/eventos[ \t]*$/iu.test(body.trim());
}

/** "/aniversarios" (a lista) também é pessoal: a rota o atende antes do envio. Aceita sem acento. */
export function isBirthdaysCommand(body: string): boolean {
  return /^\/anivers[aá]rios[ \t]*$/iu.test(body.trim());
}

/** Sorteio de 1 a `max`: injetável para o teste. */
export type Rng = (max: number) => number;
const defaultRng: Rng = (max) => randomInt(1, max + 1);

const KNOWN = new Set(COMMANDS.map((c) => c.name));

function roll(args: string, rng: Rng): CommandOutcome {
  const text = args.trim().toLowerCase().replace(/\s+/g, "");
  let count = 1;
  let sides = 6;
  let mod = 0;
  if (text) {
    const m = /^(\d{1,2})?d(\d{1,4})([+-]\d{1,4})?$/.exec(text) ?? /^(\d{1,4})$/.exec(text);
    if (!m) return { kind: "error", message: "Use /roll 2d6, /roll 1d20+5 ou só /roll 20. Exemplo: /roll 3d8-2" };
    if (m.length === 2) sides = Number(m[1]);
    else {
      count = m[1] ? Number(m[1]) : 1;
      sides = Number(m[2]);
      mod = m[3] ? Number(m[3]) : 0;
    }
  }
  if (count < 1 || count > COMMAND_LIMITS.maxDice) return { kind: "error", message: `Dá para rolar de 1 a ${COMMAND_LIMITS.maxDice} dados de uma vez.` };
  if (sides < 2 || sides > COMMAND_LIMITS.maxSides) return { kind: "error", message: `Os dados têm de 2 a ${COMMAND_LIMITS.maxSides} lados.` };
  if (Math.abs(mod) > COMMAND_LIMITS.maxModifier) return { kind: "error", message: `O bônus vai de -${COMMAND_LIMITS.maxModifier} a +${COMMAND_LIMITS.maxModifier}.` };
  const dice = Array.from({ length: count }, () => rng(sides));
  const total = dice.reduce((a, b) => a + b, 0) + mod;
  const expr = `${count}d${sides}${mod > 0 ? `+${mod}` : mod < 0 ? String(mod) : ""}`;
  const shown = count === 1 && mod === 0 ? String(total) : `[${dice.join(", ")}]${mod > 0 ? ` + ${mod}` : mod < 0 ? ` - ${-mod}` : ""} = ${total}`;
  return { kind: "replace", body: `🎲 rolou ${expr}: ${shown}` };
}

function choose(args: string, rng: Rng): CommandOutcome {
  const text = args.trim();
  const split = (sep: string | RegExp) => text.split(sep).map((s) => s.trim()).filter(Boolean);
  let options = split("|");
  if (options.length < 2) options = split(",");
  if (options.length < 2) options = split(/\s+ou\s+/i);
  if (options.length < 2) return { kind: "error", message: "Dê pelo menos duas opções. Exemplo: /escolher pizza | sushi | hambúrguer" };
  if (options.length > COMMAND_LIMITS.maxChoices) return { kind: "error", message: `No máximo ${COMMAND_LIMITS.maxChoices} opções.` };
  if (options.some((o) => o.length > COMMAND_LIMITS.maxChoiceChars)) return { kind: "error", message: `Cada opção tem no máximo ${COMMAND_LIMITS.maxChoiceChars} caracteres.` };
  const picked = options[rng(options.length) - 1];
  return { kind: "replace", body: `🎯 escolhi: ${picked} (entre ${options.length} opções)` };
}

/** Os nomes de "/times" e "/ordem": separados por | ou vírgula; sem nenhum dos dois, por espaço (primeiros nomes). */
function parseNames(text: string): string[] {
  const sep = text.includes("|") ? "|" : text.includes(",") ? "," : /\s+/;
  return text.split(sep).map((s) => s.trim()).filter(Boolean);
}

/** Embaralha de um jeito justo (Fisher-Yates) com o sorteio do servidor. Não altera a lista de entrada. */
function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1) - 1;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function checkNames(names: string[]): string | null {
  if (names.length > COMMAND_LIMITS.maxPlayers) return `No máximo ${COMMAND_LIMITS.maxPlayers} nomes.`;
  if (names.some((n) => n.length > COMMAND_LIMITS.maxNameChars)) return `Cada nome tem no máximo ${COMMAND_LIMITS.maxNameChars} caracteres.`;
  return null;
}

function teams(args: string, rng: Rng): CommandOutcome {
  const m = /^(\d{1,2})[ \t]+([\s\S]+)$/.exec(args.trim());
  if (!m) return { kind: "error", message: "Diga quantos times e os nomes. Exemplo: /times 2 Ana, Bia, Caio, Duda" };
  const count = Number(m[1]);
  if (count < 2 || count > COMMAND_LIMITS.maxTeams) return { kind: "error", message: `Dá para sortear de 2 a ${COMMAND_LIMITS.maxTeams} times.` };
  const names = parseNames(m[2]);
  const problem = checkNames(names);
  if (problem) return { kind: "error", message: problem };
  if (names.length < count) return { kind: "error", message: `Para ${count} times preciso de pelo menos ${count} nomes.` };
  const groups: string[][] = Array.from({ length: count }, () => []);
  shuffled(names, rng).forEach((name, i) => groups[i % count].push(name));
  return { kind: "replace", body: `🏆 times sorteados:\n${groups.map((g, i) => `Time ${i + 1}: ${g.join(", ")}`).join("\n")}` };
}

function order(args: string, rng: Rng): CommandOutcome {
  const names = parseNames(args);
  if (names.length < 2) return { kind: "error", message: "Dê pelo menos dois nomes. Exemplo: /ordem Ana, Bia, Caio" };
  const problem = checkNames(names);
  if (problem) return { kind: "error", message: problem };
  return { kind: "replace", body: `🔀 ordem sorteada:\n${shuffled(names, rng).map((n, i) => `${i + 1}. ${n}`).join("\n")}` };
}

/**
 * Transforma o texto de um comando de barra. `none` = não é comando (segue como texto), `replace` = este é o texto final,
 * `error` = comando conhecido usado errado (a pessoa vê a mensagem e nada é enviado).
 */
export function applySlashCommand(body: string, rng: Rng = defaultRng, now: number = Date.now()): CommandOutcome {
  if (body.startsWith("//")) return { kind: "replace", body: body.slice(1) }; // "//roll" manda "/roll" como texto
  const m = /^\/([\p{L}]{1,20})(?:[ \t]+([\s\S]*))?$/u.exec(body);
  if (!m) return { kind: "none" };
  const name = m[1].toLowerCase();
  if (!KNOWN.has(name)) return { kind: "none" };
  const args = (m[2] ?? "").trim();
  switch (name) {
    case "roll":
      return roll(args, rng);
    case "flip":
      return { kind: "replace", body: `🪙 deu ${rng(2) === 1 ? "cara" : "coroa"}` };
    case "escolher":
      return choose(args, rng);
    case "quem": {
      const question = args.trim().replace(/\s+/g, " ");
      if ([...question].length > COMMAND_LIMITS.maxQuestionChars) return { kind: "error", message: `A pergunta tem no máximo ${COMMAND_LIMITS.maxQuestionChars} caracteres.` };
      return { kind: "pick", question };
    }
    case "times":
      return teams(args, rng);
    case "ordem":
      return order(args, rng);
    case "me":
      return args ? { kind: "replace", body: `* ${args}` } : { kind: "error", message: "Diga o que você está fazendo. Exemplo: /me dança sem parar" };
    case "shrug":
      return { kind: "replace", body: `${args ? `${args} ` : ""}¯\\_(ツ)_/¯` };
    case "tableflip":
      return { kind: "replace", body: `${args ? `${args} ` : ""}(╯°□°)╯︵ ┻━┻` };
    case "unflip":
      return { kind: "replace", body: `${args ? `${args} ` : ""}┬─┬ ノ( ゜-゜ノ)` };
    case "enquete": {
      const parsed = parsePollCommand(args);
      return parsed.ok ? { kind: "poll", poll: parsed.poll } : { kind: "error", message: parsed.message };
    }
    case "evento": {
      const parsed = parseEventCommand(args, now);
      return parsed.ok ? { kind: "event", event: parsed.event } : { kind: "error", message: parsed.message };
    }
    case "eventos":
      return { kind: "error", message: "Use /eventos no campo de mensagem de um canal ou conversa." };
    case "aniversarios":
      return { kind: "error", message: "Use /aniversarios no campo de mensagem de um canal ou conversa." };
    case "lembrar":
      // A rota atende este comando antes (reminderArgs); chegar aqui é um envio que não passou por ela.
      return { kind: "error", message: "Use /lembrar no campo de mensagem de um canal ou conversa." };
    default:
      return { kind: "none" };
  }
}
