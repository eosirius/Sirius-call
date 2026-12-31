/**
 * Links `sirius-call://` que abrem o app desktop (Tauri). O Rust (`tauri/src/protocol.rs`) já filtra, mas qualquer coisa
 * que chega de fora é conferida de novo aqui: só os três formatos, com id simples.
 */
export type DeepLink = { kind: "join" | "stage" | "call"; id: string };

const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

/** "join/abc" -> { kind: "join", id: "abc" }. Qualquer outra coisa -> null. */
export function parseDeepLink(raw: string | null | undefined): DeepLink | null {
  if (!raw) return null;
  const [kind, id, ...rest] = raw.split("/");
  if (rest.length > 0 || (kind !== "join" && kind !== "stage" && kind !== "call")) return null;
  return id !== undefined && ID.test(id) ? { kind, id } : null;
}
