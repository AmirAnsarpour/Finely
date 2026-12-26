import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/finance";

export type AssetType = "crypto" | "gold" | "fiat" | "other";
export type InvestmentTransaction = { id: string; transaction_type: "buy" | "sell"; quantity: number; amount_paid: number | null; occurred_on: string; created_at: string };
export type Investment = { id: string; asset_type: AssetType; asset_code: string; asset_name: string; investment_transactions: InvestmentTransaction[] };
export type Prices = Record<string, number>;

export const ASSET_TYPES: Record<AssetType, string> = { crypto: "رمزارز", gold: "طلا", fiat: "ارز", other: "سایر" };
type Asset = { code: string; name: string; type: AssetType; unit: string; goldGrams?: number };
export const ASSETS: Asset[] = [
  { code: "gold-gram", name: "طلای ۱۸ عیار", type: "gold", unit: "گرم", goldGrams: 0.75 },
  { code: "gold-coin", name: "سکهٔ تمام بهار", type: "gold", unit: "عدد", goldGrams: 8.1359 * 0.9 },
  { code: "usdt", name: "تتر", type: "crypto", unit: "USDT" }, { code: "btc", name: "بیت‌کوین", type: "crypto", unit: "BTC" }, { code: "eth", name: "اتریوم", type: "crypto", unit: "ETH" }, { code: "bnb", name: "بایننس‌کوین", type: "crypto", unit: "BNB" }, { code: "usdc", name: "یواس‌دی‌کوین", type: "crypto", unit: "USDC" }, { code: "ton", name: "تون‌کوین", type: "crypto", unit: "TON" },
  { code: "usd", name: "دلار آمریکا", type: "fiat", unit: "دلار" }, { code: "eur", name: "یورو", type: "fiat", unit: "یورو" }, { code: "gbp", name: "پوند", type: "fiat", unit: "پوند" }, { code: "try", name: "لیر ترکیه", type: "fiat", unit: "لیر" }, { code: "aed", name: "درهم امارات", type: "fiat", unit: "درهم" },
];
const TROY_OUNCE_GRAMS = 31.1034768;

/** Rial price of one unit. Gold follows the XAUT token (one ounce of pure gold), so a coin's market premium is not included. */
export function unitPrice(code: string, prices: Prices) {
  const asset = ASSETS.find((item) => item.code === code);
  if (!asset) return null;
  if (asset.goldGrams) return prices.xaut ? prices.xaut / TROY_OUNCE_GRAMS * asset.goldGrams : null;
  return asset.type === "crypto" ? prices[code] ?? null : null;
}

/** Average-cost holding. `valid` is false when some sale exceeds what was held at that point. */
export function holding(rows: InvestmentTransaction[]) {
  let quantity = 0; let cost = 0; let valid = true;
  const ordered = [...rows].sort((a, b) => a.occurred_on.localeCompare(b.occurred_on) || a.created_at.localeCompare(b.created_at));
  for (const row of ordered) {
    const amount = Number(row.quantity);
    if (row.transaction_type === "buy") { quantity += amount; cost += Number(row.amount_paid ?? 0); continue; }
    if (amount > quantity + 1e-9) valid = false;
    cost -= quantity > 0 ? cost * Math.min(1, amount / quantity) : 0;
    quantity = Math.max(0, quantity - amount);
    if (quantity < 1e-9) { quantity = 0; cost = 0; }
  }
  return { quantity, cost, valid };
}

export async function loadInvestments() {
  const db = createClient();
  return fetchAll<Investment>((from, to) => db.from("investments").select("id,asset_type,asset_code,asset_name,investment_transactions(id,transaction_type,quantity,amount_paid,occurred_on,created_at)", { count: "exact" }).order("created_at").order("id").range(from, to));
}
export async function loadPrices(): Promise<Prices> {
  try { const response = await fetch("/api/prices"); return response.ok ? await response.json() : {}; } catch { return {}; }
}
