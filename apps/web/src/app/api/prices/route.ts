import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { serviceClient } from "@/lib/supabase/service";
import { record } from "@/lib/supabase/watch";

const SYMBOLS = "btc,eth,usdt,usdc,bnb,xaut";
type Quote = { prices: Record<string, number>; at: number; old: boolean };

async function ask(): Promise<Record<string, number>> {
  const response = await fetch(process.env.PRICES_URL ?? `https://apiv2.nobitex.ir/market/stats?srcCurrency=${SYMBOLS}&dstCurrency=rls`, { signal: AbortSignal.timeout(8000) });
  const body = await response.json() as { status: string; stats?: Record<string, { latest?: string }> };
  const prices = Object.fromEntries(Object.entries(body.stats ?? {}).map(([pair, value]) => [pair.split("-")[0], Number(value.latest)] as const).filter(([, price]) => price > 0));
  if (body.status !== "ok" || !Object.keys(prices).length) throw new Error("Price source refused the request");
  return prices;
}
/** One question to the source per minute, however many people ask here. A failure is remembered just as long, so an outage there does not make everyone wait for it. */
async function quote(): Promise<Quote | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
  const db = serviceClient();
  try {
    const prices = await ask(); const at = Date.now();
    await db?.from("last_prices").upsert({ id: true, prices, at: new Date(at).toISOString() }).then(() => {}, () => {}); // the prices are worth more than their copy
    return { prices, at, old: false };
  } catch (error) {
    await record({ source: "server", code: "PRICES", message: String(error), path: "/api/prices" });
    const kept = await db?.from("last_prices").select("prices,at").maybeSingle().then((result) => result.data, () => null);
    return kept ? { prices: kept.prices, at: Date.parse(kept.at), old: true } : null;
  }
}

export async function GET() {
  await connection(); const value = await quote();
  return value ? Response.json(value) : Response.json({ error: "unavailable" }, { status: 502 });
}
