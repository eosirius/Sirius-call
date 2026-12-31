import { useAccount } from "../../hooks/useAccount";
import ContactSection from "../account/ContactSection";
import ExportSection from "../account/ExportSection";
import PasswordSection from "../account/PasswordSection";
import SessionsSection from "../account/SessionsSection";
import TwoFactorSection from "../account/TwoFactorSection";
import UsernameSection from "../account/UsernameSection";

/** Configurações → Conta: nome de usuário, e-mail e celular de recuperação (opcionais) troca de senha, verificação em duas etapas e sessões ativas. Só para contas, não para convidados. */
export default function AccountTab() {
  const { overview, error, reload } = useAccount();

  if (error && !overview) {
    return (
      <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
        {error}
      </p>
    );
  }
  if (!overview) return <p className="text-sm text-gray-400">Carregando...</p>;

  return (
    <div className="space-y-8">
      <p className="text-sm text-gray-300">
        Conta <strong>{overview.username}</strong>. Você entra com usuário e senha; o e-mail e o celular são opcionais e só servem para recuperar a senha.
      </p>
      <UsernameSection overview={overview} onChanged={reload} />
      <ContactSection channel="email" overview={overview} onChanged={reload} />
      <ContactSection channel="phone" overview={overview} onChanged={reload} />
      <PasswordSection overview={overview} />
      <TwoFactorSection overview={overview} onChanged={reload} />
      <SessionsSection />
      <ExportSection />
    </div>
  );
}
