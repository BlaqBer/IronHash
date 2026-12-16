import { ZeroAddress, type Contract } from "ethers";
import { DEPLOY_BLOCK } from "../config";
import { loadItemMeta, type ItemMeta, type Rarity } from "./metadata";

export interface ItemView extends ItemMeta {
  tokenId: bigint;
  tokenUri: string;
}

export interface ListingView {
  tokenId: bigint;
  seller: string;
  price: bigint;
}

/** Reads tokenURI, then its metadata (image and rarity) from IPFS. */
export async function loadItemView(
  items: Contract,
  tokenId: bigint,
  fallbackRarity?: Rarity,
): Promise<ItemView> {
  const tokenUri = (await items.tokenURI(tokenId)) as string;
  const meta = await loadItemMeta(tokenUri, fallbackRarity);
  return { tokenId, tokenUri, ...meta };
}

const SCAN_BATCH_SIZE = 10;

function isCallException(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "CALL_EXCEPTION";
}

/**
 * IronHashItems assigns sequential tokenIds starting at 0 and never burns NFTs.
 * Reading ownerOf(0, 1, 2, ...) directly avoids eth_getLogs, which fails on Sepolia
 * RPCs that prune history or limit the block range per query.
 */
async function fetchAllTokenOwners(items: Contract): Promise<{ tokenId: bigint; owner: string }[]> {
  const result: { tokenId: bigint; owner: string }[] = [];
  for (let start = 0; ; start += SCAN_BATCH_SIZE) {
    const batch = Array.from({ length: SCAN_BATCH_SIZE }, (_, i) => BigInt(start + i));
    const settled = await Promise.all(
      batch.map(async (tokenId) => {
        try {
          const owner = (await items.ownerOf(tokenId)) as string;
          return { tokenId, owner };
        } catch (err) {
          if (isCallException(err)) return null;
          throw err;
        }
      }),
    );
    for (const entry of settled) {
      if (!entry) return result;
      result.push(entry);
    }
  }
}

/**
 * Returns all tokenIds currently owned by `account`.
 */
export async function fetchOwnedIds(items: Contract, account: string): Promise<bigint[]> {
  const target = account.toLowerCase();
  const all = await fetchAllTokenOwners(items);
  return all.filter((entry) => entry.owner.toLowerCase() === target).map((entry) => entry.tokenId);
}

/** Active listings: checks storage for every minted tokenId. */
export async function fetchListings(marketplace: Contract, items: Contract): Promise<ListingView[]> {
  const all = await fetchAllTokenOwners(items);
  const rows = await Promise.all(
    all.map(async ({ tokenId }) => {
      const l = (await marketplace.listings(tokenId)) as { seller: string; price: bigint };
      return { tokenId, seller: l.seller, price: l.price };
    }),
  );
  return rows.filter((r) => r.seller !== ZeroAddress);
}

/**
 * Safe wrapper around queryFilter that clamps `fromBlock` when the RPC prunes old
 * history or restricts block ranges (falls back to the last 5,000 blocks).
 */
export async function queryRecentFilter(
  contract: Contract,
  filter: Parameters<Contract["queryFilter"]>[0],
  fromBlock = DEPLOY_BLOCK,
) {
  try {
    return await contract.queryFilter(filter, fromBlock);
  } catch {
    const provider = contract.runner?.provider;
    if (!provider) return [];
    const latest = await provider.getBlockNumber();
    const safeFrom = Math.max(fromBlock, latest - 5_000);
    return await contract.queryFilter(filter, safeFrom, latest);
  }
}
