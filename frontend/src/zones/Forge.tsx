import { useCallback, useEffect, useRef, useState } from "react";
import type { ContractEventPayload, DeferredTopicFilter, EventLog } from "ethers";
import { ADDRESSES, DEPLOY_BLOCK, RARITY_KEYS } from "../config";
import { useWallet, type Contracts } from "../lib/wallet";
import { useTxLog } from "../lib/txlog";
import { formatDuration, formatRune } from "../lib/format";
import { fetchOwnedIds, loadItemView, queryRecentFilter, type ItemView } from "../lib/data";
import { loadItemMeta, type ItemMeta } from "../lib/metadata";
import { RARITY_KEY, RARITY_LABEL, type Rarity } from "../lib/rarity";
import { ItemThumb, Loading, RarityText, TxLink, asset, itemName } from "../ui";

interface Revealed extends ItemView {
  forgeHash: string;
  mintHash: string;
}

type Listener = { c: Contracts; filter: DeferredTopicFilter; handler: (...args: unknown[]) => void };

/** A forge whose VRF callback reverted: its 10 RUNE are still in escrow and can be refunded. */
interface FailedForge {
  requestId: bigint;
  forgeHash: string;
}

const APPROVE_LABEL = "Aprobando 10 RUNE...";
const FORGE_LABEL = "Forjando...";
const REFUND_LABEL = "Recuperando 10 RUNE...";

const RARITY_TIERS: { rarity: Rarity; key: (typeof RARITY_KEYS)[number]; chance: string }[] = [
  { rarity: 0, key: "common", chance: "60% prob." },
  { rarity: 1, key: "rare", chance: "25% prob." },
  { rarity: 2, key: "epic", chance: "12% prob." },
  { rarity: 3, key: "legendary", chance: "3% prob." },
];

interface CatalogEntry extends ItemMeta {
  rarity: Rarity;
  key: string;
  chance: string;
}
// How often a pending forge is checked on-chain: ItemForged logs since the forge block, then
// isRefundable. Both are free reads. The contract.on listener alone is not enough: with
// MetaMask it relies on node-side filters that can expire silently, so the event is missed.
const RESULT_POLL_MS = 6_000;

/** Reads the VRF request id from the ForgeRequested log of a forge() receipt. */
function requestIdFromReceipt(c: Contracts, logs: readonly { topics: readonly string[]; data: string }[]) {
  for (const log of logs) {
    try {
      const parsed = c.items.interface.parseLog(log);
      if (parsed?.name === "ForgeRequested") return parsed.args.requestId as bigint;
    } catch {
      // Logs of RuneToken or the VRF coordinator: not ours.
    }
  }
  return null;
}

/**
 * Se mantiene montado mientras la wallet está lista, aunque el cuadro de diálogo esté cerrado,
 * para no perder el evento ItemForged que llega minutos después.
 */
