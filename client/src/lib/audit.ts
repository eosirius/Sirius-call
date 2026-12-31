// O registro de moderação em frases. O servidor manda os dados (quem, o quê, em quem); o texto é montado aqui.
import type { AuditEntry } from "./api";

/** "20/12 15:31" (horário do aparelho). */
export function formatAuditTime(at: number): string {
  return new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Uma entrada do registro em uma frase curta. Nomes ausentes viram "alguém". */
export function describeAudit(entry: AuditEntry): string {
  const actor = entry.actorName || "Alguém";
  const target = entry.targetName || "alguém";
  const channel = entry.detail ? `# ${entry.detail}` : "um canal";

  switch (entry.action) {
    case "role.set":
      return entry.detail === "moderator" ? `${actor} promoveu ${target} a Oficial` : `${actor} tirou o cargo de Oficial de ${target}`;
    case "call.disconnect":
      return `${actor} tirou ${target} da chamada`;
    case "call.mute":
      return `${actor} mutou ${target} para todos na chamada`;
    case "member.kick":
      return `${actor} expulsou ${target} da constelação`;
    case "member.ban":
      return `${actor} baniu ${target} da constelação`;
    case "member.unban":
      return `${actor} desbaniu ${target}`;
    case "owner.transfer": {
      const now = entry.detail === "moderator" ? " (agora Oficial)" : entry.detail === "member" ? " (agora Tripulante)" : "";
      return `${actor} passou o comando para ${target}${now}`;
    }
    case "group.edit":
      return `${actor} alterou ${entry.detail ?? "os dados"} da constelação`;
    case "channel.create":
      return `${actor} criou o canal ${channel}`;
    case "channel.delete":
      return `${actor} apagou o canal ${channel}`;
    case "channel.privacy":
      return `${actor} mudou a privacidade do canal ${entry.detail ?? ""}`.trim();
    case "channel.rename":
      // O tópico do chat usa a mesma ação ("Canal: tópico ..."): a frase muda para não dizer que renomeou.
      if ((entry.detail ?? "").includes(": tópico")) return `${actor} mudou o tópico do canal ${entry.detail ?? ""}`.trim();
      return `${actor} renomeou o canal ${entry.detail ?? ""}`.trim();
    case "channel.reorder":
      return `${actor} reorganizou os canais`;
    case "category.edit":
      return `${actor} mexeu nas categorias: ${entry.detail ?? ""}`.trim();
    case "role.create":
      return `${actor} criou o cargo ${entry.detail ?? ""}`.trim();
    case "role.edit":
      return `${actor} editou o cargo ${entry.detail ?? ""}`.trim();
    case "role.delete":
      return `${actor} apagou o cargo ${entry.detail ?? ""}`.trim();
    case "role.assign":
      return `${actor} deu a ${target} os cargos: ${entry.detail ?? "nenhum"}`;
    case "invite.revoke":
      return `${actor} revogou um convite criado por ${target}`;
    case "message.remove":
      return `${actor} apagou uma mensagem de ${target} em ${channel}`;
    case "member.timeout":
      return `${actor} deu timeout a ${target}${entry.detail ? ` (${entry.detail})` : ""}`;
    case "member.untimeout":
      return `${actor} tirou o timeout de ${target}`;
    case "channel.slowmode":
      return `${actor} mudou o modo lento de ${entry.detail ?? "um canal"}`;
    case "automod.edit":
      return `${actor} mudou o AutoMod (${entry.detail ?? "regras"})`;
    case "automod.trigger":
      return `AutoMod barrou ${target}: ${entry.detail ?? ""}`.trim();
    case "automod.alert":
      return `AutoMod avisou sobre ${target}: ${entry.detail ?? ""}`.trim();
    case "automod.review":
      return `${actor} ${entry.detail?.startsWith("aprovada") ? "aprovou" : "recusou"} uma mensagem retida de ${target}${entry.detail ? ` (${entry.detail.split(" · ")[1] ?? ""})` : ""}`;
    case "stage.invite":
      return `${actor === "Palco" ? "O palco" : actor} chamou ${target} para falar${entry.detail ? ` (${entry.detail})` : ""}`;
    case "stage.remove":
      return `${actor} tirou ${target} do palco${entry.detail ? ` (${entry.detail})` : ""}`;
    case "stage.close":
      return `${actor} fechou o palco ${entry.detail ?? ""}`.trim();
    case "stage.open":
      return `${actor} reabriu o palco ${entry.detail ?? ""}`.trim();
    case "stage.edit":
      return `${actor} editou o palco (${entry.detail ?? "dados"})`;
    case "webhook.create":
      return `${actor} criou o webhook ${entry.detail ?? ""}`.trim();
    case "webhook.delete":
      return `${actor} apagou o webhook ${entry.detail ?? ""}`.trim();
    case "webhook.regenerate":
      return `${actor} gerou um token novo para o webhook ${entry.detail ?? ""}`.trim();
    default:
      return `${actor} fez uma ação de moderação`;
  }
}
