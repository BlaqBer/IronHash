import { useEffect, useRef } from "react";
import { CHAIN_NAME } from "../config";
import { useWallet } from "../lib/wallet";
import { formatRune, shortAddress } from "../lib/format";
import { asset } from "../ui";

export function TopBar() {
  const { hasWallet, account, chainId, isSepolia, runeBalance, connect, switchToSepolia, runTx, busy } = useWallet();

  // Forzar Sepolia: en cuanto hay cuenta en otra red, se pide el cambio una vez por red.
  const askedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!account || chainId === null || isSepolia || askedFor.current === chainId) return;
    askedFor.current = chainId;
    runTx("Cambiando a Sepolia...", switchToSepolia);
  }, [account, chainId, isSepolia, runTx, switchToSepolia]);

  return (
    <header className="topbar">
      <div className="brand">
        <img src={asset("coin")} alt="" />
        <span>IronHash</span>
      </div>

      <div className="topbar-right">
        {account && (
          <span className={`chip net ${isSepolia ? "ok" : "bad"}`} title={chainId ? `chainId ${chainId}` : undefined}>
            <span className="dot" aria-hidden />
            {isSepolia ? CHAIN_NAME : "Red incorrecta"}
          </span>
        )}
        {account && !isSepolia && (
          <button
            className="btn small primary"
            onClick={() => runTx("Cambiando a Sepolia...", switchToSepolia)}
            disabled={busy !== null}
          >
            Cambiar a {CHAIN_NAME}
          </button>
        )}
        {account && isSepolia && (
          <span className="chip rune" title="Saldo de RUNE">
            <img src={asset("coin")} alt="" />
            {formatRune(runeBalance)}
          </span>
        )}
        {account ? (
          <span className="chip wallet" title={account}>
            {shortAddress(account)}
          </span>
        ) : hasWallet ? (
          <button className="btn small primary" onClick={() => runTx("Conectando...", connect)} disabled={busy !== null}>
            Conectar wallet
          </button>
        ) : (
          <a className="btn small" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
            Instalar MetaMask
          </a>
        )}
      </div>
    </header>
  );
}
