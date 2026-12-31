import { useContext } from "react";
import { FirstRunContext } from "../contexts/firstRunContext";

export const useFirstRun = () => useContext(FirstRunContext);
