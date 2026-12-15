import { useCallback, useEffect, useState } from "react";
import { useWallet } from "./lib/wallet";
import { TopBar } from "./components/TopBar";
import { Dialog } from "./components/Dialog";
import { VillageMap } from "./game/VillageMap";
import { ZONE_TITLES, type ZoneId } from "./game/world";
import { House } from "./zones/House";
import { Forge } from "./zones/Forge";
import { Market } from "./zones/Market";
import { Tavern } from "./zones/Tavern";
import { WalletGate, asset } from "./ui";

const ICONS: Record<ZoneId, string> = {
  casa: "house",
  forja: "forge",
  mercado: "market",
  taberna: "tavern",
};

/** Aviso flotante sobre el mapa cuando no hay cuadro abierto (p. ej. la forja terminó). */
function Toast() {
  const { notice, setNotice } = useWallet();
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 9000);
    return () => clearTimeout(t);
  }, [notice, setNotice]);
  if (!notice) return null;
  return (
    <div className={`toast ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
      <span>{notice.text}</span>
      <button className="link" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
        ✕
      </button>
    </div>
  );
}

export default function App() {
  const { account, isSepolia, setNotice, busy } = useWallet();
  const [open, setOpen] = useState<ZoneId | null>(null);
  const [forgeWorking, setForgeWorking] = useState(false);
  const ready = account !== null && isSepolia;

  const close = useCallback(() => {
    setOpen(null);
    if (!busy) setNotice(null);
  }, [busy, setNotice]);

  const openZone = useCallback(
    (z: ZoneId) => {
      setNotice(null);
      setOpen(z);
    },
    [setNotice],
  );

  useEffect(() => {
    if (!ready) setForgeWorking(false);
  }, [ready]);

  const zoneContent = (z: ZoneId) => {
    switch (z) {
      case "casa":
        return <House />;
      case "mercado":
        return <Market />;
      case "taberna":
        return <Tavern />;
      default:
        return null;
    }
  };

  return (
    <div className="app">
      <TopBar />
      <main className="world">
        <VillageMap open={open} onOpen={openZone} forgeWorking={forgeWorking} />
        {!open && <Toast />}

        {/* La forja sigue montada aunque se cierre, para recibir ItemForged. */}
        {ready && (
          <Dialog
            title={ZONE_TITLES.forja}
            icon={asset(ICONS.forja)}
            onClose={close}
            hidden={open !== "forja"}
          >
            <Forge onPendingChange={setForgeWorking} />
          </Dialog>
        )}

        {open && (open !== "forja" || !ready) && (
          <Dialog title={ZONE_TITLES[open]} icon={asset(ICONS[open])} onClose={close}>
            {open === "taberna" ? (
              zoneContent(open)
            ) : (
              <WalletGate>{zoneContent(open)}</WalletGate>
            )}
          </Dialog>
        )}
      </main>
    </div>
  );
}
