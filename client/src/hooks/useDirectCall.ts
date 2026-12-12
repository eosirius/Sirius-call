import { useContext } from "react";
import { DirectCallContext, type DirectCallContextValue } from "../contexts/directCallContext";

export function useDirectCall(): DirectCallContextValue {
  const value = useContext(DirectCallContext);
  if (!value) throw new Error("useDirectCall precisa estar dentro de <DirectCallProvider>.");
  return value;
}
