// Leitor de Server-Sent Events: recebe pedaços de texto da conexão e entrega os eventos completos.
// Formato: linhas "campo: valor"; um evento termina numa linha em branco; linhas que começam com ":" são comentários.

export interface SseEvent {
  event: string;
  data: string;
}

export function createSseParser(onEvent: (event: SseEvent) => void): (chunk: string) => void {
  let buffer = "";
  let event = "message";
  let data: string[] = [];

  function line(text: string): void {
    if (text === "") {
      if (data.length > 0) onEvent({ event, data: data.join("\n") });
      event = "message";
      data = [];
      return;
    }
    if (text.startsWith(":")) return; // comentário (o "ping" do servidor)
    const colon = text.indexOf(":");
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? "" : text.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
    // "retry" e "id" não são usados.
  }

  return (chunk) => {
    buffer += chunk;
    let index: number;
    // Aceita \n, \r\n e \r como fim de linha.
    while ((index = buffer.search(/\r\n|\n|\r/)) !== -1) {
      const end = buffer[index] === "\r" && buffer[index + 1] === "\n" ? index + 2 : index + 1;
      // Um "\r" no fim do pedaço pode ser o começo de "\r\n": espera o próximo pedaço.
      if (buffer[index] === "\r" && index + 1 === buffer.length) return;
      line(buffer.slice(0, index));
      buffer = buffer.slice(end);
    }
  };
}
