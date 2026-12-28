import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { looksLikeBank, parseBankSms, type BankSms } from "@/lib/sms";
import { serviceClient } from "@/lib/supabase/service";
import { addressOf, allowed, record } from "@/lib/supabase/watch";

const say = (status: number, ok: boolean, message: string) => Response.json({ ok, message }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Takes a bank message from the user's own phone (an iPhone Shortcut or the Android app): { key, text }.
 * The text is read here and forgotten. Only amount, day, last four digits and balance are kept, and wait in the inbox for a yes.
 */
export async function POST(request: NextRequest) {
  const db = serviceClient(); if (!db) return say(503, false, "این بخش روی سرور راه‌اندازی نشده است.");
  const raw = await request.text().catch(() => ""); if (raw.length > 8_000) return say(413, false, "متن خیلی بلند است.");
  let body: Record<string, unknown> = {}; try { body = JSON.parse(raw) ?? {}; } catch { /* reported as a missing key */ }
  const key = String(body.key ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "").trim(); const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!/^[0-9a-f]{64}$/.test(key)) return say(401, false, "کلید درست نیست. از تنظیمات Finely کلید را دوباره کپی کن.");
  // Many phones share one address behind a mobile operator, so the address only stops a script; the key has the real limit.
  if (!await allowed("sms-address", addressOf(request.headers), 600, 60) || !await allowed("sms", key, 60, 60)) return say(429, false, "پشت سر هم زیاد فرستادی. یک دقیقه صبر کن.");

  // An empty text only tests the key.
  let found: BankSms | null = null; let reason = "کلید درست است و همه‌چیز آماده است.";
  if (text) {
    if (!looksLikeBank(text)) reason = "این پیامک شبیه پیامک بانک نبود و کنار گذاشته شد.";
    else try { found = parseBankSms(text, new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date())); } catch { reason = "در این پیامک واریز یا برداشتی نبود و کنار گذاشته شد."; }
  }
  // The same message gives the same id, so a phone that tries again adds nothing. Nobody can get back from the id to the text.
  const mark = createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update(`${key}/${text}`).digest("hex"); const id = [mark.slice(0, 8), mark.slice(8, 12), `8${mark.slice(13, 16)}`, `a${mark.slice(17, 20)}`, mark.slice(20, 32)].join("-");
  const { data, error } = await db.rpc("finely_receive", { p_key: key, p_id: id, p_type: found?.type ?? null, p_amount: found?.amount ?? null, p_on: found?.date ?? null, p_account: found?.account ?? null, p_balance: found?.balance ?? null });
  if (error) { await record({ source: "server", code: error.code || "SMS", message: error.message, path: "/api/sms" }); return say(503, false, "سرور الان جواب نداد. کمی بعد دوباره امتحان کن."); }
  if (!data) return say(401, false, "این کلید دیگر کار نمی‌کند. از تنظیمات Finely کلید تازه بگیر.");
  return found ? say(200, true, `${found.type === "income" ? "واریز" : "برداشت"} ${new Intl.NumberFormat("fa-IR").format(found.amount)} ریال رسید و منتظر تأیید توست.`) : say(200, true, reason);
}
