interface DeviceSelectProps {
  id: string;
  label: string;
  devices: MediaDeviceInfo[];
  value: string;
  onChange: (deviceId: string) => void;
  /** Nome usado quando o navegador esconde o nome real (ex.: "Microfone" vira "Microfone 1"). */
  fallbackName: string;
  disabled?: boolean;
  emptyText?: string;
}

export default function DeviceSelect({
  id,
  label,
  devices,
  value,
  onChange,
  fallbackName,
  disabled = false,
  emptyText = "Nenhum dispositivo encontrado",
}: DeviceSelectProps) {
  const isEmpty = devices.length === 0;

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold uppercase text-gray-300">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled || isEmpty}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded bg-surface-900 px-3 py-2 text-white outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isEmpty ? (
          <option value="">{emptyText}</option>
        ) : (
          devices.map((device, index) => (
            <option key={device.deviceId || index} value={device.deviceId}>
              {device.label || `${fallbackName} ${index + 1}`}
            </option>
          ))
        )}
      </select>
    </div>
  );
}
