import "dotenv/config";
import { readFileSync } from "node:fs";
import { Contract, formatEther, formatUnits } from "ethers";
import { network } from "hardhat";

// End-to-end forge on Sepolia:
//   1. pre-flight: the VRF subscription must have funds and IronHashItems as consumer
//   2. RuneToken.claim() (skipped if the balance already covers the forge)
//   3. RuneToken.approve(IronHashItems, 10 RUNE) and IronHashItems.forge()
//   4. wait up to 5 minutes for the ItemForged event
//
// Never prints the private key or the full RPC URL.

const FORGE_COST = 10n * 10n ** 18n;
const POLL_INTERVAL_MS = 15_000;
const TIMEOUT_MS = 5 * 60_000;
const RARITY_NAMES = ["common", "rare", "epic", "legendary"];
const EXPLORER = "https://sepolia.etherscan.io/tx/";

const COORDINATOR_ABI = [
  "function getSubscription(uint256 subId) view returns (uint96 balance, uint96 nativeBalance, uint64 reqCount, address owner, address[] consumers)",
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

function readDeployedAddresses(): { rune: string; items: string } {
  const md = readFileSync(new URL("../deployments.md", import.meta.url), "utf8");
  const find = (name: string): string => {
    const match = md.match(
      new RegExp("\\|\\s*" + name + "\\s*\\|\\s*`(0x[0-9a-fA-F]{40})`"),
    );
    if (!match) throw new Error(`${name} address not found in deployments.md`);
    return match[1];
  };
  return { rune: find("RuneToken"), items: find("IronHashItems") };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing in contracts/.env`);
  return value;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  const { ethers } = await network.create({
    network: "sepolia",
    chainType: "l1",
  });
  const [signer] = await ethers.getSigners();
  if (!signer) throw new Error("No signer loaded from SEPOLIA_PRIVATE_KEY");

  const { rune: runeAddress, items: itemsAddress } = readDeployedAddresses();
  const rune = await ethers.getContractAt("RuneToken", runeAddress, signer);
  const items = await ethers.getContractAt("IronHashItems", itemsAddress, signer);

  console.log("Wallet:", signer.address);
  console.log("RuneToken:", runeAddress);
  console.log("IronHashItems:", itemsAddress);

  // 1. Pre-flight: the forge would revert on the VRF side without funds or a consumer entry.
  const coordinator = new Contract(
    requireEnv("VRF_COORDINATOR"),
    COORDINATOR_ABI,
    signer,
  );
  const sub = await coordinator.getSubscription(requireEnv("VRF_SUBSCRIPTION_ID"));
  const consumers: string[] = sub.consumers.map((a: string) => a.toLowerCase());
  if (!consumers.includes(itemsAddress.toLowerCase())) {
    throw new Error(
      "IronHashItems is not a consumer of the VRF subscription. Add it in vrf.chain.link.",
    );
  }
  if (sub.balance === 0n && sub.nativeBalance === 0n) {
    throw new Error(
      "The VRF subscription has no funds. Add Sepolia LINK (or native ETH) in vrf.chain.link, then run again.",
    );
  }
  console.log("Pre-flight OK: consumer registered and subscription funded.");

  // 2. Claim RUNE if needed.
  const runeBalance = await rune.balanceOf(signer.address);
  if (runeBalance >= FORGE_COST) {
    console.log("RUNE balance already covers the forge, skipping claim().");
  } else {
    try {
      const claimTx = await rune.claim();
      console.log("claim() tx:", claimTx.hash, EXPLORER + claimTx.hash);
      await claimTx.wait();
    } catch (error) {
      const balanceAfter = await rune.balanceOf(signer.address);
      if (balanceAfter < FORGE_COST) throw error;
      console.log("claim() reverted, but the balance already covers the forge.");
    }
  }

  // 3. Approve and forge.
  const allowance = await rune.allowance(signer.address, itemsAddress);
  if (allowance < FORGE_COST) {
    const approveTx = await rune.approve(itemsAddress, FORGE_COST);
    console.log("approve() tx:", approveTx.hash, EXPLORER + approveTx.hash);
    await approveTx.wait();
  } else {
    console.log("Allowance already covers the forge, skipping approve().");
  }

  const forgeTx = await items.forge();
  console.log("forge() tx:", forgeTx.hash, EXPLORER + forgeTx.hash);
  const forgeReceipt = await forgeTx.wait();
  if (!forgeReceipt) throw new Error("forge() was not mined");
  const fromBlock = forgeReceipt.blockNumber;

  // 4. Wait for the VRF callback to mint the item.
  console.log("Waiting for ItemForged (timeout 5 min, polling every 15 s)...");
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const events = await items.queryFilter(
      items.filters.ItemForged(undefined, signer.address),
      fromBlock,
      "latest",
    );
    if (events.length > 0) {
      const event = events[0];
      const { tokenId, rarity } = event.args;
      const tokenURI = await items.tokenURI(tokenId);
      console.log("ItemForged received.");
      console.log("  tokenId:", tokenId.toString());
      console.log("  rarity:", RARITY_NAMES[Number(rarity)]);
      console.log("  tokenURI:", tokenURI);
      console.log("  tx:", EXPLORER + event.transactionHash);
      process.exit(0);
    }
    await sleep(POLL_INTERVAL_MS);
  }

  console.log(
    "ItemForged did not arrive within 5 minutes. Check that IronHashItems is a consumer of the subscription and that the subscription has funds, then check the forge tx on Etherscan.",
  );
  process.exitCode = 1;
} catch (error) {
  console.error("forge-test failed:", redact((error as Error).message));
  process.exitCode = 1;
}
