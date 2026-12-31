import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import AuthProvider from "./components/AuthProvider";
import SettingsProvider from "./components/SettingsProvider";
import ThemeBackdrop from "./components/ThemeBackdrop";
import { clearLegacyAccessCode } from "./lib/auth/storage";
import { initA11y } from "./lib/a11y";
import { initDensity } from "./lib/density";
import { capturePendingInviteFromUrl } from "./lib/invites/pending";
import { listenForInstallPrompt } from "./lib/pwa/install";
import { registerServiceWorker } from "./lib/pwa/register";
import "./styles/themes.css";
import "./styles/index.css";

// Densidade das mensagens do chat (confortável ou compacta), antes do primeiro desenho.
initDensity();
// Acessibilidade (alto contraste, texto fácil de ler, tamanho do texto), também antes do primeiro desenho.
initA11y();
// O código de cadastro não existe mais: apaga o que a versão antiga deixou guardado neste navegador.
clearLegacyAccessCode();
// Se o site foi aberto por um link de convite (?convite=...), guarda o código antes de qualquer outra coisa.
capturePendingInviteFromUrl();
// Guarda cedo o aviso de "dá para instalar" do navegador (ele não se repete) e registra o service worker que torna o site instalável.
listenForInstallPrompt();
registerServiceWorker();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SettingsProvider>
      <ThemeBackdrop />
      <AuthProvider>
        <App />
      </AuthProvider>
    </SettingsProvider>
  </React.StrictMode>
);
