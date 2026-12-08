import { useState } from "react";
import { useParticipants } from "@livekit/components-react";
import { useGroups } from "../../hooks/useGroups";
import { useMetadataRevision } from "../../hooks/useMetadataRevision";
import { useToast } from "../../hooks/useToast";
import { avatarFromMetadata } from "../../lib/avatars/descriptor";
import { joinInvite, type AuthUser, type Channel, type Group, type JoinTarget, type Session } from "../../lib/api";
import InviteDialog from "../invites/InviteDialog";
import AddGroupDialog from "../lobby/AddGroupDialog";
import ChannelSidebar from "../lobby/ChannelSidebar";
import GroupRail from "../lobby/GroupRail";
import QuickRoomDialog from "../lobby/QuickRoomDialog";
import type { SettingsTabId } from "../settings/settingsTabs";
import Toast from "../Toast";

interface CallNavProps {
  session: Session;
  user: AuthUser;
  /** No celular a navegação abre como gaveta; no computador ela fica sempre à vista. */
  open: boolean;
  onClose: () => void;
  onSwitch: (target: JoinTarget) => Promise<void>;
  onOpenSettings: (tab?: SettingsTabId) => void;
}

/**
 * A mesma faixa de grupos e barra de canais do lobby, agora ao lado da chamada.
 * Precisa ficar dentro do <LiveKitRoom>: a lista de quem está no canal atual vem ao vivo da sala.
 */
export default function CallNav({ session, user, open, onClose, onSwitch, onOpenSettings }: CallNavProps) {
  const { groups, refresh } = useGroups();
  const liveParticipants = useParticipants();
  // Redesenha quando alguém troca de avatar durante a chamada.
  useMetadataRevision();
  const { toast, show } = useToast();
  const [viewGroupId, setViewGroupId] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [invitingTo, setInvitingTo] = useState<Group | null>(null);
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);

  // Na sala atual usamos a lista ao vivo do LiveKit, que é mais rápida que a consulta ao servidor.
  const live = liveParticipants.map((p) => ({
    identity: p.identity,
    name: (p.name || p.identity) + (p.isLocal ? " (você)" : ""),
    avatar: avatarFromMetadata(p.metadata),
  }));

  // Mostra o grupo escolhido; se nada foi escolhido, o grupo do canal em que estou; senão, o primeiro.
  const home = groups?.find((g) => g.channels.some((c) => c.room === session.room)) ?? null;
  const viewed = groups?.find((g) => g.id === viewGroupId) ?? home ?? groups?.[0] ?? null;
  const shown: Group | null = viewed
    ? { ...viewed, channels: viewed.channels.map((c) => (c.room === session.room ? { ...c, participants: live } : c)) }
    : null;
  const inQuickRoom = session.subtitle === null;

  async function goTo(target: JoinTarget) {
    if (switching) return;
    setSwitching(true);
    try {
      await onSwitch(target);
      onClose();
    } finally {
      setSwitching(false);
    }
  }

  async function acceptInvite(code: string) {
    const { group, alreadyMember } = await joinInvite(code);
    setViewGroupId(group.id);
    await refresh();
    show(alreadyMember ? `Você já está em ${group.name}.` : `Você entrou em ${group.name}!`);
  }

  return (
    <>
      {open && <div className="fixed inset-0 z-20 bg-black/50 md:hidden" onClick={onClose} aria-hidden="true" />}

      {/* Gaveta no celular, coluna fixa no computador. Sem transform: os diálogos abaixo ficam fora dela. */}
      <div className={`${open ? "fixed inset-y-0 left-0 z-30 flex shadow-2xl" : "hidden"} md:static md:z-auto md:flex md:gap-2 md:shadow-none`}>
        <GroupRail
          groups={groups}
          selectedId={shown?.id ?? null}
          onSelect={setViewGroupId}
          onAddGroup={() => setAddingGroup(true)}
          onOpenQuickRoom={() => setQuickRoomOpen(true)}
        />
        <ChannelSidebar
          group={shown}
          user={user}
          disabled={switching}
          fill={false}
          currentRoom={session.room}
          quickRoom={inQuickRoom ? { name: session.title.replace(/^#\s*/, ""), participants: live } : undefined}
          onJoinChannel={(channel: Channel) => void goTo({ kind: "channel", channelId: channel.id })}
          onChanged={refresh}
          onInvite={setInvitingTo}
          onOpenSettings={onOpenSettings}
        />
      </div>

      <Toast toast={toast} />

      {addingGroup && (
        <AddGroupDialog
          canCreate={user.kind === "user"}
          onClose={() => setAddingGroup(false)}
          onCreated={async (groupId) => {
            setViewGroupId(groupId);
            await refresh();
          }}
          onJoinCode={acceptInvite}
        />
      )}

      {invitingTo && <InviteDialog group={invitingTo} onClose={() => setInvitingTo(null)} />}

      {quickRoomOpen && (
        <QuickRoomDialog
          disabled={switching}
          onClose={() => setQuickRoomOpen(false)}
          onJoin={(room) => void goTo({ kind: "room", room })}
        />
      )}
    </>
  );
}
