// Animações de entrada e de saída da interface (janelas, menus, painéis, telas), no estilo do Riot Client: tudo aparece com
// um fade curto e um deslocamento ou zoom suave, e sai do mesmo jeito. As animações em si são CSS (`.ui-*` em styles/index.css,
// só transform e opacity); aqui ficam as regras de quando elas valem e o tempo de saída.
// Valem as mesmas regras de movimento do resto do app: ficam paradas no modo desempenho (durante a transmissão de tela) e
// quando o sistema pede menos movimento, a não ser que a pessoa tenha ligado "Animar mesmo com o sistema pedindo menos movimento".

/** Quanto tempo uma janela ou menu leva para sair (ms). Tem que ser igual ao da saída em CSS (`--ui-exit`). */
export const EXIT_MS = 160;

/** Tempo máximo que o app pode ficar esmaecido por `fadeOutApp` se a tela nova não limpar (ms). */
export const LEAVING_SAFETY_MS = 900;

/** As animações de interface estão valendo agora? (false = tudo entra e sai na hora, sem esperar a saída terminar.) */
export function uiMotionEnabled(): boolean {
  if (typeof document === "undefined") return false;
  const dataset = document.documentElement.dataset;
  if (dataset.perf === "sharing") return false;
  if (dataset.motionForce === "on") return true;
  return !(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

/**
 * Esmaece o app inteiro (sair da conta, sair da chamada) antes de trocar de tela, como o Riot Client escurece antes do login.
 * Resolve quando acaba. A tela nova começa com `.ui-page` (fade de entrada); `clearLeaving` devolve a opacidade ao normal.
 */
export function fadeOutApp(ms = 200): Promise<void> {
  if (!uiMotionEnabled()) return Promise.resolve();
  document.documentElement.classList.add("ui-leaving");
  // Rede de segurança: se a tela nova não chegar a limpar isto, o app não fica invisível (curta: 4 s de janela preta é bug).
  window.setTimeout(clearLeaving, LEAVING_SAFETY_MS);
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Tira o esmaecimento de `fadeOutApp` (a tela nova já está montada e faz o próprio fade de entrada). */
export function clearLeaving(): void {
  if (typeof document !== "undefined") document.documentElement.classList.remove("ui-leaving");
}

// Trocar de sala sem passar pelo lobby recria a tela inteira (a conexão nasce do zero). O fade de entrada `.ui-page` começa
// invisível (`backwards`): se ele demora a andar, a janela fica preta e "viva" por segundos. Na troca não há o que esmaecer,
// então a tela nova entra direto: quem troca marca aqui e o `AppFrame` que nasce em seguida consome a marca.
let roomSwitchPending = false;

/** Avisa que a próxima tela montada vem de uma troca de sala (sem fade de entrada) e tira qualquer esmaecimento que sobrou. */
export function markRoomSwitch(): void {
  roomSwitchPending = true;
  clearLeaving();
}

/** Lê e apaga a marca de troca de sala. true = esta tela entra sem fade. */
export function takeRoomSwitch(): boolean {
  const pending = roomSwitchPending;
  roomSwitchPending = false;
  return pending;
}
