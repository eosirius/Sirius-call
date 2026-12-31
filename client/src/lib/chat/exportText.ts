import type { ChatMessage } from "../api";

/** "Baixar a conversa do canal": transforma as mensagens JÁ CARREGADAS neste aparelho num texto simples (.txt). Puro, sem React. */

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** Máximo de mensagens no arquivo (o chat guarda poucas, mas o teto garante que o texto nunca fique enorme). */
export const EXPORT_LIMIT = 2000;

/** Tira o que não é texto de verdade (controles, marcas de direção que embaralham a leitura) e apara os cantos. */
export function cleanLine(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
}

/** "terça-feira, 24/12/2026": sempre com a data inteira (o arquivo é lido muito depois, "Hoje" não serviria). */
export function dayHeading(timestamp: number): string {
  const d = new Date(timestamp);
  return `${WEEKDAYS[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function clock(timestamp: number): string {
  const d = new Date(timestamp);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function sameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** O que uma mensagem sem texto (ou além do texto) mostra: foto, vídeo, figurinha, enquete, evento. */
function extras(message: ChatMessage): string[] {
  const out: string[] = [];
  if (message.attachment) out.push(message.attachment.kind === "video" ? "[vídeo]" : "[foto]");
  if (message.sticker) out.push("[figurinha]");
  if (message.poll) {
    const options = message.poll.options.map((o) => `${cleanLine(o.text)} (${o.votes})`).join(", ");
    out.push(`[enquete] ${cleanLine(message.poll.question)} — ${options}${message.poll.closed ? " — encerrada" : ""}`);
  }
  if (message.event) {
    const e = message.event;
    const when = `${pad(new Date(e.startsAt).getDate())}/${pad(new Date(e.startsAt).getMonth() + 1)} ${clock(e.startsAt)}`;
    out.push(`[evento] ${cleanLine(e.title)} — ${when}${e.cancelled ? " — cancelado" : ""}`);
  }
  return out;
}

/** Uma mensagem em uma ou mais linhas: "[14:05] Ana: texto". As linhas de continuação entram recuadas. */
export function messageLines(message: ChatMessage): string[] {
  const head = `[${clock(message.createdAt)}] ${cleanLine(message.authorName) || "?"}`;
  const reply = message.replyTo ? ` (respondendo a ${cleanLine(message.replyTo.authorName) || "?"})` : "";
  const edited = message.editedAt ? " (editada)" : "";
  const bodyLines = message.body.split(/\r\n|\r|\n/).map(cleanLine);
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1] === "") bodyLines.pop();
  while (bodyLines.length > 0 && bodyLines[0] === "") bodyLines.shift();
  const parts = [...extras(message)];
  const text = bodyLines.length > 0 ? bodyLines : [];
  const first = [...parts, ...(text.length > 0 ? [text[0]] : [])].join(" ");
  const lines = [`${head}${reply}${edited}: ${first}`.trimEnd()];
  for (const line of text.slice(1)) lines.push(line === "" ? "" : `    ${line}`);
  const reactions = message.reactions.filter((r) => r.users.length > 0);
  if (reactions.length > 0) lines.push(`    reações: ${reactions.map((r) => `${r.emoji} ${r.users.length}`).join(", ")}`);
  if (message.thread) lines.push(`    tópico: ${cleanLine(message.thread.title)} (${message.thread.replies} ${message.thread.replies === 1 ? "resposta" : "respostas"})`);
  return lines;
}

export interface ExportInput {
  channelName: string;
  groupName: string;
  messages: readonly ChatMessage[];
  now: number;
}

/** O texto inteiro: cabeçalho, uma linha de dia a cada dia novo e as mensagens da mais antiga para a mais nova. */
export function exportChatText({ channelName, groupName, messages, now }: ExportInput): string {
  const shown = messages.length > EXPORT_LIMIT ? messages.slice(messages.length - EXPORT_LIMIT) : messages;
  const where = [cleanLine(groupName), cleanLine(channelName)].filter(Boolean).join(" · ");
  const lines = [
    `Sirius-call · ${where}`,
    `Baixada em ${dayHeading(now)} às ${clock(now)} · ${shown.length} ${shown.length === 1 ? "mensagem" : "mensagens"}`,
    "Só entram as mensagens que estavam carregadas neste aparelho.",
  ];
  let previous: number | null = null;
  for (const message of shown) {
    if (previous === null || !sameDay(previous, message.createdAt)) {
      lines.push("", `== ${dayHeading(message.createdAt)} ==`);
    }
    lines.push(...messageLines(message));
    previous = message.createdAt;
  }
  return lines.join("\n") + "\n";
}

/** "conversa-geral-2026-12-31.txt": só letras, números, espaço, "_" e "-" (o resto vira nada). */
export function exportFileName(channelName: string, now: number): string {
  const d = new Date(now);
  const base = cleanLine(channelName).replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 40) || "canal";
  return `conversa-${base}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.txt`;
}

/** O aviso depois do clique: quantas mensagens foram para o arquivo (ou por que nada foi). */
export function exportNotice(count: number): string {
  if (count <= 0) return "Nada para baixar: este canal ainda não tem mensagens carregadas.";
  return count === 1 ? "Conversa baixada: 1 mensagem." : `Conversa baixada: ${Math.min(count, EXPORT_LIMIT)} mensagens.`;
}

/** Baixa o texto pelo navegador (a pessoa pediu pela paleta). */
export function downloadTextFile(text: string, fileName: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
