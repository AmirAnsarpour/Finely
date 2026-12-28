import type { IconName } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/finance";
import { fromStart } from "@/lib/start";

export type AssetType = "crypto" | "gold" | "fiat" | "other";
export type InvestmentTransaction = { id: string; transaction_type: "buy" | "sell"; quantity: number; amount_paid: number | null; occurred_on: string; note: string; created_at: string };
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

export const loadInvestments = () => fromStart((shared) => shared.investments, () => {
  const db = createClient();
  return fetchAll<Investment>((from, to) => db.from("investments").select("id,asset_type,asset_code,asset_name,investment_transactions(id,transaction_type,quantity,amount_paid,occurred_on,note,created_at)", { count: "exact" }).order("created_at").order("id").range(from, to));
});
/** `old` when the source of the prices did not answer and these are the last ones known. */
export type Quote = { prices: Prices; at: number; old: boolean };
const quoteKey = "finely.prices";
export async function loadQuote(): Promise<Quote | null> {
  try { const response = await fetch("/api/prices"); if (response.ok) { const quote = await response.json() as Quote; localStorage.setItem(quoteKey, JSON.stringify(quote)); return quote; } } catch { /* the copy below */ }
  try { const kept = JSON.parse(localStorage.getItem(quoteKey) ?? "null") as Quote | null; return kept && { ...kept, old: true }; } catch { return null; }
}
export const loadPrices = async (): Promise<Prices> => (await loadQuote())?.prices ?? {};

const ASSET_COLORS: Record<string, string> = { btc: "#f7931a", eth: "#627eea", usdt: "#26a17b", usdc: "#2775ca", bnb: "#d9a400", ton: "#0098ea", "gold-gram": "#eab308", "gold-coin": "#f2a600", usd: "#22a05a", eur: "#3b82f6", gbp: "#8b5cf6", try: "#ef4444", aed: "#06a4bf" };
const TYPE_BADGE: Record<AssetType, { icon: IconName; color: string }> = { gold: { icon: "coins", color: "#f2a600" }, crypto: { icon: "trend", color: "#6a4ce2" }, fiat: { icon: "cash", color: "#00b894" }, other: { icon: "wallet", color: "#8a93a3" } };
export const assetBadge = (item: Investment) => ({ icon: TYPE_BADGE[item.asset_type].icon, color: ASSET_COLORS[item.asset_code] ?? TYPE_BADGE[item.asset_type].color });
/** Today's value where a live price exists, otherwise what was paid. */
export const portfolioValue = (items: Investment[], prices: Prices) => items.reduce((sum, item) => { const { quantity, cost } = holding(item.investment_transactions); const price = unitPrice(item.asset_code, prices); return sum + (price === null ? cost : price * quantity); }, 0);
