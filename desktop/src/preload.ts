import { contextBridge, ipcRenderer } from "electron";

/**
 * Ponte entre as páginas e o processo principal. Roda em sandbox: só pode importar "electron",
 * por isso os nomes dos canais são repetidos aqui (precisam ser iguais aos de capture.ts e connect.ts).
 * O processo principal confere de qual página veio cada pedido.
 */
contextBridge.exposeInMainWorld("siriusDesktop", {
  isDesktop: true,
  platform: process.platform,
  getInfo: () => ipcRenderer.invoke("sirius:desktop-info"),
  listScreenSources: () => ipcRenderer.invoke("sirius:list-screen-sources"),
  chooseScreenSource: (selection: { id: string; audio: boolean } | null) =>
    ipcRenderer.invoke("sirius:choose-screen-source", selection),
});

// Usada só pela tela local "conectar" (o processo principal recusa qualquer outra página).
contextBridge.exposeInMainWorld("siriusConnect", {
  getInfo: () => ipcRenderer.invoke("sirius:connect-info"),
  connect: (url: string) => ipcRenderer.invoke("sirius:connect", url),
});
