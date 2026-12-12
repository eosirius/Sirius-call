// Os emojis do seletor, por categoria. Cada item é "emoji palavras de busca" (em português). Nada de imagem: são os
// emojis do próprio sistema, então o texto da mensagem continua sendo só texto.

export interface EmojiCategory {
  id: string;
  /** Um emoji que representa a categoria na barra de abas. */
  icon: string;
  name: string;
  items: string[];
}

export interface EmojiEntry {
  emoji: string;
  /** Palavras de busca, em minúsculas e sem acento. */
  keywords: string;
}

const CATEGORIES_RAW: { id: string; icon: string; name: string; raw: string }[] = [
  {
    id: "carinhas", icon: "😀", name: "Carinhas",
    raw: "😀 feliz sorriso;😃 alegre sorriso;😄 sorrindo feliz;😁 sorriso dentes;😆 rindo;😅 suor alivio;😂 chorando de rir haha;🤣 gargalhada rolando;🥲 sorriso lagrima;☺️ fofo sorriso;😊 corado feliz;😇 anjo santo;🙂 leve sorriso;🙃 de cabeca para baixo;😉 piscadinha;😌 aliviado;😍 apaixonado olhos coracao;🥰 amando coracoes;😘 beijo;😗 beijinho;😙 beijinho;😚 beijo olhos fechados;😋 delicia gostoso;😛 lingua;😝 lingua olhos fechados;😜 lingua piscando;🤪 maluco doido;🤨 desconfiado sobrancelha;🧐 monoculo curioso;🤓 nerd;😎 oculos legal;🥸 disfarce;🤩 deslumbrado estrelas;🥳 festa comemorando;😏 convencido;😒 desanimado;😞 triste;😔 pensativo triste;😟 preocupado;😕 confuso;🙁 chateado;☹️ carrancudo;😣 persistente;😖 frustrado;😫 cansado;😩 exausto;🥺 pedindo suplicando;😢 chorando;😭 chorando muito;😤 irritado bufando;😠 bravo;😡 furioso raiva;🤬 xingando;🤯 mente explodindo;😳 envergonhado;🥵 calor quente;🥶 frio congelando;😱 grito susto;😨 medo;😰 ansioso suor;😥 aliviado triste;😓 suor frio;🫣 espiando;🤗 abraco;🫡 continencia;🤔 pensando;🫢 surpreso boca;🤭 risadinha;🤫 silencio shh;🤥 mentiroso;😶 sem boca;😐 neutro;😑 sem expressao;😬 constrangido;🙄 revirando olhos;😯 surpreso;😦 espantado;😧 angustiado;😮 boca aberta;😲 chocado;🥱 bocejo sono;😴 dormindo sono;🤤 babando;😪 sonolento;😵 tonto;🤐 boca fechada ziper;🥴 zonzo;🤢 enjoado;🤮 vomitando;🤧 espirro;😷 mascara;🤒 febre doente;🤕 machucado;🤑 dinheiro;🤠 cowboy;😈 diabinho;👿 demonio bravo;👹 ogro;👺 duende;🤡 palhaco;💩 coco;👻 fantasma;💀 caveira;☠️ caveira ossos;👽 alien;👾 alien jogo;🤖 robo",
  },
  {
    id: "gestos", icon: "👍", name: "Gestos",
    raw: "👋 tchau oi aceno;🤚 mao levantada;🖐️ mao aberta;✋ pare mao;🖖 vulcano;👌 ok perfeito;🤌 italiano;🤏 pouquinho;✌️ paz vitoria;🤞 dedos cruzados;🤟 te amo;🤘 rock;🤙 me liga;👈 esquerda;👉 direita;👆 cima;👇 baixo;☝️ dedo cima;👍 joinha curtir;👎 nao curti;✊ punho;👊 soco;🤛 punho esquerda;🤜 punho direita;👏 palmas aplausos;🙌 maos para cima comemorar;👐 maos abertas;🤲 maos juntas;🤝 aperto de mao acordo;🙏 por favor obrigado rezando;✍️ escrevendo;💪 forte musculo;🦾 braco robo;🧠 cerebro;👀 olhos olhando;👁️ olho;👅 lingua;👄 boca",
  },
  {
    id: "coracoes", icon: "❤️", name: "Corações",
    raw: "❤️ coracao amor vermelho;🧡 coracao laranja;💛 coracao amarelo;💚 coracao verde;💙 coracao azul;💜 coracao roxo;🖤 coracao preto;🤍 coracao branco;🤎 coracao marrom;💔 coracao partido;❣️ exclamacao coracao;💕 dois coracoes;💞 coracoes girando;💓 coracao batendo;💗 coracao crescendo;💖 coracao brilhante;💘 coracao flecha;💝 coracao presente;💟 coracao enfeite;♥️ copas;💌 carta de amor;💋 beijo marca;💯 cem pontos;💢 raiva;💥 explosao;💫 tontura estrela;💦 gotas suor;💨 correndo vento;💤 sono zzz;✨ brilho magia;⭐ estrela;🌟 estrela brilhante",
  },
  {
    id: "natureza", icon: "🐶", name: "Natureza",
    raw: "🐶 cachorro;🐱 gato;🐭 rato;🐹 hamster;🐰 coelho;🦊 raposa;🐻 urso;🐼 panda;🐨 coala;🐯 tigre;🦁 leao;🐮 vaca;🐷 porco;🐸 sapo;🐵 macaco;🙈 macaco nao vejo;🙉 macaco nao ouco;🙊 macaco nao falo;🐔 galinha;🐧 pinguim;🐦 passaro;🦆 pato;🦅 aguia;🦉 coruja;🦇 morcego;🐺 lobo;🐗 javali;🐴 cavalo;🦄 unicornio;🐝 abelha;🐛 lagarta;🦋 borboleta;🐌 caracol;🐞 joaninha;🐢 tartaruga;🐍 cobra;🦖 dinossauro;🐙 polvo;🦀 caranguejo;🐠 peixe;🐬 golfinho;🐳 baleia;🦈 tubarao;🌸 flor cerejeira;🌹 rosa;🌻 girassol;🌼 margarida;🌲 pinheiro arvore;🌴 palmeira;🌵 cacto;🍀 trevo sorte;🍁 folha outono;🌈 arco iris;☀️ sol;🌙 lua;☁️ nuvem;⚡ raio energia;🔥 fogo;❄️ neve gelo;💧 gota agua;🌊 onda mar",
  },
  {
    id: "comida", icon: "🍕", name: "Comida",
    raw: "🍎 maca;🍌 banana;🍉 melancia;🍇 uva;🍓 morango;🍒 cereja;🍑 pessego;🥭 manga;🍍 abacaxi;🥥 coco;🥑 abacate;🍅 tomate;🥕 cenoura;🌽 milho;🥔 batata;🍞 pao;🧀 queijo;🍗 frango coxa;🍖 carne;🍔 hamburguer;🍟 batata frita;🍕 pizza;🌭 cachorro quente;🌮 taco;🌯 burrito;🍣 sushi;🍜 macarrao lamen;🍝 espaguete;🍰 bolo fatia;🎂 bolo aniversario;🍦 sorvete;🍩 rosquinha donut;🍪 biscoito;🍫 chocolate;🍬 bala doce;🍿 pipoca;☕ cafe;🍵 cha;🥤 refrigerante copo;🍺 cerveja;🍻 brinde cerveja;🥂 brinde taca;🍷 vinho;🍹 drink",
  },
  {
    id: "atividades", icon: "🎮", name: "Jogos e festa",
    raw: "⚽ futebol bola;🏀 basquete;🏈 futebol americano;⚾ beisebol;🎾 tenis;🏐 volei;🎱 sinuca bilhar;🏓 ping pong;🥊 luva boxe;🎮 video game controle;🕹️ joystick;🎲 dado;♟️ xadrez;🎯 alvo;🎳 boliche;🎰 caca niquel;🎧 fone musica;🎤 microfone;🎸 guitarra;🥁 bateria;🎹 teclado piano;🎺 trompete;🎬 cinema claquete;🎨 arte pintura;🏆 trofeu campeao;🥇 medalha ouro primeiro;🥈 medalha prata;🥉 medalha bronze;🏅 medalha;🎉 festa confete;🎊 bola confete;🎁 presente;🎈 balao",
  },
  {
    id: "espaco", icon: "🚀", name: "Espaço",
    raw: "🚀 foguete;🛸 disco voador ovni;🌌 via lactea galaxia;🌠 estrela cadente;🪐 planeta saturno;🌍 terra africa europa;🌎 terra americas;🌏 terra asia;🌑 lua nova;🌕 lua cheia;🌞 sol rosto;☄️ cometa;🛰️ satelite;🔭 telescopio;🧑‍🚀 astronauta;🚗 carro;✈️ aviao;🚁 helicoptero;⛵ barco veleiro;🏠 casa",
  },
  {
    id: "objetos", icon: "💡", name: "Objetos",
    raw: "📱 celular;💻 notebook computador;🖥️ monitor;⌨️ teclado;🖱️ mouse;📷 camera foto;📹 video camera;📺 tv;🔊 som alto;🔇 mudo;🔔 sino;📣 megafone;💡 ideia lampada;🔋 bateria;🔌 tomada;💾 disquete salvar;📁 pasta;📌 alfinete;📎 clipe;✏️ lapis;📝 anotacao;📚 livros;🔑 chave;🔒 cadeado fechado;🔓 cadeado aberto;⚙️ engrenagem config;🔧 chave inglesa;🔨 martelo;💎 diamante;💰 dinheiro saco;🪙 moeda;⏰ despertador;⌛ ampulheta",
  },
  {
    id: "simbolos", icon: "✅", name: "Símbolos",
    raw: "✅ certo feito;❌ errado;❓ pergunta;❗ exclamacao;‼️ duas exclamacoes;⚠️ atencao aviso;🚫 proibido;➕ mais;➖ menos;✔️ check;➡️ direita seta;⬅️ esquerda seta;⬆️ cima seta;⬇️ baixo seta;🔴 bolinha vermelha;🟠 bolinha laranja;🟡 bolinha amarela;🟢 bolinha verde;🔵 bolinha azul;🟣 bolinha roxa;⚫ bolinha preta;⚪ bolinha branca;🔺 triangulo cima;🔻 triangulo baixo;🔝 topo;🆗 ok;🆒 legal cool;🆕 novo;🆓 gratis;ℹ️ informacao;♻️ reciclar;🏳️ bandeira branca;🏴 bandeira preta;🏁 bandeira chegada;🚩 bandeira vermelha",
  },
];

