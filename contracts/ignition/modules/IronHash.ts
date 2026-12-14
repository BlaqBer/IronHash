import "dotenv/config";
import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { isAddress, isHexString } from "ethers";

// Deploys RuneToken and IronHashItems. Network-specific values are read from
// contracts/.env (see .env.example) so they are never written into contracts.
//
//   VRF_COORDINATOR      Chainlink VRF v2.5 coordinator address for the network
//   VRF_SUBSCRIPTION_ID  Your VRF subscription id (decimal)
//   VRF_KEY_HASH         Key hash of the gas lane (bytes32)
//   BASE_URI             Metadata base, e.g. ipfs://<CID>/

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

export default buildModule("IronHashModule", (m) => {
  const rune = m.contract("RuneToken");

  const items = m.contract("IronHashItems", [
    vrfCoordinator,
    rune,
    BigInt(subscriptionId),
    keyHash,
    baseURI,
  ]);

  return { rune, items };
});
