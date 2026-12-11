import { app, BrowserWindow, shell, type WebContents } from "electron";
import fs from "node:fs";
import path from "node:path";
import { registerCapture } from "./capture";
import {
  normalizeServerUrl,
  readAvoidCaptureBorder,
  readDefaultServerUrl,
  readServerUrl,
  saveAvoidCaptureBorder,
} from "./config";
import { registerConnect } from "./connect";
import { buildMenu } from "./menu";
import { registerPermissions } from "./permissions";
import { getConnectPageUrl, isAppUrl, isConnectPageUrl, setTrustedOrigin } from "./trust";
import { loadWindowState, trackWindowState } from "./windowState";

const isDev = process.argv.includes("--dev");
/** Em `--dev` o app abre o site do Vite (npm run dev na raiz do projeto). */
const DEV_ORIGIN = "http://localhost:5173";
const BACKGROUND = "#09090b";

let mainWindow: BrowserWindow | null = null;
let serverOrigin: string | null = null;

/**
 * Captura de janela no Windows.
 *
 * Por padrão o Chromium captura janelas com o Windows Graphics Capture (WGC), e o Windows desenha
 * uma borda amarela em volta da janela capturada. Desligar `AllowWgcWindowCapturer` faz o Chromium
 * usar o capturador clássico, sem borda. Contrapartidas do modo clássico: janelas de alguns apps
 * acelerados por GPU/UWP podem sair pretas, e a janela precisa estar visível (não minimizada).
 * Se isso incomodar, desmarque a opção no menu (Alt → Sirius-call). Capturar a tela inteira não
 * muda. Esta flag precisa ser definida ANTES do app ficar pronto, e `disable-features` só pode
 * aparecer uma vez (a última vence), por isso tudo vai numa lista só.
 */
const avoidCaptureBorder = process.platform === "win32" && readAvoidCaptureBorder();
const disabledFeatures: string[] = [];
if (avoidCaptureBorder) disabledFeatures.push("AllowWgcWindowCapturer");

/**
 * Jogando em tela cheia por cima do Sirius-call, o Windows considera a janela "coberta" e o Chromium passa a
 * economizar nela: timers lentos, renderização e codificação de vídeo em segundo plano com prioridade baixa. Isso derruba o FPS
 * da transmissão justamente quando o jogo está na frente. Os três ajustes abaixo mantêm a janela em prioridade normal
 * (o mesmo que apps de chamada fazem). Custo: a janela escondida não economiza bateria. `backgroundThrottling: false`
 * (na janela) já cobria os timers; aqui cobrimos a detecção de janela coberta e o processo de renderização.
 * Só o app desktop é afetado, nunca o navegador.
 */
if (process.platform === "win32") disabledFeatures.push("CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");

if (disabledFeatures.length > 0) app.commandLine.appendSwitch("disable-features", disabledFeatures.join(","));

/** Links externos abrem no navegador do sistema, e só http/https (nunca file:, ms-*: etc.). */
function openExternal(url: string): void {
  try {
    const { protocol } = new URL(url);
    if (protocol === "https:" || protocol === "http:") void shell.openExternal(url);
  } catch {
    // URL inválida: ignora.
  }
}

/** A janela só navega dentro do servidor configurado; o resto vai para o navegador do sistema. */
function guardNavigation(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });

  contents.on("will-navigate", (event) => {
    if (isAppUrl(event.url) || isConnectPageUrl(event.url)) return;
    event.preventDefault();
    openExternal(event.url);
  });
}

/** Qual servidor abrir: variável de ambiente, escolha salva ou o padrão do instalador. */
function resolveServerOrigin(): string | null {
  if (isDev) return DEV_ORIGIN;
  const fromEnv = process.env.SIRIUS_URL ? normalizeServerUrl(process.env.SIRIUS_URL) : null;
  return fromEnv ?? readServerUrl() ?? readDefaultServerUrl();
}

/** Mostra a tela local "conectar", opcionalmente com um aviso (ex.: servidor fora do ar). */
function showConnectPage(error?: string): void {
  if (!mainWindow) return;
  const query = error ? `?${new URLSearchParams({ error }).toString()}` : "";
  void mainWindow.loadURL(getConnectPageUrl() + query);
}

function openServer(origin: string): void {
  serverOrigin = origin;
  setTrustedOrigin(origin);
  void mainWindow?.loadURL(origin);
}

function createWindow(): void {
  const state = loadWindowState();
  const iconPath = path.join(__dirname, "..", "build", "icon.png");

  const win = new BrowserWindow({
    ...state.bounds,
    minWidth: 800,
    minHeight: 560,
    title: "Sirius-call",
    backgroundColor: BACKGROUND,
    show: false, // evita o flash branco: aparece quando a primeira tela está pronta
    autoHideMenuBar: true,
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // Numa chamada, a janela minimizada ou coberta não pode ter timers e áudio "freados".
      backgroundThrottling: false,
    },
  });
  mainWindow = win;

  if (state.maximized) win.maximize();
  trackWindowState(win);
  guardNavigation(win.webContents);

  win.once("ready-to-show", () => win.show());
  win.on("closed", () => {
    mainWindow = null;
  });

  // O servidor está fora do ar, sem internet ou com certificado ruim: volta à tela de conectar.
  win.webContents.on("did-fail-load", (_event, errorCode, _description, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 /* navegação cancelada */ || isConnectPageUrl(validatedURL)) return;
    showConnectPage(`Não consegui abrir ${serverOrigin ?? validatedURL}. Confira a internet e o endereço.`);
  });

  const origin = resolveServerOrigin();
  if (origin) {
    openServer(origin);
  } else {
    showConnectPage();
  }
}

if (!app.requestSingleInstanceLock()) {
  // Já existe um Sirius-call aberto: este processo só serve para trazê-lo à frente.
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    app.setAppUserModelId("app.siriuscall.desktop");

    registerPermissions();
    registerCapture(() => mainWindow);
    registerConnect(openServer);
    buildMenu({
      getWindow: () => mainWindow,
      changeServer: () => showConnectPage(),
      isDev,
      captureBorder:
        process.platform === "win32"
          ? {
              avoid: avoidCaptureBorder,
              // A flag só vale na inicialização: salva a escolha e reinicia o app.
              onToggle: (avoid) => {
                saveAvoidCaptureBorder(avoid);
                app.relaunch();
                app.exit(0);
              },
            }
          : undefined,
    });

    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
