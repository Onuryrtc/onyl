import { create } from "zustand";

type TerminalState = {
  pool: string | null;
  setPool: (pool: string) => void;
};

export const useTerminal = create<TerminalState>((set) => ({
  pool: null,
  setPool: (pool) => set({ pool }),
}));
