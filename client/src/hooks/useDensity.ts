import { useSyncExternalStore } from "react";
import { getDensity, setDensity, subscribeDensity, type Density } from "../lib/density";

export function useDensity(): [Density, (density: Density) => void] {
  return [useSyncExternalStore(subscribeDensity, getDensity), setDensity];
}
