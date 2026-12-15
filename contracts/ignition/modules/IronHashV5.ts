import "dotenv/config";
import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { isAddress, isHexString } from "ethers";

// V5: redeploys IronHashItems (adds owner-only setBaseURI, so metadata can be repointed
// without a redeploy) and a Marketplace bound to it. RuneToken v4 is reused, so balances
// and claim timers stay.
//
//   npx hardhat ignition deploy ignition/modules/IronHashV5.ts --network sepolia --deployment-id ironhash-v5 --verify
//
// Reads VRF_COORDINATOR, VRF_SUBSCRIPTION_ID, VRF_KEY_HASH and BASE_URI from
// contracts/.env, like IronHash.ts. TREASURY_ADDRESS is optional (defaults to the deployer).

const RUNE_ADDRESS = "0xbf171063eF03dE6Ef2Fa331eD8840f991362869B"; // RuneToken v4

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is missing in contracts/.env`);
  }
  return value;
}

const vrfCoordinator = requireEnv("VRF_COORDINATOR");
const subscriptionId = requireEnv("VRF_SUBSCRIPTION_ID");
const keyHash = requireEnv("VRF_KEY_HASH");
const baseURI = requireEnv("BASE_URI");

if (!isAddress(vrfCoordinator)) {
  throw new Error("VRF_COORDINATOR is not a valid address");
}
if (!/^\d+$/.test(subscriptionId)) {
  throw new Error("VRF_SUBSCRIPTION_ID must be a decimal number");
}
if (!isHexString(keyHash, 32)) {
  throw new Error("VRF_KEY_HASH must be 0x followed by 64 hex characters");
}
if (!baseURI.endsWith("/")) {
  throw new Error("BASE_URI must end with '/', e.g. ipfs://<CID>/");
}

export default buildModule("IronHashV5Module", (m) => {
  const rune = m.contractAt("RuneToken", RUNE_ADDRESS);

  const items = m.contract("IronHashItems", [
    vrfCoordinator,
    rune,
    BigInt(subscriptionId),
    keyHash,
    baseURI,
  ]);

  const treasury = process.env.TREASURY_ADDRESS ?? m.getAccount(0);
  const marketplace = m.contract("Marketplace", [items, rune, treasury]);

  return { rune, items, marketplace };
});
