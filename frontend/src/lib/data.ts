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

/**
 * IronHashItems is not enumerable, so the owned tokens are found from Transfer logs
 * that point to the account, then confirmed with ownerOf.
 */
export async function fetchOwnedIds(items: Contract, account: string): Promise<bigint[]> {
  const logs = await items.queryFilter(items.filters.Transfer(null, account), DEPLOY_BLOCK);
  const candidates = [...new Set(logs.map((l) => (l as unknown as { args: { tokenId: bigint } }).args.tokenId))];
  const owners = await Promise.all(candidates.map((id) => items.ownerOf(id) as Promise<string>));
  return candidates
    .filter((_, i) => owners[i].toLowerCase() === account.toLowerCase())
    .sort((a, b) => Number(a - b));
}

/** Active listings: every token that has a Listed event and still has a seller in storage. */
export async function fetchListings(marketplace: Contract): Promise<ListingView[]> {
  const logs = await marketplace.queryFilter(marketplace.filters.Listed(), DEPLOY_BLOCK);
  const ids = [...new Set(logs.map((l) => (l as unknown as { args: { tokenId: bigint } }).args.tokenId))];
  const rows = await Promise.all(
    ids.map(async (id) => {
      const l = (await marketplace.listings(id)) as { seller: string; price: bigint };
      return { tokenId: id, seller: l.seller, price: l.price };
    }),
  );
  return rows
    .filter((r) => r.seller !== ZeroAddress)
    .sort((a, b) => Number(a.tokenId - b.tokenId));
}