export function Forge({ onPendingChange }: { onPendingChange?: (pending: boolean) => void }) {
  const { account, contracts, runeBalance, runTx, busy, setNotice, refreshBalance } = useWallet();
  const txlog = useTxLog();
  const [approveHash, setApproveHash] = useState<string | null>(null);
  const [forgeHash, setForgeHash] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [result, setResult] = useState<Revealed | null>(null);
  const [cost, setCost] = useState<bigint | null>(null);
  const [allowance, setAllowance] = useState<bigint | null>(null);
  const [failed, setFailed] = useState<FailedForge[]>([]);
  const [showCatalog, setShowCatalog] = useState(false);
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const listenerRef = useRef<Listener | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function stopListening() {
    const l = listenerRef.current;
    if (l) l.c.items.off(l.filter, l.handler);
    listenerRef.current = null;
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  }

  // Stop listening when the wallet session goes away.
  useEffect(() => stopListening, []);

  // Solo lectura: coste y allowance, para mostrar los dos pasos.
  const readAllowance = useCallback(async () => {
    if (!contracts || !account) return;
    const [c, a] = await Promise.all([
      contracts.items.FORGE_COST() as Promise<bigint>,
      contracts.rune.allowance(account, ADDRESSES.items) as Promise<bigint>,
    ]);
    setCost(c);
    setAllowance(a);
  }, [contracts, account]);

  useEffect(() => {
    readAllowance().catch(() => undefined);
  }, [readAllowance]);

  // Forges of this account whose callback reverted, e.g. before a page reload. Read-only.
  useEffect(() => {
    if (!contracts || !account) return;
    let cancelled = false;
    (async () => {
      const logs = await queryRecentFilter(
        contracts.items,
        contracts.items.filters.ForgeRequested(null, account),
        DEPLOY_BLOCK,
      );
      const found: FailedForge[] = [];
      for (const log of logs) {
        const requestId = (log as unknown as { args: { requestId: bigint } }).args.requestId;
        if ((await contracts.items.isRefundable(requestId)) as boolean) {
          found.push({ requestId, forgeHash: log.transactionHash });
        }
      }
      if (!cancelled) setFailed(found);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contracts, account]);

  const waiting = pending && !result;
  useEffect(() => onPendingChange?.(waiting), [waiting, onPendingChange]);

  useEffect(() => {
    if (!waiting) {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1_000);
    return () => clearInterval(timer);
  }, [waiting]);

  async function forge() {
    if (!contracts || !account) return;
    const c = contracts;
    const cost = (await c.items.FORGE_COST()) as bigint;

    if (runeBalance < cost) {
      setNotice({
        kind: "error",
        text: `No tienes suficiente RUNE. Necesitas ${formatRune(cost)}. Reclama más en tu Casa.`,
      });
      return;
    }

    const allowance = (await c.rune.allowance(account, ADDRESSES.items)) as bigint;
    if (allowance < cost) {
      const approved = await runTx(APPROVE_LABEL, async () => {
        const tx = await c.rune.approve(ADDRESSES.items, cost);
        setApproveHash(tx.hash);
        txlog.add("Approve de 10 RUNE a la Forja", tx.hash);
        await tx.wait();
        return true;
      });
      await readAllowance().catch(() => undefined);
      if (!approved) return;
    }

    // The mint comes later from the VRF callback, so ItemForged is watched for this account.
    let forgeTxHash = "";
    let forgeBlock = DEPLOY_BLOCK;
    let requestId: bigint | null = null;
    let settled = false; // the listener and the poll can both see the mint: handle it once
    const filter = c.items.filters.ItemForged(null, account);
    const onForged = async (tokenId: bigint, rarity: bigint, mintHash: string) => {
      if (settled) return;
      settled = true;
      stopListening();
      try {
        const view = await loadItemView(c.items, tokenId, Number(rarity) as Rarity);
        setResult({ ...view, forgeHash: forgeTxHash, mintHash });
      } catch {
        setResult({
          tokenId,
          tokenUri: "",
          rarity: Number(rarity) as Rarity,
          forgeHash: forgeTxHash,
          mintHash,
        });
      }
      setPending(false);
      if (mintHash) txlog.add(`Acuñación del objeto #${tokenId.toString()}`, mintHash);
      setNotice({ kind: "ok", text: `¡Forjaste el objeto #${tokenId.toString()}!` });
      refreshBalance().catch(() => undefined);
    };
    const handler = (...args: unknown[]) => {
      const [tokenId, , rarity] = args as [bigint, string, bigint];
      const event = args[args.length - 1] as ContractEventPayload;
      void onForged(tokenId, rarity, event.log.transactionHash);
    };

    setResult(null);
    setForgeHash(null);
    const ownedBefore = new Set((await fetchOwnedIds(c.items, account).catch(() => [])).map((x) => x.toString()));
    const sent = await runTx(FORGE_LABEL, async () => {
      const tx = await c.items.forge();
      forgeTxHash = tx.hash;
      setForgeHash(tx.hash);
      txlog.add("Forja (10 RUNE en depósito)", tx.hash);
      const receipt = await tx.wait();
      requestId = receipt ? requestIdFromReceipt(c, receipt.logs) : null;
      forgeBlock = receipt?.blockNumber ?? DEPLOY_BLOCK;
      return true;
    });
    if (!sent) return;

    c.items.on(filter, handler);
    listenerRef.current = { c, filter, handler };
    // Poll the chain for the outcome: the mint (ItemForged) or a reverted callback (refundable).
    {
      const id = requestId;
      pollRef.current = setInterval(async () => {
        if (settled) return;
        try {
          const minted = (await queryRecentFilter(c.items, filter, forgeBlock).catch(() => [])) as EventLog[];
          if (minted.length > 0) {
            const ev = minted[minted.length - 1];
            await onForged(ev.args.tokenId as bigint, ev.args.rarity as bigint, ev.transactionHash);
            return;
          }
          // Fallback if the wallet RPC fails or delays eth_getLogs: detect new tokenId from storage.
          const currentIds = await fetchOwnedIds(c.items, account);
          const newId = currentIds.find((tid) => !ownedBefore.has(tid.toString()));
          if (newId !== undefined) {
            const rarity = (await c.items.rarityOf(newId)) as bigint;
            await onForged(newId, rarity, "");
            return;
          }
          if (id === null || !((await c.items.isRefundable(id)) as boolean)) return;
        } catch {
          return; // RPC hiccup: try again on the next tick.
        }
        if (settled || id === null) return;
        settled = true;
        stopListening();
        setPending(false);
        setFailed((list) =>
          list.some((f) => f.requestId === id) ? list : [...list, { requestId: id, forgeHash: forgeTxHash }],
        );
        setNotice({
          kind: "error",
          text: "La forja falló: Chainlink respondió pero el objeto no se pudo acuñar. Recupera tus 10 RUNE abajo.",
        });
      }, RESULT_POLL_MS);
    }
    setPending(true);
    refreshBalance().catch(() => undefined);
    readAllowance().catch(() => undefined);
  }

  async function refund(f: FailedForge) {
    if (!contracts) return;
    const c = contracts;
    const done = await runTx(REFUND_LABEL, async () => {
      const tx = await c.items.refund(f.requestId);
      txlog.add("Reembolso de 10 RUNE", tx.hash);
      await tx.wait();
      return true;
    });
    if (!done) return;
    setFailed((list) => list.filter((x) => x.requestId !== f.requestId));
    refreshBalance().catch(() => undefined);
    setNotice({ kind: "ok", text: "Recuperaste tus 10 RUNE." });
  }

  async function toggleCatalog() {
    const next = !showCatalog;
    setShowCatalog(next);
    if (!next || catalog || catalogLoading || !contracts) return;
    setCatalogLoading(true);
    try {
      const baseURI = (await contracts.items.baseURI()) as string;
      const entries = await Promise.all(
        RARITY_TIERS.map(async (tier) => {
          const meta = await loadItemMeta(`${baseURI}${tier.key}.json`, tier.rarity);
          return { ...meta, ...tier };
        }),
      );
      setCatalog(entries);
    } catch {
      setNotice({ kind: "error", text: "No se pudo cargar el catálogo de rarezas desde IPFS." });
    } finally {
      setCatalogLoading(false);
    }
  }

  const approving = busy === APPROVE_LABEL;
  const hammering = busy === FORGE_LABEL || waiting;
  const disabled = busy !== null || waiting;
  const approvedEnough = cost !== null && allowance !== null && allowance >= cost;
  const rarityKey = result?.rarity === undefined ? "unknown" : RARITY_KEY[result.rarity];

  return (
    <div className="forge">
      <p className="muted">
        El herrero cobra 10 RUNE por golpe de martillo. La rareza la decide Chainlink VRF, así que el objeto llega
        cuando el número aleatorio aparece en la cadena.
      </p>

      <ol className="steps">
        <li className={approvedEnough ? "done" : approving ? "active" : ""}>
          <span className="step-n">1</span> Aprobar 10 RUNE
          {approvedEnough && <span className="check"> ✓</span>}
        </li>
        <li className={hammering ? "active" : result ? "done" : ""}>
          <span className="step-n">2</span> Forjar
          {result && <span className="check"> ✓</span>}
        </li>
      </ol>

      <div className={`anvil-stage ${hammering ? "working" : ""} ${result ? `revealed r-${rarityKey}` : ""}`}>
        {result ? (
          <div className="reveal" aria-live="polite">
            <div className="reveal-burst" aria-hidden />
            <ItemThumb item={result} />
            <p className="reveal-name">{itemName(result)}</p>
            <p className="reveal-rarity">
              <RarityText rarity={result.rarity} />
            </p>
          </div>
        ) : (
          <>
            <div className="anvil-wrap" aria-hidden>
              <span className="hammer" style={{ backgroundImage: `url(${asset("hammer")})` }} />
              <img className="anvil" src={asset("anvil")} alt="" />
              <span className="spark s1" />
              <span className="spark s2" />
              <span className="spark s3" />
              <span className="spark s4" />
            </div>
            <p className="stage-text" aria-live="polite">
              {hammering
                ? "Forjando... esto puede tardar unos minutos"
                : approving
                  ? "Aprobando 10 RUNE..."
                  : "El yunque espera."}
            </p>
            {waiting && (
              <p className="muted small">
                Tiempo transcurrido: {formatDuration(elapsedSec)} · Chainlink VRF suele tardar ~30–90 s (3
                confirmaciones). Puedes salir de la forja: te avisaremos cuando esté listo.
              </p>
            )}
          </>
        )}
      </div>

      <button className="btn primary wide" onClick={forge} disabled={disabled}>
        {hammering
          ? "Forjando..."
          : approving
            ? "Aprobando..."
            : result
              ? "Forjar otro (10 RUNE)"
              : approvedEnough
                ? "Forjar (10 RUNE)"
                : "Aprobar y forjar (10 RUNE)"}
      </button>

      <div className="block-head">
        <span className="muted small">Rareza decidida al azar por Chainlink VRF.</span>
        <button type="button" className="btn ghost small" onClick={toggleCatalog}>
          {showCatalog ? "Ocultar posibles objetos" : "Ver posibles objetos"}
        </button>
      </div>

      {showCatalog && (
        <section className="panel-block">
          <h3>Catálogo de la Forja (IPFS)</h3>
          {catalogLoading || !catalog ? (
            <Loading text="Consultando metadatos en IPFS..." />
          ) : (
            <div className="item-grid">
              {catalog.map((entry) => (
                <div key={entry.key} className={`item-card r-${entry.key}`}>
                  <div className="item-pick">
                    {entry.imageUrl ? (
                      <img className="thumb" src={entry.imageUrl} alt={entry.name ?? RARITY_LABEL[entry.rarity]} loading="lazy" />
                    ) : (
                      <div className="thumb empty">?</div>
                    )}
                    <span className="item-name">{entry.name ?? `Objeto ${RARITY_LABEL[entry.rarity]}`}</span>
                    <RarityText rarity={entry.rarity} />
                  </div>
                  <div className="item-foot">
                    <span className="tag">{entry.chance}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {failed.length > 0 && (
        <div className="forge-failed" role="alert">
          <p>
            {failed.length === 1
              ? "Una forja falló y no se acuñó el objeto."
              : `${failed.length} forjas fallaron y no se acuñaron los objetos.`}{" "}
            Tus RUNE siguen guardados en la forja.
          </p>
          <ul>
            {failed.map((f) => (
              <li key={f.requestId.toString()}>
                <button className="btn small" onClick={() => refund(f)} disabled={busy !== null}>
                  {busy === REFUND_LABEL ? "Recuperando..." : "Recuperar 10 RUNE"}
                </button>
                <TxLink hash={f.forgeHash} label="Ver forja" />
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="tx-list">
        {approveHash && (
          <li>
            Approve de RUNE: <TxLink hash={approveHash} />
          </li>
        )}
        {forgeHash && (
          <li>
            Forja: <TxLink hash={forgeHash} />
          </li>
        )}
        {result?.mintHash && (
          <li>
            Acuñación: <TxLink hash={result.mintHash} />
          </li>
        )}
      </ul>
    </div>
  );
}
