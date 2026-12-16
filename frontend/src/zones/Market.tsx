import { useCallback, useEffect, useState } from "react";
import { parseUnits } from "ethers";
import { ADDRESSES, RUNE_DECIMALS } from "../config";
import { useWallet } from "../lib/wallet";
import { useTxLog } from "../lib/txlog";
import { formatRune, shortAddress } from "../lib/format";
import { fetchListings, fetchOwnedIds, loadItemView, type ItemView, type ListingView } from "../lib/data";
import { ItemCard, Loading, TxLink, asset } from "../ui";

interface ListingRow extends ListingView {
  item: ItemView;
}

type Tab = "comprar" | "vender";

export function Market() {
  const { account, contracts, runeBalance, runTx, busy, setNotice, refreshBalance } = useWallet();
  const txlog = useTxLog();
  // runeBalance is read from the wallet context to block purchases the wallet cannot pay for.
  const [tab, setTab] = useState<Tab>("comprar");
  const [listings, setListings] = useState<ListingRow[] | null>(null);
  const [ownedFree, setOwnedFree] = useState<ItemView[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [hashes, setHashes] = useState<{ label: string; hash: string }[]>([]);

  const addHash = (label: string, hash: string) => setHashes((h) => [{ label, hash }, ...h].slice(0, 6));

  const load = useCallback(async () => {
    if (!contracts || !account) return;
    setLoading(true);
    try {
      const [raw, owned] = await Promise.all([
        fetchListings(contracts.marketplace, contracts.items),
        fetchOwnedIds(contracts.items, account),
      ]);
      const rows = await Promise.all(
        raw.map(async (l) => ({ ...l, item: await loadItemView(contracts.items, l.tokenId) })),
      );
      setListings(rows);
      const listedIds = new Set(raw.map((l) => l.tokenId.toString()));
      const free = owned.filter((id) => !listedIds.has(id.toString()));
      setOwnedFree(await Promise.all(free.map((id) => loadItemView(contracts.items, id))));
      setSelected((s) => (free.some((id) => id.toString() === s) ? s : (free[0]?.toString() ?? "")));
    } catch {
      setNotice({ kind: "error", text: "No se pudo leer el mercado. Pulsa Actualizar para intentarlo de nuevo." });
    } finally {
      setLoading(false);
    }
  }, [contracts, account, setNotice]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sends one transaction under the busy lock and records its hash. Returns true when mined. */
  async function send(label: string, make: () => Promise<{ hash: string; wait: () => Promise<unknown> }>) {
    const ok = await runTx(label, async () => {
      const tx = await make();
      addHash(label, tx.hash);
      txlog.add(label.replace("...", ""), tx.hash);
      await tx.wait();
      return true;
    });
    return ok === true;
  }

  async function list() {
    if (!contracts || !account || selected === "") return;
    const c = contracts;
    let price: bigint;
    try {
      price = parseUnits(priceInput.replace(",", ".") || "0", RUNE_DECIMALS);
    } catch {
      setNotice({ kind: "error", text: "El precio no es válido. Escríbelo en RUNE, por ejemplo 25." });
      return;
    }
    if (price <= 0n) {
      setNotice({ kind: "error", text: "El precio debe ser mayor que cero." });
      return;
    }
    const tokenId = BigInt(selected);

    const approvedForMarket =
      ((await c.items.getApproved(tokenId)) as string).toLowerCase() === ADDRESSES.marketplace.toLowerCase() ||
      ((await c.items.isApprovedForAll(account, ADDRESSES.marketplace)) as boolean);
    if (!approvedForMarket) {
      const approved = await send("Aprobando objeto...", () => c.items.approve(ADDRESSES.marketplace, tokenId));
      if (!approved) return;
    }

    const listed = await send("Listando objeto...", () => c.marketplace.list(tokenId, price));
    if (listed) {
      setNotice({ kind: "ok", text: `Pusiste a la venta el objeto #${selected} por ${formatRune(price)}.` });
      setPriceInput("");
      await load();
    }
  }

  async function cancel(row: ListingRow) {
    if (!contracts) return;
    const ok = await send("Cancelando venta...", () => contracts.marketplace.cancel(row.tokenId));
    if (ok) {
      setNotice({ kind: "ok", text: `Retiraste del mercado el objeto #${row.tokenId.toString()}.` });
      await load();
    }
  }

  async function buy(row: ListingRow) {
    if (!contracts || !account) return;
    const c = contracts;
    if (runeBalance < row.price) {
      setNotice({ kind: "error", text: `No tienes suficiente RUNE. Este objeto cuesta ${formatRune(row.price)}.` });
      return;
    }
    const allowance = (await c.rune.allowance(account, ADDRESSES.marketplace)) as bigint;
    if (allowance < row.price) {
      const approved = await send("Aprobando RUNE...", () => c.rune.approve(ADDRESSES.marketplace, row.price));
      if (!approved) return;
    }
    const bought = await send("Comprando...", () => c.marketplace.buy(row.tokenId));
    if (bought) {
      setNotice({ kind: "ok", text: `¡Compraste el objeto #${row.tokenId.toString()}!` });
      await refreshBalance();
      await load();
    }
  }

  const busyNow = busy !== null;
  const me = account?.toLowerCase();
  const forSale = listings?.filter((l) => l.seller.toLowerCase() !== me) ?? [];
  const mine = listings?.filter((l) => l.seller.toLowerCase() === me) ?? [];

  return (
    <div className="market">
      <div className="block-head">
        <div className="tabs" role="tablist" aria-label="Mercado">
          {(["comprar", "vender"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              className={`tab ${tab === t ? "active" : ""}`}
              onClick={() => setTab(t)}
            >
              {t === "comprar" ? "Comprar" : "Vender"}
            </button>
          ))}
        </div>
        <button className="btn small" onClick={load} disabled={loading || busyNow}>
          {loading ? "Cargando..." : "Actualizar"}
        </button>
      </div>

      <p className="muted small">Precio fijo en RUNE. Cada venta deja un 2,5 % a la tesorería de la aldea.</p>

      {listings === null ? (
        <Loading text="El mercader coloca su género..." />
      ) : tab === "comprar" ? (
        forSale.length === 0 ? (
          <p className="empty-state">No hay objetos de otros jugadores a la venta. Vuelve más tarde.</p>
        ) : (
          <div className="item-grid">
            {forSale.map((row) => {
              const short = runeBalance < row.price;
              return (
                <ItemCard key={row.tokenId.toString()} item={row.item}>
                  <span className="price">
                    <img src={asset("coin")} alt="" /> {formatRune(row.price)}
                  </span>
                  <span className="seller">Vende {shortAddress(row.seller)}</span>
                  <button
                    className="btn primary small"
                    onClick={() => buy(row)}
                    disabled={busyNow}
                    title={short ? "No tienes suficiente RUNE" : undefined}
                  >
                    Comprar
                  </button>
                </ItemCard>
              );
            })}
          </div>
        )
      ) : (
        <>
          <section className="panel-block">
            <h3>Poner a la venta</h3>
            {ownedFree.length === 0 ? (
              <p className="empty-state">No tienes objetos libres para vender.</p>
            ) : (
              <form
                className="list-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  list();
                }}
              >
                <p className="small">1. Elige un objeto de tu inventario:</p>
                <div className="item-grid compact">
                  {ownedFree.map((item) => (
                    <ItemCard
                      key={item.tokenId.toString()}
                      item={item}
                      selected={selected === item.tokenId.toString()}
                      onSelect={() => !busyNow && setSelected(item.tokenId.toString())}
                    />
                  ))}
                </div>
                <label className="price-field">
                  2. Precio en RUNE
                  <span className="input-wrap">
                    <img src={asset("coin")} alt="" />
                    <input
                      inputMode="decimal"
                      placeholder="25"
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      disabled={busyNow}
                    />
                  </span>
                </label>
                <button className="btn primary wide" type="submit" disabled={busyNow || selected === ""}>
                  Vender objeto #{selected || "?"}
                </button>
              </form>
            )}
          </section>

          <section className="panel-block">
            <h3>Tus objetos en venta</h3>
            {mine.length === 0 ? (
              <p className="empty-state">No tienes nada a la venta.</p>
            ) : (
              <div className="item-grid">
                {mine.map((row) => (
                  <ItemCard key={row.tokenId.toString()} item={row.item}>
                    <span className="price">
                      <img src={asset("coin")} alt="" /> {formatRune(row.price)}
                    </span>
                    <button className="btn danger small" onClick={() => cancel(row)} disabled={busyNow}>
                      Cancelar venta
                    </button>
                  </ItemCard>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {hashes.length > 0 && (
        <ul className="tx-list">
          {hashes.map((h) => (
            <li key={h.hash}>
              {h.label.replace("...", "")}: <TxLink hash={h.hash} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
