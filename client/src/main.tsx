import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import AuthProvider from "./components/AuthProvider";
import SettingsProvider from "./components/SettingsProvider";
import ThemeBackdrop from "./components/ThemeBackdrop";
import { capturePendingInviteFromUrl } from "./lib/invites/pending";
import { listenForInstallPrompt } from "./lib/pwa/install";
import { registerServiceWorker } from "./lib/pwa/register";
import "./styles/themes.css";
import "./styles/index.css";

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
