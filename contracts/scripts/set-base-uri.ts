import "dotenv/config";
import { readFileSync } from "node:fs";
import { network } from "hardhat";

// Changes IronHashItems.baseURI on Sepolia (owner only). Every token, existing and future,
// then resolves to <baseURI><common|rare|epic|legendary>.json. Before sending, it checks
// that common.json is reachable through the gateway, so a wrong CID is caught early.
//
//   PowerShell: $env:NEW_BASE_URI="ipfs://<CID>/"; npx hardhat run scripts/set-base-uri.ts
//   Bash:       NEW_BASE_URI=ipfs://<CID>/ npx hardhat run scripts/set-base-uri.ts
//
// Never prints the private key or the full RPC URL.

const DEPLOYMENT = "ironhash-v5";
const GATEWAY = "https://gateway.pinata.cloud/ipfs/";
const EXPLORER = "https://sepolia.etherscan.io/tx/";

const rpcUrl = process.env.SEPOLIA_RPC_URL ?? "";
const privateKey = process.env.SEPOLIA_PRIVATE_KEY ?? "";

function redact(message: string): string {
  let out = message;
  for (const secret of [rpcUrl, privateKey]) {
    if (secret) out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

try {
  // 1. The new base URI, from the environment.
  const newBaseURI = process.env.NEW_BASE_URI ?? "";
  if (!/^ipfs:\/\/[a-zA-Z0-9]+\/$/.test(newBaseURI)) {
    throw new Error('Set NEW_BASE_URI to ipfs://<CID>/ (with the trailing "/")');
  }

  // 2. Off-chain check: the metadata must exist before the contract points to it.
  const probe = GATEWAY + newBaseURI.slice("ipfs://".length) + "common.json";
  const res = await fetch(probe);
  if (!res.ok) {
    throw new Error(`${probe} answered HTTP ${res.status}: is common.json in that folder?`);
  }
  const meta = (await res.json()) as { name?: string; image?: string };
  console.log("common.json OK:", meta.name, "->", meta.image);

  // 3. The contract address, from the Ignition deployment.
  const addresses = JSON.parse(
    readFileSync(
      new URL(`../ignition/deployments/${DEPLOYMENT}/deployed_addresses.json`, import.meta.url),
      "utf8",
    ),
  ) as Record<string, string>;
  const itemsKey = Object.keys(addresses).find((k) => k.endsWith("#IronHashItems"));
  if (!itemsKey) throw new Error(`No IronHashItems in deployment ${DEPLOYMENT}`);
  const itemsAddress = addresses[itemsKey];

  // 4. Connect, get a typed contract instance and read the current state.
  const { ethers } = await network.create({ network: "sepolia", chainType: "l1" });
  const [signer] = await ethers.getSigners();
  const items = await ethers.getContractAt("IronHashItems", itemsAddress, signer);

  const [current, owner] = await Promise.all([items.baseURI(), items.owner()]);
  console.log("IronHashItems:", itemsAddress);
  console.log("Current base: ", current);
  if (owner.toLowerCase() !== signer.address.toLowerCase()) {
    throw new Error(`Only the owner (${owner}) can change the base URI`);
  }

  if (current === newBaseURI) {
    console.log("Already set - nothing to do.");
  } else {
    // 5. Write and wait for the transaction to be mined.
    const tx = await items.setBaseURI(newBaseURI);
    console.log("Sent:", EXPLORER + tx.hash);
    const receipt = await tx.wait();
    console.log("Mined in block", receipt?.blockNumber);
    console.log("New base:     ", await items.baseURI());
  }
} catch (error) {
  console.error("Failed:", redact((error as Error).message));
  process.exitCode = 1;
}
