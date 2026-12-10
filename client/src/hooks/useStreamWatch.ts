import { useContext } from "react";
import { StreamWatchContext, type StreamWatchValue } from "../contexts/streamWatchContext";

/** Assistir e sair das transmissões de tela. Só funciona dentro do <StreamWatchProvider> (na sala). */
export function useStreamWatch(): StreamWatchValue {
  const value = useContext(StreamWatchContext);
  if (!value) throw new Error("useStreamWatch precisa estar dentro do StreamWatchProvider.");
  return value;
}
