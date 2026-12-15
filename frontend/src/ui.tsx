import type { ReactNode } from "react";
import { CHAIN_NAME } from "./config";
import { useWallet } from "./lib/wallet";
import { txUrl } from "./lib/format";
import { RARITY_CLASS, RARITY_KEY, RARITY_LABEL, type Rarity } from "./lib/rarity";
import type { ItemView } from "./lib/data";

export const asset = (name: string) => `${import.meta.env.BASE_URL}assets/${name}.png?v=${__ASSET_VER__}`;

/** Muestra el paso de wallet que falte hasta estar en Sepolia. Después, el contenido. */
export function WalletGate({ children }: { children: ReactNode }) {
  const { hasWallet, account, isSepolia, chainId, connect, switchToSepolia, runTx, busy } = useWallet();

  if (!hasWallet) {
    return (
      <Prompt>
        <p>No se detecta una wallet. Instala MetaMask y recarga la página.</p>
        <a className="btn" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
          Descargar MetaMask
        </a>
      </Prompt>
    );
  }
  if (!account) {
    return (
      <Prompt>
        <p>Conecta tu wallet para entrar. Tus RUNE y tus objetos viven en ella.</p>
        <button className="btn primary" onClick={() => runTx("Conectando...", connect)} disabled={busy !== null}>
          Conectar wallet
        </button>
      </Prompt>
    );
  }
  if (!isSepolia) {
    return (
      <Prompt>
        <p>
          Tu wallet está en otra red{chainId ? ` (chainId ${chainId})` : ""}. La aldea solo funciona en{" "}
          {CHAIN_NAME}.
        </p>
        <button
          className="btn primary"
          onClick={() => runTx("Cambiando de red...", switchToSepolia)}
          disabled={busy !== null}
        >
          Cambiar a {CHAIN_NAME}
        </button>
      </Prompt>
    );
  }
  return <>{children}</>;
}

function Prompt({ children }: { children: ReactNode }) {
  return <div className="prompt">{children}</div>;
}

export function TxLink({ hash, label = "Ver en Etherscan" }: { hash: string; label?: string }) {
  return (
    <a className="tx-link" href={txUrl(hash)} target="_blank" rel="noreferrer">
      {label} ↗
    </a>
  );
}

export function RarityText({ rarity }: { rarity?: Rarity }) {
  if (rarity === undefined) return <span className="rarity unknown">Desconocida</span>;
  return <span className={RARITY_CLASS[rarity]}>{RARITY_LABEL[rarity]}</span>;
}

export function ItemThumb({ item }: { item: Pick<ItemView, "imageUrl" | "tokenId"> }) {
  if (!item.imageUrl) return <div className="thumb empty">#{item.tokenId.toString()}</div>;
  return <img className="thumb" src={item.imageUrl} alt={`IronHash #${item.tokenId}`} loading="lazy" />;
}

export function itemName(item: Pick<ItemView, "name" | "tokenId">): string {
  // Metadata is shared per rarity ("Objeto Épico"), so the token id tells items apart.
  return `${item.name ?? "IronHash"} #${item.tokenId.toString()}`;
}

/** Tarjeta de objeto: imagen, nombre y rareza. El pie lleva estado o acciones. */
export function ItemCard({
  item,
  children,
  selected,
  onSelect,
}: {
  item: ItemView;
  children?: ReactNode;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const rarityKey = item.rarity === undefined ? "unknown" : RARITY_KEY[item.rarity];
  const body = (
    <>
      <ItemThumb item={item} />
      <span className="item-name">{itemName(item)}</span>
      <span className="item-id">#{item.tokenId.toString()}</span>
      <RarityText rarity={item.rarity} />
    </>
  );
  return (
    <div className={`item-card r-${rarityKey} ${selected ? "selected" : ""}`}>
      {onSelect ? (
        <button type="button" className="item-pick" onClick={onSelect} aria-pressed={selected}>
          {body}
        </button>
      ) : (
        <div className="item-pick">{body}</div>
      )}
      {children && <div className="item-foot">{children}</div>}
    </div>
  );
}

/** Avisos de error o éxito dentro del cuadro de diálogo. */
export function Notice() {
  const { notice, setNotice } = useWallet();
  if (!notice) return null;
  return (
    <div className={`notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
      <span className="notice-icon" aria-hidden>
        {notice.kind === "error" ? "!" : "★"}
      </span>
      <span className="notice-text">{notice.text}</span>
      <button className="link" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
        ✕
      </button>
    </div>
  );
}

/** Línea de estado mientras hay una transacción en curso. */
export function BusyLine() {
  const { busy } = useWallet();
  if (!busy) return null;
  return (
    <div className="busy-line" role="status">
      <span className="spinner" aria-hidden />
      <span>
        {busy.replace(/\.\.\.$/, "")}
        <span className="dots" aria-hidden />
        <small>Confirma en MetaMask y espera a que se mine el bloque.</small>
      </span>
    </div>
  );
}

export function Loading({ text }: { text: string }) {
  return (
    <p className="loading">
      <span className="spinner" aria-hidden /> {text}
    </p>
  );
}
