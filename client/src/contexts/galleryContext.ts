import { createContext } from "react";
import type { GalleryPhoto } from "../lib/chat/gallery";

/** As fotos do chat aberto, para a foto ampliada saber quem vem antes e depois. Fora de um chat: lista vazia. */
export const GalleryContext = createContext<readonly GalleryPhoto[]>([]);
