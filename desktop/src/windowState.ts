import { app, screen, type BrowserWindow, type Rectangle } from "electron";
import fs from "node:fs";
import path from "node:path";

interface WindowState {
  bounds: Rectangle;
  maximized: boolean;
}

const DEFAULT_SIZE = { width: 1280, height: 800 };

function stateFile(): string {
  return path.join(app.getPath("userData"), "window-state.json");
}

function isVisibleOnSomeDisplay(bounds: Rectangle): boolean {
  return screen.getAllDisplays().some(({ workArea: w }) => {
    return (
      bounds.x < w.x + w.width - 40 &&
      bounds.x + bounds.width > w.x + 40 &&
      bounds.y >= w.y - 10 &&
      bounds.y < w.y + w.height - 40
    );
  });
}

/** Lê o tamanho e a posição da última vez. Se o monitor sumiu, volta ao padrão centralizado. */
export function loadWindowState(): { bounds: Partial<Rectangle> & { width: number; height: number }; maximized: boolean } {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as Partial<WindowState>;
    const b = raw.bounds;
    if (
      b &&
      [b.x, b.y, b.width, b.height].every((n) => typeof n === "number" && Number.isFinite(n)) &&
      b.width >= 640 &&
      b.height >= 480 &&
      isVisibleOnSomeDisplay(b)
    ) {
      return { bounds: b, maximized: raw.maximized === true };
    }
  } catch {
    // Primeira execução ou arquivo ilegível: usa o padrão.
  }
  return { bounds: { ...DEFAULT_SIZE }, maximized: false };
}

/** Grava o estado da janela quando ela é movida, redimensionada ou fechada. */
export function trackWindowState(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | null = null;

  function save() {
    if (win.isDestroyed()) return;
    const state: WindowState = {
      // Maximizada/minimizada: guarda o tamanho "normal" para restaurar depois
      bounds: win.getNormalBounds(),
      maximized: win.isMaximized(),
    };
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(state));
    } catch {
      // Não é crítico.
    }
  }

  function saveSoon() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, 400);
  }

  win.on("resize", saveSoon);
  win.on("move", saveSoon);
  win.on("close", save);
}
