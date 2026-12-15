import "dotenv/config";
import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { isAddress, isHexString } from "ethers";

// V3: redeploys IronHashItems (VRF paid in LINK, owner-settable callback gas limit,
// 620k by default, RUNE held in escrow and refundable when the callback reverts) and a
// Marketplace bound to it. RuneToken is reused, so balances and
// claim timers stay. v2's 140k callback limit ran out of gas on Sepolia.
//
//   npx hardhat ignition deploy ignition/modules/IronHashV3.ts --network sepolia --deployment-id ironhash-v3 --verify
//
// Reads VRF_COORDINATOR, VRF_SUBSCRIPTION_ID, VRF_KEY_HASH and BASE_URI from
// contracts/.env, like IronHash.ts. TREASURY_ADDRESS is optional (defaults to the deployer).

const RUNE_ADDRESS = "0x0A5a461bAB5001F3B27AA0BCfa040E385d13F13d";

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

export default buildModule("IronHashV3Module", (m) => {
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
