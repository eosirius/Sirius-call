/**
 * Link de download do app de computador (o instalador `.exe`), opcional.
 *
 * O Render não gera nem guarda o instalador (o Electron é compilado no seu computador), então o arquivo mora fora,
 * normalmente numa Release do GitHub, e o servidor só informa o endereço ao site. Só aceitamos https: o link vai
 * para um botão que as pessoas clicam, e um endereço estranho (javascript:, http:) nunca deve chegar lá.
 */
export function parseDownloadUrl(raw: string | undefined): string | undefined {
  const value = raw?.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
