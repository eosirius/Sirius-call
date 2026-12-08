// O que lembramos no navegador: o token da sessão (para não pedir login a cada visita)
// e o último código de cadastro digitado (só para preencher o campo).

const TOKEN_KEY = "discord-lite:auth-token";
const CODE_KEY = "discord-lite:access-code";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento disponível: a pessoa só precisará entrar de novo na próxima visita.
  }
}

export const loadAuthToken = (): string | null => read(TOKEN_KEY);
export const saveAuthToken = (token: string): void => write(TOKEN_KEY, token);
export const clearAuthToken = (): void => write(TOKEN_KEY, null);

export const loadAccessCode = (): string => read(CODE_KEY) ?? "";
export const saveAccessCode = (code: string): void => write(CODE_KEY, code.trim() || null);
