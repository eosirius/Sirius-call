/** O que há de novo: a lista que a janela "Novidades" mostra. Para anunciar algo, acrescente uma entrada NOVA no começo (id = data) e deixe as antigas. */

export interface WhatsNewGroup {
  title: string;
  items: string[];
}

export interface WhatsNewEntry {
  /** Muda a cada entrada nova; é o que lembramos que a pessoa já viu. */
  id: string;
  title: string;
  groups: WhatsNewGroup[];
}

export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: "2026-12-31",
    title: "Novidades de 31 de dezembro",
    groups: [
      {
        title: "No celular",
        items: [
          "O celular ficou igual ao Discord mobile: as constelações, as salas de voz e os canais de texto ficam numa gaveta que abre pelo botão ☰ ou deslizando da borda esquerda da tela.",
          "Numa chamada, abrir um chat de texto no celular mostra só o texto em tela cheia; a chamada continua e o botão \"Voltar à chamada\" traz a sala de volta.",
        ],
      },
      {
        title: "No chat",
        items: [
          "Em Configurações → Temas dá para escolher Ctrl+Enter para enviar (o Enter só quebra a linha).",
          "Ctrl+B, Ctrl+I e Ctrl+Shift+X deixam o texto selecionado em negrito, itálico ou riscado.",
          "No celular, arraste uma mensagem para a esquerda para responder.",
          "Mensagens muito compridas aparecem recolhidas, com \"Mostrar mais\".",
          "O seletor de figurinhas tem uma aba Recentes.",
          "Ctrl+K → \"Baixar a conversa deste canal\" salva as mensagens carregadas num arquivo .txt.",
          "O botão @ do chat ganha uma bolinha quando alguém cita você.",
          "Formatação: **negrito**, *itálico*, ~~riscado~~ e ||spoiler||; linhas começando com \"> \" viram citação.",
          "Com o campo vazio, a seta ↑ edita a sua última mensagem.",
          "Comandos novos: /times, /ordem, /quem e /aniversarios.",
          "Rascunhos por canal, mensagens salvas, link para uma mensagem e uma linha com o nome do dia.",
          "Na busca (Ctrl+K): filtros como tem:link, tem:codigo e tem:fixada.",
          "Foto ampliada: ← e → passam para a foto anterior e a próxima do chat, e dá para baixar.",
          "Passe o mouse numa reação para ver quem reagiu.",
          "No menu do botão direito da mensagem: \"Lembrar-me disto…\" (1 hora, 3 horas ou amanhã às 9h).",
          "Digite :pizza (ou :coracao, :feliz...) no chat para escolher um emoji sem abrir o seletor.",
          "Botão @ no chat: as mensagens que citam você, todas num lugar só.",
          "Botão direito numa mensagem abre um menu com responder, copiar, fixar, salvar e mais.",
        ],
      },
      {
        title: "Nas chamadas",
        items: [
          "Se o app for atualizado enquanto você está com ele aberto, aparece um aviso para recarregar (nunca recarrega sozinho).",
          "Durante a chamada, a aba do navegador mostra \"Em chamada\".",
          "Enquanto você transmite a tela, os sons de aviso esperam (dá para mudar em Compartilhamento de tela).",
          "Apertar para falar: escolha uma tecla e o microfone só abre enquanto você a segura.",
          "Barras de qualidade da conexão, aviso de reconexão e tela que não apaga durante a chamada.",
          "Entrar com o microfone desligado, teste de microfone e câmera nas configurações e os sons tocados por último no soundboard.",
          "Chamar alguém para a chamada pelo cartão do membro.",
          "Ao sair, um aviso diz quanto tempo você ficou na chamada.",
          "Fechar a aba no meio da chamada pede confirmação (dá para desligar nas configurações).",
        ],
      },
      {
        title: "No seu perfil e nas constelações",
        items: [
          "Aniversário: só dia e mês. No dia aparece um 🎂 ao lado do nome.",
          "Sobre mim, status personalizado, horário silencioso e ausente automático.",
          "Reordene as constelações e os canais, use categorias, silencie um canal e baixe os seus dados.",
        ],
      },
      {
        title: "Atalhos",
        items: [
          "O Ctrl+K mostra primeiro o que você usou por último e troca o seu status (Não perturbar por 1 hora, invisível...).",
          "Ctrl+K também abre Conta, Sons, Coleção, Aplicativo e Transmissão de tela.","Alt+↑ / Alt+↓ trocam de canal (com Shift, só os que têm mensagens novas).", "As mensagens não lidas aparecem no título da aba.", "Shift+Esc marca tudo como lido.", "Ctrl+Shift+F busca só no canal que está aberto."],
      },
    ],
  },
];

/** A entrada mais nova (a que decide se a pessoa precisa ver a janela). */
export const LATEST_WHATS_NEW: WhatsNewEntry = WHATS_NEW[0];
