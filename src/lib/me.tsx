import { createContext, useContext } from "react";

export type Me = { email: string; name: string; role: "admin" | "staff" | "readonly" };

export const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe outside MeContext");
  return me;
}

/** Convenience only: the server enforces roles regardless. */
export function useCanEdit(): boolean {
  return useMe().role !== "readonly";
}
