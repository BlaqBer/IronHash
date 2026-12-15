export type { Rarity } from "./metadata";

// Etiquetas de interfaz: se habla de "objetos", así que van en masculino.
export const RARITY_LABEL = ["Común", "Raro", "Épico", "Legendario"] as const;

export const RARITY_CLASS = ["rarity common", "rarity rare", "rarity epic", "rarity legendary"] as const;

export const RARITY_KEY = ["common", "rare", "epic", "legendary"] as const;
