import type { ScreenShareStatsState } from "../hooks/useScreenShareStats";
import { buildHints, encoderKindOf, type EncoderKind, type QualityLimitation } from "../lib/screenShare/stats";

const limitationLabel: Record<QualityLimitation, string> = {
  none: "Nenhuma",
  cpu: "CPU",
  bandwidth: "Rede (upload)",
  other: "Outra",
};

const kindLabel: Record<EncoderKind, string> = {
  software: "software",
  hardware: "hardware (placa de vídeo)",
  unknown: "não identificado",
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-400">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

export default function EncoderDiagnostics({ state }: { state: ScreenShareStatsState }) {
  if (state.status !== "ready") {
    return (
      <p className="text-xs text-gray-400">
        {state.status === "idle"
          ? "Lendo as estatísticas..."
          : "Estatísticas indisponíveis agora. Aguarde alguns segundos depois de começar a compartilhar."}
      </p>
    );
  }

  const { stats } = state;
  const kind = encoderKindOf(stats);

  return (
    <div className="space-y-2">
      <dl className="space-y-1 text-xs">
        <Row label="Enviando" value={stats.width > 0 ? `${stats.width}×${stats.height}` : "—"} />
        <Row label="Quadros/s" value={stats.fps > 0 ? String(Math.round(stats.fps)) : "—"} />
        <Row label="Taxa de envio" value={stats.bitrateKbps === null ? "medindo..." : `${Math.round(stats.bitrateKbps)} kbps`} />
        <Row label="Codec" value={stats.codec ?? "—"} />
        <Row label="Codificador" value={stats.encoder ? `${stats.encoder} (${kindLabel[kind]})` : "—"} />
        <Row label="Tempo por quadro" value={stats.encodeMs === null ? "medindo..." : `${stats.encodeMs.toFixed(1)} ms`} />
        <Row label="Limitação do Chrome" value={limitationLabel[stats.limitation]} />
      </dl>

      <ul className="space-y-1 text-xs text-amber-300">
        {buildHints(stats).map((hint) => (
          <li key={hint}>• {hint}</li>
        ))}
      </ul>

      <p className="text-[11px] text-gray-500">
        Com a tela parada o FPS cai sozinho: só são enviados quadros quando a imagem muda.
      </p>
    </div>
  );
}
