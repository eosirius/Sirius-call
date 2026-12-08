export type InvitePreviewState =
  | { status: "loading" }
  | { status: "valid"; groupName: string }
  | { status: "invalid" }
  | { status: "unknown" };

/** Aviso no alto da tela de entrada quando a pessoa chegou por um link de convite. */
export default function InviteBanner({ preview }: { preview: InvitePreviewState }) {
  if (preview.status === "unknown") return null;

  if (preview.status === "invalid") {
    return (
      <p role="alert" className="mt-4 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
        Este convite é inválido ou expirou. Peça um novo a quem te convidou.
      </p>
    );
  }

  return (
    <p className="mt-4 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-gray-100">
      {preview.status === "loading" ? (
        "Conferindo o convite..."
      ) : (
        <>
          Você foi convidado para o grupo <strong>{preview.groupName}</strong>. Entre ou crie uma conta e você já cai nele.
        </>
      )}
    </p>
  );
}
