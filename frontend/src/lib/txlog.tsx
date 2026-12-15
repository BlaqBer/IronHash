import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useWallet } from "./wallet";

export interface TxEntry {
  hash: string;
  label: string;
  at: number;
}

interface TxLogState {
  entries: TxEntry[];
  add: (label: string, hash: string) => void;
}

const MAX = 20;
const TxLogContext = createContext<TxLogState | null>(null);

const keyFor = (account: string) => `ironhash.txlog.${account.toLowerCase()}`;

function read(account: string | null): TxEntry[] {
  if (!account) return [];
  try {
    const raw = localStorage.getItem(keyFor(account));
    return raw ? (JSON.parse(raw) as TxEntry[]) : [];
  } catch {
    return [];
  }
}

/** Registro local de las transacciones enviadas desde esta interfaz, por cuenta. */
export function TxLogProvider({ children }: { children: ReactNode }) {
  const { account } = useWallet();
  const [entries, setEntries] = useState<TxEntry[]>(() => read(account));

  useEffect(() => setEntries(read(account)), [account]);

  const add = useCallback(
    (label: string, hash: string) => {
      if (!account) return;
      setEntries((prev) => {
        const next = [{ hash, label, at: Date.now() }, ...prev.filter((e) => e.hash !== hash)].slice(0, MAX);
        try {
          localStorage.setItem(keyFor(account), JSON.stringify(next));
        } catch {
          // Sin almacenamiento: el registro vive solo en esta sesión.
        }
        return next;
      });
    },
    [account],
  );

  return <TxLogContext.Provider value={{ entries, add }}>{children}</TxLogContext.Provider>;
}

export function useTxLog(): TxLogState {
  const ctx = useContext(TxLogContext);
  if (!ctx) throw new Error("useTxLog must be used inside TxLogProvider");
  return ctx;
}
