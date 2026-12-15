import "dotenv/config";
import { readFileSync } from "node:fs";
import { network } from "hardhat";

// Removes every consumer of the VRF subscription except the current IronHashItems.
// Only the subscription owner can do it, and the coordinator refuses while any request of
// the subscription is pending (PendingRequestExists), so each removal is simulated first.
//
//   npx hardhat run scripts/remove-old-consumers.ts
//
// Never prints the private key or the full RPC URL.

const DEPLOYMENT = "ironhash-v5";
const EXPLORER = "https://sepolia.etherscan.io/tx/";

// Only the functions this script calls, in human-readable ABI form.
const COORDINATOR_ABI = [
  "function getSubscription(uint256 subId) view returns (uint96 balance, uint96 nativeBalance, uint64 reqCount, address owner, address[] consumers)",
  "function removeConsumer(uint256 subId, address consumer)",
];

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
  const coordinatorAddress = process.env.VRF_COORDINATOR ?? "";
  const subId = BigInt(process.env.VRF_SUBSCRIPTION_ID ?? "0");

  const addresses = JSON.parse(
    readFileSync(
      new URL(`../ignition/deployments/${DEPLOYMENT}/deployed_addresses.json`, import.meta.url),
      "utf8",
    ),
  ) as Record<string, string>;
  const itemsKey = Object.keys(addresses).find((k) => k.endsWith("#IronHashItems"));
  if (!itemsKey) throw new Error(`No IronHashItems in deployment ${DEPLOYMENT}`);
  const keep = addresses[itemsKey].toLowerCase();

  const { ethers } = await network.create({ network: "sepolia", chainType: "l1" });
  const [signer] = await ethers.getSigners();

  // An external contract we have no artifact for: address + a minimal ABI is enough.
  const coordinator = new ethers.Contract(coordinatorAddress, COORDINATOR_ABI, signer);

  const sub = await coordinator.getSubscription(subId);
  const consumers = sub.consumers as string[];
  console.log("Consumers:", consumers);
  if (!consumers.some((c) => c.toLowerCase() === keep)) {
    throw new Error(`The current IronHashItems (${keep}) is not a consumer: refusing to touch the list`);
  }

  for (const consumer of consumers) {
    if (consumer.toLowerCase() === keep) continue;
    // staticCall simulates the transaction without sending it: a revert shows up here, free.
    await coordinator.removeConsumer.staticCall(subId, consumer);
    const tx = await coordinator.removeConsumer(subId, consumer);
    console.log("Removing", consumer, "->", EXPLORER + tx.hash);
    await tx.wait();
  }

  const after = await coordinator.getSubscription(subId);
  console.log("Consumers now:", after.consumers);
} catch (error) {
  console.error("Failed:", redact((error as Error).message));
  process.exitCode = 1;
}
