// Tutorial de primeiro uso: lembramos, neste navegador e por pessoa, qual versão do tutorial ela já viu (ou pulou).
// Subir `FIRST_RUN_VERSION` faz o tutorial aparecer de novo para todo mundo (use só quando os passos mudarem de verdade).

export const FIRST_RUN_VERSION = 1;

const keyComplete = (userId: string) => `discord-lite:first-run-complete:${userId}`;
const keyVersion = (userId: string) => `discord-lite:first-run-version:${userId}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento: o tutorial pode aparecer de novo na próxima visita, sem prejuízo.
  }
}

/** A pessoa já terminou ou pulou esta versão do tutorial? */
export function isFirstRunDone(userId: string): boolean {
  return read(keyComplete(userId)) === "1" && Number(read(keyVersion(userId))) >= FIRST_RUN_VERSION;
}

export function markFirstRunDone(userId: string): void {
  write(keyComplete(userId), "1");
  write(keyVersion(userId), String(FIRST_RUN_VERSION));
}

/** O que um botão de passo pede ao app (quem sabe abrir cada coisa é o AppFrame). */
export type FirstRunAction = "add-group" | "quick-room" | "friends" | "settings";

export interface TutorialStep {
  id: "welcome" | "constellation" | "calls" | "friends" | "profile";
  title: string;
  body: string;
  /** Botões de ação do passo (ajudam a fazer na hora; cada um minimiza o tutorial até a pessoa voltar). */
  actions: { label: string; action: FirstRunAction }[];
  /** Só para quem tem conta (convidado não cria constelação, não tem amigos nem perfil). */
  accountOnly?: boolean;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: "welcome",
    title: "Bem-vindo ao Sirius-call",
    body: "Aqui você fala por voz e vídeo, divide a tela e conversa por texto com a sua turma. Em um minuto você conhece o essencial.",
    actions: [],
  },
  {
    id: "constellation",
    title: "Crie ou entre numa Constelação",
    body: "A Constelação é o grupo da sua turma: tem canais de voz e de texto. Crie a sua e convide os amigos, ou entre na de alguém com um código de convite.",
    actions: [{ label: "Criar ou entrar", action: "add-group" }],
  },
  {
    id: "calls",
    title: "Chamadas de voz e vídeo",
    body: "Clique num canal de voz para entrar. Dentro da chamada dá para ligar a câmera, compartilhar a tela com áudio e mutar. Sem grupo? Use uma sala rápida.",
    actions: [{ label: "Abrir sala rápida", action: "quick-room" }],
  },
  {
    id: "friends",
    title: "Adicione amigos",
    body: "Com amigos você manda mensagem direta, liga e vê quem está online. Procure pelo nome de usuário na tela de Amigos.",
    actions: [{ label: "Abrir Amigos", action: "friends" }],
    accountOnly: true,
  },
  {
    id: "profile",
    title: "Personalize seu perfil",
    body: "Escolha seu boneco ou uma foto, o tema e os sons. Dá para mudar tudo depois em Configurações.",
    actions: [{ label: "Ir para Configurações", action: "settings" }],
    accountOnly: true,
  },
];
