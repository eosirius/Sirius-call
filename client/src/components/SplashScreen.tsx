import { StarMark } from "./Logo";

/** A estrela pulsando com o nome embaixo. Serve dentro de qualquer área (a tela inteira ou o painel principal do lobby). */
export function SplashMark({ label }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-5 text-center">
      <StarMark className="h-24 w-24 animate-star-pulse" />
      <p className="text-3xl font-bold tracking-wide text-white">
        Sirius<span className="text-accent">-call</span>
      </p>
      <p className="min-h-5 text-sm text-gray-400">{label ?? "Carregando..."}</p>
    </div>
  );
}

/**
 * Tela de carregamento: a estrela do Sirius-call pulsando no meio da tela. Aparece enquanto o app confere o login
 * ou baixa a chamada (e, no app Android, o mesmo desenho já foi mostrado pelo próprio app enquanto o site carregava:
 * a troca é suave). A pulsação é `animate-star-pulse`, que o modo desempenho e o pedido de "menos movimento" desligam.
 */
export default function SplashScreen({ label }: { label?: string }) {
  return (
    <main className="flex h-full items-center justify-center p-4">
      <SplashMark label={label} />
    </main>
  );
}
