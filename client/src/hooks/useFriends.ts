import { useContext } from "react";
import { FriendsContext, type FriendsContextValue } from "../contexts/friendsContext";

export function useFriends(): FriendsContextValue {
  const value = useContext(FriendsContext);
  if (!value) throw new Error("useFriends precisa estar dentro de <FriendsProvider>.");
  return value;
}
