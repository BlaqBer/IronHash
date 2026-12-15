import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/press-start-2p/latin-400.css";
import "./styles.css";
import App from "./App";
import { WalletProvider } from "./lib/wallet";
import { TxLogProvider } from "./lib/txlog";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WalletProvider>
      <TxLogProvider>
        <App />
      </TxLogProvider>
    </WalletProvider>
  </StrictMode>,
);
