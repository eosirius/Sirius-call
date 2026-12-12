import { createContext } from "react";
import type { Group } from "../lib/api";

/** A constelação do canal em que estou na chamada (null em sala rápida ou ligação direta). Serve para decidir o que mostrar de gestão. */
export const CallGroupContext = createContext<Group | null>(null);
