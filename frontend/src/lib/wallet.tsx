import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BrowserProvider,
  Contract,
  type Eip1193Provider,
  type JsonRpcSigner,
} from "ethers";
import {
  ABIS,
  ADDRESSES,
  CHAIN_HEX,
  CHAIN_ID,
  CHAIN_NAME,
  EXPLORER_URL,
  RPC_URL,
} from "../config";
import { describeError } from "./errors";

export interface Notice {
  kind: "error" | "ok";
  text: string;
}

export interface Contracts {
  rune: Contract;
  items: Contract;
  marketplace: Contract;
}

interface WalletState {
  hasWallet: boolean;
  account: string | null;
  chainId: number | null;
  isSepolia: boolean;
  provider: BrowserProvider | null;
  signer: JsonRpcSigner | null;
  contracts: Contracts | null;
  runeBalance: bigint;
  refreshBalance: () => Promise<void>;
  connect: () => Promise<void>;
  switchToSepolia: () => Promise<void>;
  /** Label of the transaction in progress, or null. Buttons are disabled while it is set. */
  busy: string | null;
  /** Runs a wallet action with the busy lock and maps any failure to a readable notice. */
  runTx: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
  notice: Notice | null;
  setNotice: (n: Notice | null) => void;
}

const WalletContext = createContext<WalletState | null>(null);

interface Eth extends Eip1193Provider {
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, cb: (...args: unknown[]) => void) => void;
}

function getEthereum(): Eth | undefined {
  return (window as unknown as { ethereum?: Eth }).ethereum;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [provider, setProvider] = useState<BrowserProvider | null>(null);
  const [signer, setSigner] = useState<JsonRpcSigner | null>(null);
  const [runeBalance, setRuneBalance] = useState<bigint>(0n);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const busyRef = useRef(false);

  const hasWallet = getEthereum() !== undefined;

  const loadSession = useCallback(async (eth: Eip1193Provider) => {
    const bp = new BrowserProvider(eth);
    const accounts = (await bp.send("eth_accounts", [])) as string[];
    if (accounts.length === 0) {
      setAccount(null);
      setSigner(null);
      setProvider(bp);
      setChainId(Number((await bp.getNetwork()).chainId));
      return;
    }
    const s = await bp.getSigner();
    setProvider(bp);
    setSigner(s);
    setAccount(await s.getAddress());
    setChainId(Number((await bp.getNetwork()).chainId));
  }, []);

  // Restore an existing session and follow wallet events.
  useEffect(() => {
    const eth = getEthereum();
    if (!eth) return;
    loadSession(eth).catch(() => undefined);
    const onAccounts = () => loadSession(eth).catch(() => undefined);
    // MetaMask recommends a reload when the chain changes.
    const onChain = () => window.location.reload();
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, [loadSession]);

  const contracts = useMemo<Contracts | null>(() => {
    if (!signer) return null;
    return {
      rune: new Contract(ADDRESSES.rune, ABIS.rune, signer),
      items: new Contract(ADDRESSES.items, ABIS.items, signer),
      marketplace: new Contract(ADDRESSES.marketplace, ABIS.marketplace, signer),
    };
  }, [signer]);

  const isSepolia = chainId === CHAIN_ID;

  const refreshBalance = useCallback(async () => {
    if (!contracts || !account) {
      setRuneBalance(0n);
      return;
    }
    setRuneBalance((await contracts.rune.balanceOf(account)) as bigint);
  }, [contracts, account]);

  useEffect(() => {
    if (isSepolia) refreshBalance().catch(() => undefined);
  }, [isSepolia, refreshBalance]);

  const connect = useCallback(async () => {
    const eth = getEthereum();
    if (!eth) throw new Error("Instala MetaMask para continuar.");
    await eth.request({ method: "eth_requestAccounts" });
    await loadSession(eth);
  }, [loadSession]);

  const switchToSepolia = useCallback(async () => {
    const eth = getEthereum();
    if (!eth) throw new Error("Instala MetaMask para continuar.");
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
    } catch (e) {
      // 4902: Sepolia is not in the wallet yet, so add it.
      if ((e as { code?: number }).code === 4902) {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: CHAIN_HEX,
              chainName: CHAIN_NAME,
              nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
              rpcUrls: [RPC_URL],
              blockExplorerUrls: [EXPLORER_URL],
            },
          ],
        });
      } else {
        throw e;
      }
    }
  }, []);

  const runTx = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
      if (busyRef.current) return undefined;
      busyRef.current = true;
      setBusy(label);
      setNotice(null);
      try {
        return await fn();
      } catch (e) {
        setNotice({ kind: "error", text: describeError(e) });
        return undefined;
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [],
  );

  const value: WalletState = {
    hasWallet,
    account,
    chainId,
    isSepolia,
    provider,
    signer,
    contracts,
    runeBalance,
    refreshBalance,
    connect,
    switchToSepolia,
    busy,
    runTx,
    notice,
    setNotice,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside WalletProvider");
  return ctx;
}
