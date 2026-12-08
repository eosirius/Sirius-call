import { useEffect, useState } from "react";
import Logo from "../components/Logo";
import GuestForm from "../components/auth/GuestForm";
import InviteBanner, { type InvitePreviewState } from "../components/auth/InviteBanner";
import LoginForm from "../components/auth/LoginForm";
import RegisterForm from "../components/auth/RegisterForm";
import { ApiError, fetchConfig, previewInvite } from "../lib/api";
import { loadAccessCode } from "../lib/auth/storage";
import { clearPendingInvite, getPendingInvite } from "../lib/invites/pending";

type Tab = "login" | "register" | "guest";

const TABS: { id: Tab; label: string }[] = [
  { id: "login", label: "Entrar" },
  { id: "register", label: "Criar conta" },
  { id: "guest", label: "Convidado" },
];

/** Tela de entrada: login, cadastro ou convidado. Quem chega por um link de convite vê a que grupo ele leva. */
export default function AuthPage() {
  // O convite do link, guardado ao abrir o site. Fica guardado até a pessoa entrar (aí o lobby a coloca no grupo).
  const [inviteCode] = useState(getPendingInvite);
  const [preview, setPreview] = useState<InvitePreviewState>(inviteCode ? { status: "loading" } : { status: "unknown" });
  const [tab, setTab] = useState<Tab>(inviteCode ? "register" : "login");
  const [requiresCode, setRequiresCode] = useState(false);
  const [code, setCode] = useState(loadAccessCode);

  // Descobre se o servidor exige código de cadastro (campo só aparece se exigir).
  useEffect(() => {
    fetchConfig()
      .then((config) => setRequiresCode(config.requiresCode))
      .catch(() => setRequiresCode(false));
  }, []);

  // Confere o convite do link: mostra o nome do grupo, ou avisa que não vale mais.
  useEffect(() => {
    if (!inviteCode) return;
    let cancelled = false;
    previewInvite(inviteCode)
      .then(({ groupName }) => {
        if (!cancelled) setPreview({ status: "valid", groupName });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          clearPendingInvite(); // não adianta tentar entrar com ele depois
          setPreview({ status: "invalid" });
        } else {
          setPreview({ status: "unknown" }); // sem rede ou limite: o servidor confere de novo ao entrar
        }
      });
    return () => {
      cancelled = true;
    };
  }, [inviteCode]);

  // Um convite válido vale como o código de acesso: o amigo convidado não precisa dele.
  const validInvite = preview.status === "valid" ? (inviteCode ?? undefined) : undefined;
  const codeRequired = requiresCode && !validInvite;

  return (
    <main className="flex min-h-full items-center justify-center p-4">
      <div className="panel w-full max-w-md rounded-2xl bg-surface-800/85 p-8">
        <h1 className="flex justify-center">
          <Logo size="lg" />
        </h1>
        <p className="mt-1 text-center text-sm text-gray-400">Entre para conversar com os amigos.</p>

        {inviteCode && <InviteBanner preview={preview} />}

        <div role="tablist" aria-label="Como entrar" className="mt-6 grid grid-cols-3 gap-1 rounded bg-surface-900 p-1">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded px-2 py-1.5 text-sm font-medium transition ${
                tab === id ? "bg-surface-600 text-white" : "text-gray-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-5" role="tabpanel">
          {tab === "login" && <LoginForm />}
          {tab === "register" && (
            <RegisterForm requiresCode={codeRequired} code={code} onCodeChange={setCode} inviteCode={validInvite} />
          )}
          {tab === "guest" && (
            <GuestForm requiresCode={codeRequired} code={code} onCodeChange={setCode} inviteCode={validInvite} />
          )}
        </div>
      </div>
    </main>
  );
}
