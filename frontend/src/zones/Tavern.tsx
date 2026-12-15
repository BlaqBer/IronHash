import { ADDRESSES, EXPLORER_URL } from "../config";
import { useWallet } from "../lib/wallet";
import { useTxLog } from "../lib/txlog";
import { shortAddress } from "../lib/format";
import { TxLink } from "../ui";

const CONTRACTS = [
  { name: "RuneToken (RUNE)", note: "La moneda y su faucet.", address: ADDRESSES.rune },
  { name: "IronHashItems", note: "Los objetos NFT y la forja.", address: ADDRESSES.items },
  { name: "Marketplace", note: "Compra y venta en RUNE.", address: ADDRESSES.marketplace },
];

const timeFmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" });

export function Tavern() {
  const { account } = useWallet();
  const { entries } = useTxLog();

  return (
    <div className="tavern">
      <p className="npc-line">
        <span className="npc">Tabernera:</span> «Todo lo que pasa en la aldea queda escrito en la cadena. Aquí tienes
        dónde mirarlo.»
      </p>

      <section className="panel-block">
        <h3>Contratos de la aldea</h3>
        <ul className="board-list">
          {CONTRACTS.map((c) => (
            <li key={c.address}>
              <div>
                <strong>{c.name}</strong>
                <span className="muted small">{c.note}</span>
              </div>
              <a className="tx-link" href={`${EXPLORER_URL}/address/${c.address}`} target="_blank" rel="noreferrer">
                {shortAddress(c.address)} ↗
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel-block">
        <h3>Tus últimas transacciones</h3>
        {!account ? (
          <p className="empty-state">Conecta tu wallet para ver tus transacciones.</p>
        ) : entries.length === 0 ? (
          <p className="empty-state">Aún no has enviado transacciones desde la aldea.</p>
        ) : (
          <ul className="board-list">
            {entries.map((e) => (
              <li key={e.hash}>
                <div>
                  <strong>{e.label}</strong>
                  <span className="muted small">{timeFmt.format(e.at)}</span>
                </div>
                <TxLink hash={e.hash} label={shortAddress(e.hash)} />
              </li>
            ))}
          </ul>
        )}
        {account && (
          <p className="small">
            <a className="tx-link" href={`${EXPLORER_URL}/address/${account}`} target="_blank" rel="noreferrer">
              Ver todo tu historial en Etherscan ↗
            </a>
          </p>
        )}
      </section>
    </div>
  );
}
