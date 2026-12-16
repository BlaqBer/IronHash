import { useCallback, useEffect, useState, type FormEvent } from "react";
import { isAddress, parseUnits } from "ethers";
import { RUNE_DECIMALS } from "../config";
import { useWallet } from "../lib/wallet";
import { useTxLog } from "../lib/txlog";
import { formatDuration, formatRune } from "../lib/format";
import { fetchListings, fetchOwnedIds, loadItemView, type ItemView } from "../lib/data";
import { ItemCard, Loading, TxLink, asset } from "../ui";

interface FaucetInfo {
  claimAmount: bigint;
  intervalSec: number;
  /** Unix seconds when the next claim is allowed. 0 means the account has never claimed. */
  nextClaimAt: number;
}

interface Row extends ItemView {
  listed: boolean;
}

function Faucet() {
  const { account, contracts, provider, runeBalance, refreshBalance, runTx, busy, setNotice } = useWallet();
  const txlog = useTxLog();
  const [info, setInfo] = useState<FaucetInfo | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [lastHash, setLastHash] = useState<string | null>(null);

  // Reads the claim rules and the account's last claim. Chain time is used for the countdown.
  const load = useCallback(async () => {
    if (!contracts || !account || !provider) return;
    const [claimAmount, interval, last, block] = await Promise.all([
      contracts.rune.CLAIM_AMOUNT() as Promise<bigint>,
      contracts.rune.CLAIM_INTERVAL() as Promise<bigint>,
      contracts.rune.lastClaimAt(account) as Promise<bigint>,
      provider.getBlock("latest"),
    ]);
    const intervalSec = Number(interval);
    setInfo({
      claimAmount,
      intervalSec,
      nextClaimAt: Number(last) === 0 ? 0 : Number(last) + intervalSec,
    });
    if (block) setClockOffset(Number(block.timestamp) - Date.now() / 1000);
  }, [contracts, account, provider]);

  useEffect(() => {
    load().catch(() => setNotice({ kind: "error", text: "No se pudo leer el faucet." }));
  }, [load, setNotice]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000 + clockOffset), 1000);
    return () => clearInterval(t);
  }, [clockOffset]);

  const remaining = info ? Math.max(0, info.nextClaimAt - now) : null;
  const canClaim = remaining !== null && remaining <= 0;

  async function claim() {
    if (!contracts || !info) return;
    const ok = await runTx("Reclamando RUNE...", async () => {
      const tx = await contracts.rune.claim();
      setLastHash(tx.hash);
      txlog.add("Reclamo de RUNE", tx.hash);
      await tx.wait();
      return true;
    });
    if (ok) {
      setNotice({ kind: "ok", text: `Recibiste ${formatRune(info.claimAmount)}.` });
      await refreshBalance();
      await load();
    }
  }

  return (
    <section className="panel-block">
      <h3>Cofre de RUNE</h3>
      <div className="balance">
        <img src={asset("coin")} alt="" className="coin-big" />
        <div>
          <span className="balance-label">Saldo</span>
          <span className="balance-value">{formatRune(runeBalance)}</span>
        </div>
      </div>

      {info ? (
        <p className="muted">
          Puedes reclamar {formatRune(info.claimAmount)} cada {Math.round(info.intervalSec / 3600)} horas.
        </p>
      ) : (
        <Loading text="Leyendo el faucet..." />
      )}

      {remaining !== null && (
        <p className={`countdown ${canClaim ? "ready" : ""}`} aria-live="polite">
          {canClaim ? "¡Ya puedes reclamar!" : `Próximo reclamo en ${formatDuration(remaining)}`}
        </p>
      )}

      <button className="btn primary wide" onClick={claim} disabled={!canClaim || busy !== null}>
        {busy === "Reclamando RUNE..." ? "Reclamando..." : "Reclamar RUNE"}
      </button>

      {lastHash && (
        <p className="tx-line">
          Última transacción: <TxLink hash={lastHash} />
        </p>
      )}
    </section>
  );
}

