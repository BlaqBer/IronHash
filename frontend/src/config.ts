import RuneTokenAbi from "./abi/RuneToken.json";
import IronHashItemsAbi from "./abi/IronHashItems.json";
import MarketplaceAbi from "./abi/Marketplace.json";

// Public addresses only. No private keys belong in the frontend.
// Source: contracts/deployments.md (Sepolia).
export const CHAIN_ID = 11155111;
export const CHAIN_HEX = "0xaa36a7";
export const CHAIN_NAME = "Sepolia";
export const RPC_URL = "https://rpc.sepolia.org";
export const EXPLORER_URL = "https://sepolia.etherscan.io";

export const ADDRESSES = {
  rune: "0xbf171063eF03dE6Ef2Fa331eD8840f991362869B",
  items: "0x93283048Af79a704ce0f3e514ab7B6125Ce3A300",
  marketplace: "0x0900EDd91D03097299eF58129a72eB0C7100E78c",
} as const;

export const ABIS = {
  rune: RuneTokenAbi,
  items: IronHashItemsAbi,
  marketplace: MarketplaceAbi,
} as const;

// First block of IronHashItems v5. Item and market event queries start here.
export const DEPLOY_BLOCK = 12339633;

// Gateway used to read ipfs:// URIs (tokenURI metadata and images).
export const IPFS_GATEWAY = "https://gateway.pinata.cloud/ipfs/";

export const RUNE_DECIMALS = 18;
export const RARITY_NAMES = ["Común", "Rara", "Épica", "Legendaria"] as const;
export const RARITY_KEYS = ["common", "rare", "epic", "legendary"] as const;
