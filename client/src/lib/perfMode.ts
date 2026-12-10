/**
 * "Modo desempenho": enquanto você transmite a tela, o app para de animar o que é só decoração.
 * O CSS (styles/index.css) reage a <html data-perf="sharing">.
 */
export function applyPerfMode(active: boolean): void {
  if (typeof document === "undefined") return;
  if (active) document.documentElement.dataset.perf = "sharing";
  else delete document.documentElement.dataset.perf;
}
