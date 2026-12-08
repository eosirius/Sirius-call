import { useApplyDevicePrefs } from "../hooks/useApplyDevicePrefs";

// Componente invisível: existe só para rodar o hook dentro da sala (precisa do contexto do LiveKit).
export default function DeviceSync() {
  useApplyDevicePrefs();
  return null;
}
