import { randomInt } from "node:crypto";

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
];

export const COMMAND_LIMITS = { maxDice: 20, maxSides: 1000, maxModifier: 1000, maxChoices: 20, maxChoiceChars: 100 } as const;

export type CommandOutcome = { kind: "none" } | { kind: "replace"; body: string } | { kind: "error"; message: string };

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

/**
 * Transforma o texto de um comando de barra. `none` = não é comando (segue como texto), `replace` = este é o texto final,
 * `error` = comando conhecido usado errado (a pessoa vê a mensagem e nada é enviado).
 */
export function applySlashCommand(body: string, rng: Rng = defaultRng): CommandOutcome {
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
    case "me":
      return args ? { kind: "replace", body: `* ${args}` } : { kind: "error", message: "Diga o que você está fazendo. Exemplo: /me dança sem parar" };
    case "shrug":
      return { kind: "replace", body: `${args ? `${args} ` : ""}¯\\_(ツ)_/¯` };
    case "tableflip":
      return { kind: "replace", body: `${args ? `${args} ` : ""}(╯°□°)╯︵ ┻━┻` };
    case "unflip":
      return { kind: "replace", body: `${args ? `${args} ` : ""}┬─┬ ノ( ゜-゜ノ)` };
    default:
      return { kind: "none" };
  }
}
