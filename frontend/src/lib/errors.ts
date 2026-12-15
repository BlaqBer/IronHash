import { id } from "ethers";

// Custom errors from our contracts and from OpenZeppelin, with plain Spanish messages.
// Selectors are computed from the signatures so they can be matched against raw revert data
// when the error does not come with a decoded name (e.g. burnFrom revert bubbling through forge()).
const MESSAGES: Record<string, string> = {
  "ClaimTooSoon(uint256)": "Todavía no puedes reclamar. Espera a que termine el contador.",
  "ERC20InsufficientBalance(address,uint256,uint256)": "No tienes suficiente RUNE.",
  "ERC20InsufficientAllowance(address,uint256,uint256)":
    "Falta el approve de RUNE. Aprueba el gasto antes de continuar.",
  "ERC721InsufficientApproval(address,uint256)":
    "Falta el approve del NFT. Apruébalo antes de listarlo.",
  "NotApproved(uint256)": "Falta el approve del NFT. Apruébalo antes de listarlo.",
  "NotOwner(uint256,address)": "No eres el dueño de este NFT.",
  "AlreadyListed(uint256)": "Este NFT ya está en el mercado.",
  "ListingNotFound(uint256)": "Este listado ya no existe.",
  "NotSeller(uint256,address)": "Solo el vendedor puede cancelar este listado.",
  "SelfPurchase()": "No puedes comprar tu propio listado.",
  "StaleListing(uint256,address,address)":
    "El NFT ya cambió de dueño. El listado ya no es válido.",
  "ZeroPrice()": "El precio debe ser mayor que cero.",
  "UnknownRequest(uint256)": "La forja no se encontró en el contrato.",
  "NotRefundable(uint256)":
    "Esta forja no se puede reembolsar: sigue esperando a Chainlink o ya se resolvió.",
};

const SELECTORS = new Map<string, string>(
  Object.entries(MESSAGES).map(([sig, msg]) => [id(sig).slice(0, 10), msg]),
);

// Errors that carry a decoded name (ethers v6 `error.revert.name`) use these names.
const BY_NAME = new Map<string, string>(
  Object.entries(MESSAGES).map(([sig, msg]) => [sig.split("(")[0], msg]),
);

function findRevertData(e: unknown): string | undefined {
  const anyE = e as { data?: unknown; error?: { data?: unknown } };
  const candidates = [anyE?.data, anyE?.error?.data];
  for (const c of candidates) {
    if (typeof c === "string" && c.startsWith("0x") && c.length >= 10) return c;
  }
  return undefined;
}

/** Turns any error thrown by a wallet, provider or contract call into a message the user can act on. */
export function describeError(e: unknown): string {
  const anyE = e as {
    code?: string | number;
    revert?: { name?: string };
    shortMessage?: string;
    message?: string;
    info?: { error?: { code?: number } };
  };

  // User rejected in MetaMask (EIP-1193 4001 or ethers ACTION_REJECTED).
  if (anyE?.code === "ACTION_REJECTED" || anyE?.code === 4001 || anyE?.info?.error?.code === 4001) {
    return "Rechazaste la transacción en MetaMask.";
  }

  if (anyE?.code === "INSUFFICIENT_FUNDS") {
    return "No tienes ETH de Sepolia para pagar el gas.";
  }

  if (anyE?.revert?.name && BY_NAME.has(anyE.revert.name)) {
    return BY_NAME.get(anyE.revert.name)!;
  }

  const data = findRevertData(e);
  if (data) {
    const msg = SELECTORS.get(data.slice(0, 10).toLowerCase());
    if (msg) return msg;
  }

  if (anyE?.shortMessage) return `La transacción falló: ${anyE.shortMessage}`;
  if (anyE?.message) return `Error: ${anyE.message}`;
  return "Ocurrió un error inesperado.";
}