/** Tira acento e põe em minúsculas, para a busca ignorar os dois. */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function parse(raw: string): EmojiEntry[] {
  return raw.split(";").map((item) => {
    const space = item.indexOf(" ");
    return { emoji: item.slice(0, space), keywords: normalize(item.slice(space + 1)) };
  });
}

export const EMOJI_CATEGORIES: (EmojiCategory & { entries: EmojiEntry[] })[] = CATEGORIES_RAW.map((c) => {
  const entries = parse(c.raw);
  return { id: c.id, icon: c.icon, name: c.name, items: entries.map((e) => e.emoji), entries };
});

const ALL = EMOJI_CATEGORIES.flatMap((c) => c.entries);

/** Busca por palavras (em qualquer ordem). Devolve até `limit` emojis. */
export function searchEmojis(query: string, limit = 120): string[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return ALL.filter((e) => words.every((w) => e.keywords.includes(w))).slice(0, limit).map((e) => e.emoji);
}

// ---- Recentes (salvos no navegador) -------------------------------------------------------------------

const RECENT_KEY = "discord-lite:emoji-recent";
const RECENT_MAX = 24;

export function loadRecentEmojis(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberEmoji(emoji: string): string[] {
  const next = [emoji, ...loadRecentEmojis().filter((e) => e !== emoji)].slice(0, RECENT_MAX);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Só uma comodidade: sem armazenamento, os recentes não ficam guardados.
  }
  return next;
}
