import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// v1 only (deployment id ironhash-marketplace). The current Marketplace is deployed by
// IronHashV2.ts; this module still points at the retired v1 IronHashItems.
//
// Deploys only the Marketplace. RuneToken and IronHashItems are already deployed
// on Sepolia (see deployments.md), so their addresses are reused here.
// The treasury defaults to the deployer account (Ignition account 0) because
// the constructor argument is immutable.

const ITEMS_ADDRESS = "0x8C6eC461840727009c947A91ac0aD20A8ac24cDB";
const RUNE_ADDRESS = "0x0A5a461bAB5001F3B27AA0BCfa040E385d13F13d";

export default buildModule("IronHashMarketplaceModule", (m) => {
  const deployer = m.getAccount(0);
  const treasury = process.env.TREASURY_ADDRESS ?? deployer;

  const marketplace = m.contract("Marketplace", [
    ITEMS_ADDRESS,
    RUNE_ADDRESS,
    treasury,
  ]);

  return { marketplace };
});
