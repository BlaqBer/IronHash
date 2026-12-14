import { network } from "hardhat";

// Verifies the Sepolia setup: the RPC answers with the right chainId and the
// wallet derived from SEPOLIA_PRIVATE_KEY can be read. Never prints the
// private key or the full RPC URL.

const SEPOLIA_CHAIN_ID = 11155111n;

const rpcUrl = process.env.SEPOLIA_RPC_URL ?? "";
const privateKey = process.env.SEPOLIA_PRIVATE_KEY ?? "";

function redact(message: string): string {
  let out = message;
  for (const secret of [rpcUrl, privateKey]) {
    if (secret) out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

if (!rpcUrl) {
  console.error("SEPOLIA_RPC_URL is missing in contracts/.env");
  process.exit(1);
}
if (!privateKey) {
  console.error("SEPOLIA_PRIVATE_KEY is missing in contracts/.env");
  process.exit(1);
}
if (!/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
  // Length only: never print the value itself.
  console.error(
    `SEPOLIA_PRIVATE_KEY has an invalid format (length ${privateKey.length}). ` +
      "Expected 0x followed by 64 hex characters.",
  );
  process.exit(1);
}

try {
  const { ethers } = await network.create({
    network: "sepolia",
    chainType: "l1",
  });

  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(
      `RPC chainId is ${chainId}, expected ${SEPOLIA_CHAIN_ID} (Sepolia)`,
    );
  }
  console.log("RPC OK. chainId:", chainId.toString());

  const [signer] = await ethers.getSigners();
  if (!signer) {
    throw new Error("No signer loaded from SEPOLIA_PRIVATE_KEY");
  }

  const balance = await ethers.provider.getBalance(signer.address);
  console.log("Wallet:", signer.address);
  console.log("Balance:", ethers.formatEther(balance), "ETH");
} catch (error) {
  console.error("Check failed:", redact((error as Error).message));
  process.exitCode = 1;
}
