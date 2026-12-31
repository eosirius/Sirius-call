/**
 * "Há uma versão nova": depois de um deploy, uma aba que ficou aberta por horas continua com o código antigo. O app busca o
 * `index.html` de tempos em tempos (ele é sempre revalidado) e compara o arquivo principal (`/assets/index-<hash>.js`) com o
 * que esta aba carregou. Se mudou, mostra um aviso com "Recarregar" (nunca recarrega sozinho: pode haver uma chamada em andamento).
 * Puro, sem React.
 */

/** De quanto em quanto tempo conferir (o foco da aba também confere, no máximo uma vez por `MIN_GAP_MS`). */
export const CHECK_EVERY_MS = 5 * 60 * 1000;
export const MIN_GAP_MS = 60 * 1000;

/** O endereço do script principal (`<script type="module" src="/assets/...">`) de um HTML, ou null se não achar. */
export function entryOf(html: string): string | null {
  for (const tag of html.matchAll(/<script\b[^>]*>/gi)) {
    const text = tag[0];
    if (!/\btype\s*=\s*["']?module["']?/i.test(text)) continue;
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(text)?.[1];
    if (src && src.includes("/assets/")) return src;
  }
  return null;
}

/** O servidor já tem outro script principal que esta aba? Sem os dois endereços (dev, falha de rede) nunca avisa. */
export function isNewVersion(current: string | null, latest: string | null): boolean {
  return current !== null && latest !== null && current !== latest;
}

/** Já passou tempo bastante desde a última conferência para fazer outra (ao voltar para a aba)? */
export function shouldCheckNow(now: number, lastCheck: number | null): boolean {
  return lastCheck === null || now - lastCheck >= MIN_GAP_MS;
}
