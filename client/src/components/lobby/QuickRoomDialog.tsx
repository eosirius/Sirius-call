import Modal from "../Modal";
import QuickRooms from "../QuickRooms";

interface QuickRoomDialogProps {
  disabled: boolean;
  onClose: () => void;
  onJoin: (room: string) => void;
}

/** A sala rápida fica escondida num modal: é um recurso secundário, fora dos grupos. */
export default function QuickRoomDialog({ disabled, onClose, onJoin }: QuickRoomDialogProps) {
  return (
    <Modal title="Sala rápida" onClose={onClose}>
      <QuickRooms
        disabled={disabled}
        onJoin={(room) => {
          onClose();
          onJoin(room);
        }}
      />
    </Modal>
  );
}
