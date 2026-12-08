import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from "electron";

interface MenuActions {
  getWindow: () => BrowserWindow | null;
  changeServer: () => void;
  isDev: boolean;
  /** Só no Windows: opção de evitar a borda amarela ao compartilhar janela. */
  captureBorder?: { avoid: boolean; onToggle: (avoid: boolean) => void };
}

/** Menu do app (no Windows/Linux fica escondido; aparece com Alt). */
export function buildMenu({ getWindow, changeServer, isDev, captureBorder }: MenuActions): void {
  const devItems: MenuItemConstructorOptions[] = isDev
    ? [
        { type: "separator" },
        { label: "Ferramentas de desenvolvedor", accelerator: "F12", click: () => getWindow()?.webContents.toggleDevTools() },
      ]
    : [];

  const borderItems: MenuItemConstructorOptions[] = [];
  if (captureBorder) {
    const { avoid, onToggle } = captureBorder;
    borderItems.push({
      label: "Sem borda amarela ao compartilhar janela (reinicia o app)",
      type: "checkbox",
      checked: avoid,
      click: (item) => onToggle(item.checked),
    });
  }

  const appItems: MenuItemConstructorOptions[] = [
    { label: "Trocar servidor…", click: changeServer },
    ...borderItems,
    { type: "separator" },
    { role: "quit", label: "Sair" },
  ];

  const template: MenuItemConstructorOptions[] = [
    { label: "Sirius-call", submenu: appItems },
    {
      label: "Editar",
      submenu: [
        { role: "undo", label: "Desfazer" },
        { role: "redo", label: "Refazer" },
        { type: "separator" },
        { role: "cut", label: "Recortar" },
        { role: "copy", label: "Copiar" },
        { role: "paste", label: "Colar" },
        { role: "selectAll", label: "Selecionar tudo" },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { role: "reload", label: "Recarregar" },
        { role: "togglefullscreen", label: "Tela cheia" },
        { type: "separator" },
        { role: "zoomIn", label: "Aumentar zoom" },
        { role: "zoomOut", label: "Diminuir zoom" },
        { role: "resetZoom", label: "Zoom padrão" },
        ...devItems,
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
