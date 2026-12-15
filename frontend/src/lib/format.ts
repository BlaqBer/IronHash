import { formatUnits } from "ethers";
import { EXPLORER_URL, RUNE_DECIMALS } from "../config";

export function formatRune(value: bigint): string {
  const [whole, frac = ""] = formatUnits(value, RUNE_DECIMALS).split(".");
  const shown = frac.slice(0, 2).padEnd(2, "0");
  return `${Number(whole).toLocaleString("es-ES")},${shown} RUNE`;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function txUrl(hash: string): string {
  return `${EXPLORER_URL}/tx/${hash}`;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":");
}
