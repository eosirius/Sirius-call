import { useEffect } from "react";
import { BASE_TITLE, titleFor } from "../lib/page/title";
import { useTotalUnread } from "./useChat";

/** Põe as mensagens não lidas (e "Em chamada") no título da aba; ao sair do app, devolve o título de sempre. */
export function useTitleBadge(inCall: boolean): void {
  const unread = useTotalUnread();
  useEffect(() => {
    document.title = titleFor(unread, inCall);
  }, [unread, inCall]);
  useEffect(() => () => {
    document.title = BASE_TITLE;
  }, []);
}
