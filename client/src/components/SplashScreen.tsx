import { StarMark } from "./Logo";

/**
 * Tela de carregamento: a estrela do Sirius-call pulsando no meio da tela. Aparece enquanto o app confere o login
 * (e, no app Android, o mesmo desenho já foi mostrado pelo próprio app enquanto o site carregava: a troca é suave).
 * A pulsação é `animate-star-pulse`, que o modo desempenho e o pedido de "menos movimento" do sistema desligam.
 */
export default function SplashScreen({ label }: { label?: string }) {
  return (
    <main role="status" aria-live="polite" className="flex h-full flex-col items-center justify-center gap-5 p-4 text-center">
      <StarMark className="h-24 w-24 animate-star-pulse" />
      <p className="text-3xl font-bold tracking-wide">
        Sirius<span className="text-accent">-call</span>
      </p>
      <p className="min-h-5 text-sm text-gray-400">{label ?? "Carregando..."}</p>
    </main>
  );
}
