import { useContext } from "react";
import { AchievementContext } from "../contexts/achievementContext";

export const useAchievements = () => useContext(AchievementContext);
