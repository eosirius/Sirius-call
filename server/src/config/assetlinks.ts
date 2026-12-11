/**
 * Digital Asset Links do app Android (`/.well-known/assetlinks.json`).
 *
 * O app Android do Sirius-call é uma "Trusted Web Activity": o `.apk` abre o próprio site em tela cheia. Para o Android
 * confiar que o app e o site são da mesma pessoa (e esconder a barra de endereço), o site precisa publicar este arquivo
 * com o nome do pacote do app e a impressão digital (SHA-256) da chave que assinou o `.apk`. Os dois valores vêm do
 * gerador do `.apk` (PWABuilder) e entram por variável de ambiente; sem eles o app funciona igual, só mostra a barra de endereço.
 */

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** Nome do pacote (ex.: `com.onrender.sirius_call.twa`) ou undefined se estiver ausente ou malformado. */
export function parseAndroidPackage(raw: string | undefined): string | undefined {
  const value = raw?.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return value && PACKAGE_NAME.test(value) ? value : undefined;
}

/** Impressões digitais SHA-256 (separadas por vírgula, ponto e vírgula ou espaço), em maiúsculas e com `:` entre os bytes. Descarta as inválidas. */
export function parseAndroidFingerprints(raw: string | undefined): string[] {
  if (!raw) return [];
  const found = raw
    .replace(/["']/g, " ")
    .split(/[\s,;]+/)
    .map((part) => part.trim().toUpperCase())
    .filter((part) => FINGERPRINT.test(part));
  return [...new Set(found)];
}

export interface AssetLinkStatement {
  relation: string[];
  target: { namespace: "android_app"; package_name: string; sha256_cert_fingerprints: string[] };
}

/** O conteúdo do assetlinks.json, ou null se faltar o pacote ou a impressão digital. */
export function buildAssetLinks(packageName: string | undefined, fingerprints: string[]): AssetLinkStatement[] | null {
  if (!packageName || fingerprints.length === 0) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: fingerprints },
    },
  ];
}
