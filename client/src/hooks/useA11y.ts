import { useSyncExternalStore } from "react";
import { getA11y, setA11y, subscribeA11y, type A11yPrefs } from "../lib/a11y";

export function useA11y(): [A11yPrefs, (patch: Partial<A11yPrefs>) => void] {
  return [useSyncExternalStore(subscribeA11y, getA11y), setA11y];
}
