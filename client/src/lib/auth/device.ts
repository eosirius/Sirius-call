/** Um nome legível para o aparelho de uma sessão ("Chrome em Windows"), a partir do User-Agent que o servidor guardou. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "Aparelho desconhecido";
  const ua = userAgent;
  // O app de computador (Electron) e o app Android se anunciam no User-Agent; o resto é navegador.
  const app = /Electron\//.test(ua) ? "App do computador" : /\bwv\b|; wv\)/.test(ua) ? "App Android" : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  const system = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux|X11/.test(ua)
            ? "Linux"
            : null;
  if (app === "App Android") return app;
  const what = app ?? browser;
  if (what && system) return `${what} em ${system}`;
  return what ?? system ?? "Aparelho desconhecido";
}

/** "há 5 minutos", "há 3 dias"... (ou "agora"). */
export function timeAgo(ms: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}
