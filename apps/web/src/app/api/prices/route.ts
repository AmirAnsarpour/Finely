import { cacheLife } from "next/cache";
import { connection } from "next/server";

const SYMBOLS = "btc,eth,usdt,usdc,bnb,xaut";

async function rialPrices() {
  "use cache";
  cacheLife("minutes");
  const response = await fetch(`https://apiv2.nobitex.ir/market/stats?srcCurrency=${SYMBOLS}&dstCurrency=rls`, { signal: AbortSignal.timeout(8000) });
  const body = await response.json() as { status: string; stats?: Record<string, { latest?: string }> };
  if (body.status !== "ok" || !body.stats) throw new Error("Price source refused the request");
  return Object.fromEntries(Object.entries(body.stats).map(([pair, value]) => [pair.split("-")[0], Number(value.latest)]).filter(([, price]) => Number(price) > 0)) as Record<string, number>;
}

export async function GET() {
  await connection();
  try { return Response.json(await rialPrices()); }
  catch (error) { console.error({ service: "finely", feature: "investments", error: String(error) }); return Response.json({ error: "unavailable" }, { status: 502 }); }
}
