// Textos da trava dos sons por conquista (bandeja da chamada e aba Coleção). Puro, sem React.
import type { Metric } from "../api";

/** "2 de 5 mensagens", "1 de 5 minutos", "1 de 3 dias". `progress` e `target` vêm do servidor (segundos, mensagens ou dias). */
export function soundProgress(metric: Metric, progress: number, target: number): string {
  const done = Math.max(0, Math.min(progress, target));
  if (metric === "messages") return `${done} de ${target} ${target === 1 ? "mensagem" : "mensagens"}`;
  if (metric === "activeDays") return `${done} de ${target} ${target === 1 ? "dia" : "dias"}`;
  // callSeconds, streamSeconds, watchSeconds: em minutos (as metas são de poucos minutos; o que falta menos de 1 min arredonda para baixo).
  const minutes = Math.floor(done / 60);
  const goal = Math.round(target / 60);
  return `${minutes} de ${goal} ${goal === 1 ? "minuto" : "minutos"}`;
}

/** A dica de um som trancado: o nome da conquista, o que fazer e o quanto já foi. */
export function lockedHint(name: string, description: string, metric: Metric, progress: number, target: number, guest: boolean): string {
  if (guest) return `${name}: ${description} Só contas ganham conquistas; crie uma conta para abrir este som.`;
  return `${name}: ${description} (${soundProgress(metric, progress, target)})`;
}