function Inventory() {
  const { account, contracts, busy, setNotice } = useWallet();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!contracts || !account) return;
    setLoading(true);
    try {
      const [ids, listings] = await Promise.all([
        fetchOwnedIds(contracts.items, account),
        fetchListings(contracts.marketplace, contracts.items),
      ]);
      const listed = new Set(listings.map((l) => l.tokenId.toString()));
      const views = await Promise.all(ids.map((id) => loadItemView(contracts.items, id)));
      setRows(views.map((v) => ({ ...v, listed: listed.has(v.tokenId.toString()) })));
    } catch {
      setNotice({ kind: "error", text: "No se pudo leer tu inventario. Pulsa Actualizar para intentarlo de nuevo." });
    } finally {
      setLoading(false);
    }
  }, [contracts, account, setNotice]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="panel-block">
      <div className="block-head">
        <h3>Inventario{rows ? ` (${rows.length})` : ""}</h3>
        <button className="btn small" onClick={load} disabled={loading || busy !== null}>
          {loading ? "Cargando..." : "Actualizar"}
        </button>
      </div>

      {rows === null ? (
        <Loading text="Abriendo el baúl..." />
      ) : rows.length === 0 ? (
        <p className="empty-state">Tu baúl está vacío. Ve a la Forja y crea tu primer objeto.</p>
      ) : (
        <div className="item-grid">
          {rows.map((r) => (
            <ItemCard key={r.tokenId.toString()} item={r}>
              <span className={`tag ${r.listed ? "tag-sale" : ""}`}>{r.listed ? "En venta" : "En tu baúl"}</span>
            </ItemCard>
          ))}
        </div>
      )}
    </section>
  );
}

const MINT_LABEL = "Generando RUNE...";

/** Owner-only: mints any amount of RUNE to any address (RuneToken.mint). Hidden for everyone else. */
function RuneGenerator() {
  const { account, contracts, refreshBalance, runTx, busy, setNotice } = useWallet();
  const txlog = useTxLog();
  const [isOwner, setIsOwner] = useState(false);
  const [to, setTo] = useState("");
  const [amountInput, setAmountInput] = useState("100");
  const [lastHash, setLastHash] = useState<string | null>(null);

  useEffect(() => {
    if (!contracts || !account) return;
    let cancelled = false;
    (contracts.rune.owner() as Promise<string>)
      .then((owner) => {
        if (!cancelled) setIsOwner(owner.toLowerCase() === account.toLowerCase());
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contracts, account]);

  useEffect(() => {
    if (account) setTo(account);
  }, [account]);

  if (!isOwner) return null;

  async function mint(e: FormEvent) {
    e.preventDefault();
    if (!contracts) return;
    const recipient = to.trim();
    if (!isAddress(recipient)) {
      setNotice({ kind: "error", text: "La dirección de destino no es válida." });
      return;
    }
    let amount: bigint;
    try {
      amount = parseUnits(amountInput.replace(",", ".") || "0", RUNE_DECIMALS);
    } catch {
      setNotice({ kind: "error", text: "La cantidad no es válida." });
      return;
    }
    if (amount <= 0n) {
      setNotice({ kind: "error", text: "La cantidad debe ser mayor que cero." });
      return;
    }
    const ok = await runTx(MINT_LABEL, async () => {
      const tx = await contracts.rune.mint(recipient, amount);
      setLastHash(tx.hash);
      txlog.add(`Generación de ${formatRune(amount)}`, tx.hash);
      await tx.wait();
      return true;
    });
    if (ok) {
      setNotice({ kind: "ok", text: `Generaste ${formatRune(amount)}.` });
      await refreshBalance();
    }
  }

  const busyNow = busy !== null;
  return (
    <section className="panel-block">
      <h3>Generador de RUNE</h3>
      <p className="muted">Solo el dueño del contrato ve este panel. Crea RUNE para cualquier dirección.</p>
      <form className="list-form" onSubmit={mint}>
        <label className="price-field">
          Destino
          <span className="input-wrap wide-input">
            <input
              spellCheck={false}
              placeholder="0x..."
              value={to}
              onChange={(e) => setTo(e.target.value)}
              disabled={busyNow}
            />
          </span>
        </label>
        <label className="price-field">
          Cantidad de RUNE
          <span className="input-wrap">
            <img src={asset("coin")} alt="" />
            <input
              inputMode="decimal"
              placeholder="100"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              disabled={busyNow}
            />
          </span>
        </label>
        <button className="btn primary wide" type="submit" disabled={busyNow}>
          {busy === MINT_LABEL ? "Generando..." : "Generar RUNE"}
        </button>
      </form>
      {lastHash && (
        <p className="tx-line">
          Última transacción: <TxLink hash={lastHash} />
        </p>
      )}
    </section>
  );
}

export function House() {
  return (
    <div className="house">
      <div className="house-side">
        <Faucet />
        <RuneGenerator />
      </div>
      <Inventory />
    </div>
  );
}
