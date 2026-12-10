import type { Response } from "express";

/**
 * Quem está com o app aberto recebe as mensagens novas na hora, por uma conexão SSE (Server-Sent Events):
 * uma resposta HTTP que fica aberta e vai recebendo eventos. O servidor guarda as conexões aqui.
 * Fica na memória: com um único servidor (o nosso caso) basta; se um dia houver vários, trocaria por Redis.
 */
export interface ChatClient {
  subjectId: string;
  res: Pick<Response, "write" | "end">;
}

/** Cada pessoa pode ter algumas abas abertas, mas não infinitas. */
export const MAX_CONNECTIONS_PER_SUBJECT = 5;

export interface ChatHub {
  add(client: ChatClient): () => void;
  /** Envia o evento a quem está em `recipients` (os membros do grupo do canal). */
  publish(recipients: readonly string[], event: string, data: unknown): number;
  /** Quantas conexões abertas (para testes e diagnóstico). */
  size(): number;
  /** Quantas conexões abertas esta pessoa tem (0 = está offline). */
  count(subjectId: string): number;
  /** Fecha as conexões de uma pessoa (por exemplo, quando a sessão acaba). */
  closeAll(): void;
}

export function formatEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function createChatHub(): ChatHub {
  const clients = new Set<ChatClient>();

  function safeWrite(client: ChatClient, text: string): boolean {
    try {
      client.res.write(text);
      return true;
    } catch {
      clients.delete(client);
      return false;
    }
  }

  return {
    add(client) {
      // Passou do limite: fecha a conexão mais antiga dessa pessoa.
      const mine = [...clients].filter((c) => c.subjectId === client.subjectId);
      while (mine.length >= MAX_CONNECTIONS_PER_SUBJECT) {
        const oldest = mine.shift()!;
        clients.delete(oldest);
        try {
          oldest.res.end();
        } catch {
          // Já estava fechada.
        }
      }
      clients.add(client);
      return () => {
        clients.delete(client);
      };
    },

    publish(recipients, event, data) {
      const set = new Set(recipients);
      const text = formatEvent(event, data);
      let sent = 0;
      for (const client of [...clients]) {
        if (set.has(client.subjectId) && safeWrite(client, text)) sent++;
      }
      return sent;
    },

    size: () => clients.size,

    count(subjectId) {
      let n = 0;
      for (const client of clients) if (client.subjectId === subjectId) n++;
      return n;
    },

    closeAll() {
      for (const client of [...clients]) {
        clients.delete(client);
        try {
          client.res.end();
        } catch {
          // Já estava fechada.
        }
      }
    },
  };
}

let shared: ChatHub | null = null;

export function getChatHub(): ChatHub {
  return (shared ??= createChatHub());
}
