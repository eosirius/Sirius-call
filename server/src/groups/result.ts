// Resultado das operações de grupos: deu certo (com um valor) ou falhou (com um motivo que as rotas traduzem em resposta).

export type GroupError =
  | "not-found"
  | "forbidden"
  | "limit"
  | "last-channel"
  | "full"
  | "owner-leave"
  | "hierarchy"
  | "self"
  | "guest"
  | "banned"
  | "bad-confirm"
  | "target-limit"
  | "duplicate"
  | "bad-input"
  | "stage-closed"
  | "stage-full"
  | "cannot-join"
  | "webhook-limit"
  | "not-in-call"
  | "already-there"
  | "too-soon";

export type GroupResult<T> = { ok: true; value: T } | { ok: false; error: GroupError };

export const ok = <T>(value: T): GroupResult<T> => ({ ok: true, value });
export const fail = (error: GroupError): GroupResult<never> => ({ ok: false, error });
