import { useEffect } from "react";
import { dismissCallPing, expireCallPings, JOIN_CHANNEL_EVENT, PING_TTL_MS, useCallPings, type CallPing, type JoinChannelRequest } from "../../lib/call/pings";

function Card({ ping }: { ping: CallPing }) {
  function join() {
    window.dispatchEvent(new CustomEvent<JoinChannelRequest>(JOIN_CHANNEL_EVENT, { detail: { groupId: ping.groupId, channelId: ping.channelId } }));
    dismissCallPing(ping.id);
  }
  return (
    <div role="alertdialog" aria-label={`${ping.fromName} te chamou para ${ping.channelName}`} className="ui-drop rounded-2xl bg-surface-700 p-3 shadow-lg ring-1 ring-accent/60 panel">
      <p className="text-xs font-semibold text-accent">📞 Chamado para a chamada</p>
      <p className="mt-0.5 break-words text-sm text-ink">
        <span className="font-semibold">{ping.fromName}</span> te chamou para <span className="font-semibold">#{ping.channelName}</span>
        <span className="text-gray-400"> · {ping.groupName}</span>
      </p>
      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={join}
          className="rounded bg-accent px-2.5 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
        >
          Entrar
        </button>
        <button
          type="button"
          onClick={() => dismissCallPing(ping.id)}
          className="rounded px-2 py-1 text-xs text-gray-200 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          Agora não
        </button>
      </div>
    </div>
  );
}

/** Os convites "fulano te chamou para #canal" no canto da tela. Somem sozinhos depois de alguns segundos. */
export default function CallPingAlerts() {
  const pings = useCallPings();

  useEffect(() => {
    if (pings.length === 0) return undefined;
    const next = Math.min(...pings.map((p) => p.at + PING_TTL_MS));
    const id = window.setTimeout(() => expireCallPings(), Math.max(50, next - Date.now() + 20));
    return () => window.clearTimeout(id);
  }, [pings]);

  if (pings.length === 0) return null;
  return (
    <div className="pointer-events-none fixed right-3 top-3 z-[70] flex w-[min(92vw,22rem)] flex-col gap-2 [&>*]:pointer-events-auto">
      {pings.map((p) => (
        <Card key={p.id} ping={p} />
      ))}
    </div>
  );
}
