// Texto "dobrado" para a busca: minúsculas e sem acentos, para "açao" achar "Ação". Serve ao arquivo de mensagens, ao Postgres e aos nomes.

/** Letras acentuadas que o Postgres `translate` troca (a mesma conta que `foldText` faz com NFD), na mesma ordem. */
export const PG_FROM = "áàâãäéèêëíìîïóòôõöúùûüçñ";
export const PG_TO = "aaaaaeeeeiiiiooooouuuucn";

export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}

/** Escapa `%`, `_` e `\` para usar o texto dentro de um LIKE. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}

/** O que a pessoa digitou, limpo: sem espaços repetidos, no máximo 64 caracteres. null se ficou curto demais (menos de 2). */
export function parseQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.replace(/\s+/g, " ").trim().slice(0, 64);
  return clean.length >= 2 ? clean : null;
}

/** Um trecho do texto em volta da primeira ocorrência de `needle` (já dobrado), com reticências quando corta. */
export function snippetAround(body: string, needle: string, radius = 70): string {
  const flat = body.replace(/\s+/g, " ").trim();
  // O texto dobrado tem o mesmo tamanho do original quando não há caracteres que se desfazem; senão, cai para o começo.
  const folded = foldText(flat);
  const at = folded.length === flat.length ? folded.indexOf(needle) : -1;
  if (at < 0) return flat.length > radius * 2 ? `${flat.slice(0, radius * 2)}…` : flat;
  const start = Math.max(0, at - radius);
  const end = Math.min(flat.length, at + needle.length + radius);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}

/** Os filtros que a pessoa pode escrever na busca: `de:nome`, `em:canal`, `depois:2026-12-01`, `antes:2026-12-25`, `tem:link|codigo|fixada` (aspas para nomes com espaço). */
export interface SearchFilters {
  /** Parte do nome de quem escreveu (já dobrada). */
  from: string | null;
  /** Parte do nome do canal ou da conversa (já dobrada). */
  channel: string | null;
  /** Só depois do FIM deste dia (ms; dia no horário de Brasília). */
  after: number | null;
  /** Só antes do COMEÇO deste dia (ms; dia no horário de Brasília). */
  before: number | null;
  /** `tem:link`, `tem:codigo`, `tem:fixada`: a mensagem precisa ter TUDO que foi pedido (vazio = sem exigência). */
  has: HasFilter[];
}

export type HasFilter = "link" | "code" | "pinned";

const HAS_NAMES: Record<string, HasFilter> = { link: "link", links: "link", url: "link", codigo: "code", code: "code", fixada: "pinned", fixado: "pinned", pinned: "pinned", pin: "pinned" };

/** A mensagem (texto e marca de fixada) cumpre todos os `tem:` pedidos? Link = http(s):// no texto; código = crase ou bloco. */
export function matchesHas(has: readonly HasFilter[], body: string, pinned: boolean): boolean {
  return has.every((kind) => (kind === "link" ? /https?:\/\//i.test(body) : kind === "code" ? body.includes("`") : pinned));
}

export interface ParsedSearch {
  /** O texto que sobrou, já limpo (pode ser vazio se só há filtros). */
  text: string;
  filters: SearchFilters;
  /** Há pelo menos um filtro válido. */
  filtered: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;
// "de:ana", 'de:"Ana Maria"', e os apelidos em inglês (from, in, after, before). O que vem antes precisa ser início ou espaço.
const FILTER = /(^|\s)(de|from|em|in|depois|after|antes|before|tem|has):(?:"([^"]{1,40})"|(\S{1,40}))/giu;

/** Começo do dia "AAAA-MM-DD" em Brasília (UTC-3), em ms; null se a data não existe (ex.: 2026-02-31). */
export function brtDayStart(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d);
  const back = new Date(utc);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return utc + BRT_OFFSET_MS;
}

/**
 * Separa os filtros do texto. Um filtro repetido vale o último; data inválida ou filtro sem valor ficam no texto (nada some
 * em silêncio). Mensagens: texto curto demais (menos de 2 letras) só vale se houver filtro.
 */
export function parseSearch(raw: unknown): ParsedSearch | null {
  if (typeof raw !== "string") return null;
  const input = raw.replace(/\s+/g, " ").trim().slice(0, 200);
  const filters: SearchFilters = { from: null, channel: null, after: null, before: null, has: [] };
  let filtered = false;
  const text = input
    .replace(FILTER, (whole, lead: string, key: string, quoted: string | undefined, bare: string | undefined) => {
      const value = (quoted ?? bare ?? "").trim();
      if (!value) return whole;
      switch (key.toLowerCase()) {
        case "de":
        case "from":
          filters.from = foldText(value);
          break;
        case "em":
        case "in":
          filters.channel = foldText(value.replace(/^#/, ""));
          break;
        case "depois":
        case "after": {
          const day = brtDayStart(value);
          if (day === null) return whole;
          filters.after = day + DAY_MS;
          break;
        }
        case "tem":
        case "has": {
          const kind = HAS_NAMES[foldText(value)];
          if (!kind) return whole;
          if (!filters.has.includes(kind)) filters.has.push(kind);
          break;
        }
        default: {
          const day = brtDayStart(value);
          if (day === null) return whole;
          filters.before = day;
        }
      }
      filtered = true;
      return lead;
    })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
  if (filtered) return { text, filters, filtered };
  return text.length >= 2 ? { text, filters, filtered: false } : null;
}
