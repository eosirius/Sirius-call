import { lazy, Suspense, useRef, type ComponentProps } from "react";

// A janela de Configurações puxa o LiveKit (lista de dispositivos, filtro de ruído). Só é baixada na primeira vez que abre.
const SettingsDialog = lazy(() => import("./SettingsDialog"));

/** Mesma janela de Configurações, mas o código dela só carrega quando a pessoa abre. Depois disso fica montada. */
export default function LazySettingsDialog(props: ComponentProps<typeof SettingsDialog>) {
  const wanted = useRef(false);
  if (props.open) wanted.current = true;
  if (!wanted.current) return null;
  return (
    <Suspense fallback={null}>
      <SettingsDialog {...props} />
    </Suspense>
  );
}
