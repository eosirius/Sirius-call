/** Título da aba com as mensagens não lidas: "(3) Sirius-call". Puro, sem React. */

export const BASE_TITLE = "Sirius-call";
const MAX_SHOWN = 99;

/** Quantas não lidas mostrar: inteiro >= 0, e "99+" acima de 99. */
export function unreadLabel(count: number): string {
  if (!Number.isFinite(count) || count < 1) return "";
  const whole = Math.floor(count);
  return whole > MAX_SHOWN ? `${MAX_SHOWN}+` : String(whole);
}

export function titleWithUnread(count: number, base: string = BASE_TITLE): string {
  const label = unreadLabel(count);
  return label === "" ? base : `(${label}) ${base}`;
}

/** Em chamada o título diz isso ("🔊 Em chamada · Sirius-call"), para achar a aba certa entre várias. Com não lidas: "(3) 🔊 Em chamada · Sirius-call". */
export const CALL_TITLE = `🔊 Em chamada · ${BASE_TITLE}`;

export function titleFor(unread: number, inCall: boolean): string {
  return titleWithUnread(unread, inCall ? CALL_TITLE : BASE_TITLE);
}
