import "dotenv/config";
import { readFileSync } from "node:fs";
import { network } from "hardhat";

// Changes IronHashItems.callbackGasLimit on Sepolia (owner only). Pending forges keep the
// limit they were requested with; only new forges use the new value.
//
//   PowerShell: $env:CALLBACK_GAS_LIMIT="560000"; npx hardhat run scripts/set-callback-gas-limit.ts
//   Bash:       CALLBACK_GAS_LIMIT=560000 npx hardhat run scripts/set-callback-gas-limit.ts
//
// Never prints the private key or the full RPC URL.

const DEPLOYMENT = "ironhash-v5";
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
  // 1. The new value, from the environment.
  const raw = process.env.CALLBACK_GAS_LIMIT ?? "";
  if (!/^\d+$/.test(raw)) {
    throw new Error("Set CALLBACK_GAS_LIMIT to a whole number, e.g. 560000");
  }
  const newLimit = BigInt(raw);

  // 2. The contract address, from the Ignition deployment (no copy-pasted addresses).
  const addresses = JSON.parse(
    readFileSync(
      new URL(`../ignition/deployments/${DEPLOYMENT}/deployed_addresses.json`, import.meta.url),
      "utf8",
    ),
  ) as Record<string, string>;
  const itemsKey = Object.keys(addresses).find((k) => k.endsWith("#IronHashItems"));
  if (!itemsKey) throw new Error(`No IronHashItems in deployment ${DEPLOYMENT}`);
  const itemsAddress = addresses[itemsKey];

  // 3. Connect to Sepolia. The signer comes from SEPOLIA_PRIVATE_KEY (hardhat.config.ts).
  const { ethers } = await network.create({ network: "sepolia", chainType: "l1" });
  const [signer] = await ethers.getSigners();

  // 4. A typed contract instance: the ABI comes from the compiled artifact (TypeChain),
  //    so items.setCallbackGasLimit(...) is checked by TypeScript.
  const items = await ethers.getContractAt("IronHashItems", itemsAddress, signer);

  // 5. Reads (view functions): free, no transaction, no gas.
  const [current, owner] = await Promise.all([items.callbackGasLimit(), items.owner()]);
  console.log("IronHashItems:", itemsAddress);
  console.log("Signer:       ", signer.address);
  console.log("Current limit:", current.toString());

  if (owner.toLowerCase() !== signer.address.toLowerCase()) {
    throw new Error(`Only the owner (${owner}) can change the limit`);
  }
  if (current === newLimit) {
    console.log("Already set to", newLimit.toString(), "- nothing to do.");
  } else {
    // 6. Write: sends a signed transaction (costs gas) and waits for it to be mined.
    const tx = await items.setCallbackGasLimit(newLimit);
    console.log("Sent:", EXPLORER + tx.hash);
    const receipt = await tx.wait();
    console.log("Mined in block", receipt?.blockNumber);

    // 7. Read again to confirm the new state on-chain.
    console.log("New limit:    ", (await items.callbackGasLimit()).toString());
  }
} catch (error) {
  console.error("Failed:", redact((error as Error).message));
  process.exitCode = 1;
}
