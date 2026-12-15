import { IPFS_GATEWAY, RARITY_KEYS } from "../config";

export type Rarity = 0 | 1 | 2 | 3;

export interface ItemMeta {
  name?: string;
  imageUrl?: string;
  rarity?: Rarity;
}

/** Resolves ipfs:// URIs through the configured gateway. Other URLs are returned unchanged. */
export function toHttp(uri: string): string {
  if (uri.startsWith("ipfs://")) {
    return IPFS_GATEWAY + uri.slice("ipfs://".length).replace(/^ipfs\//, "");
  }
  return uri;
}

/** Rarity encoded in the file name of the tokenURI, e.g. ".../legendary.json". */
export function rarityFromUri(uri: string): Rarity | undefined {
  const m = uri.match(/(common|rare|epic|legendary)\.json$/i);
  if (!m) return undefined;
  return RARITY_KEYS.indexOf(m[1].toLowerCase() as (typeof RARITY_KEYS)[number]) as Rarity;
}

/**
 * Reads the metadata JSON behind a tokenURI (IPFS, through the gateway).
 * Rarity comes from a "Rarity" attribute when the JSON has one; otherwise from the URI file name,
 * which IronHashItems always sets to <rarity>.json.
 */
export async function loadItemMeta(tokenUri: string, fallbackRarity?: Rarity): Promise<ItemMeta> {
  const meta: ItemMeta = { rarity: rarityFromUri(tokenUri) ?? fallbackRarity };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const res = await fetch(toHttp(tokenUri), { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      name?: string;
      image?: string;
      attributes?: { trait_type?: string; value?: unknown }[];
    };
    meta.name = json.name;
    if (json.image) meta.imageUrl = toHttp(json.image);
    const attr = json.attributes?.find((a) => a.trait_type?.toLowerCase() === "rarity");
    if (attr && typeof attr.value === "string") {
      const idx = RARITY_KEYS.indexOf(attr.value.toLowerCase() as (typeof RARITY_KEYS)[number]);
      if (idx >= 0) meta.rarity = idx as Rarity;
    }
  } catch {
    // Metadata unreachable: the caller still shows the rarity from the URI, without an image.
  }
  return meta;
}
