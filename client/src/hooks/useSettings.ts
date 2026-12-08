import { useContext } from "react";
import { SettingsContext, type SettingsContextValue } from "../contexts/settingsContext";

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) {
    throw new Error("useSettings precisa estar dentro de <SettingsProvider>.");
  }
  return value;
}
