import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import type { AiSettings, ChatMessage, Connection, Units } from "@/lib/ai";
import { plain, recentMonths, spendingSummary } from "@/lib/ai";
import { complete } from "@/lib/ai-client";
import { label, parseBudgets, parseQuickAdd, PROMPTS, putNames } from "@/lib/ai-tasks";
import { formatDate, monthLabel, monthStart, type Calendar } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { active, familyOf, openBook, sumByCategory, totals, type Book, type Budget, type Category } from "@/lib/finance";
import { progress, savedOf, type Goal, type Installment } from "@/lib/plans";
import { monthStarts, type Start } from "@/lib/start";
import { createClient } from "@/lib/supabase/server";
import { serviceClient } from "@/lib/supabase/service";
import { adminIds, record } from "@/lib/supabase/watch";

type Db = Awaited<ReturnType<typeof createClient>>;
export const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Who is asking, checked with the login service itself, so a signed-out device is refused at once. */
export async function visitor(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return null;
  const db = await createClient(); const { data: { user } } = await db.auth.getUser(); return user && { id: user.id, db, admin: adminIds().includes(user.id) };
}
export async function bodyOf(request: NextRequest, most: number): Promise<Record<string, unknown>> {
  const text = await request.text(); if (text.length > most) throw new UserError("متن خیلی بلند است.");
  try { const body = JSON.parse(text) as unknown; if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>; } catch { /* the same answer */ }
  throw new UserError("درخواست درست نیست.");
}

// The key is locked with the server's own secret, so a copy of the database alone is worth nothing.
const lockOf = () => createHash("sha256").update(`finely-ai/${process.env.SUPABASE_SECRET_KEY}`).digest();
function seal(text: string) { if (!text) return ""; const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", lockOf(), iv); const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]); return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join("."); }
function unseal(text: string) { if (!text) return ""; const [iv, tag, data] = text.split(".").map((part) => Buffer.from(part, "base64url")); const cipher = createDecipheriv("aes-256-gcm", lockOf(), iv); cipher.setAuthTag(tag); return Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8"); }

/** Every opened page asks whether the helpers are on, so this answers from the signed token and from memory, without a request of its own to the login service or the database. */
export async function passer(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return null;
  const { data } = await (await createClient()).auth.getClaims(); return data ? { id: data.claims.sub, admin: adminIds().includes(data.claims.sub) } : null;
}
let known: { on: Promise<boolean>; until: number } | null = null;
export function isOn() { if (!known || known.until < Date.now()) known = { on: readConnection().then(Boolean), until: Date.now() + 30_000 }; return known.on; }
export const forgetState = () => { known = null; };

type Saved = { settings: AiSettings; key: string };
/** Null when nothing is connected, or when the server's secret has changed since. */
export async function readConnection(): Promise<Saved | null> {
  const db = serviceClient(); if (!db) return null; const { data, error } = await db.from("ai_settings").select("*").maybeSingle(); if (error || !data) return null;
  try { return { key: unseal(data.secret), settings: { provider: data.provider, model: data.model, baseUrl: data.base_url, language: data.language, autoMonthly: data.auto_monthly, perPerson: data.per_person, everyone: data.everyone } }; }
  catch { await record({ source: "server", code: "AI_KEY", message: "the saved key cannot be opened", path: "/api/ai" }); return null; }
}
const text = (value: unknown, most: number) => typeof value === "string" ? value.trim().slice(0, most) : "";
const count = (value: unknown, most: number) => { const number = Math.round(Number(value)); if (!(number >= 0 && number <= most)) throw new UserError("سقف روزانه درست نیست."); return number; };
/** What the admin typed. An empty key means the saved one, but only for the same service: it is never sent to a new address. */
export async function connectionFrom(body: Record<string, unknown>): Promise<Connection> {
  const provider = (["anthropic", "openai", "google", "custom"] as const).find((name) => name === body.provider); if (!provider) throw new UserError("سرویس را انتخاب کن.");
  const baseUrl = provider === "custom" ? text(body.baseUrl, 300) : ""; if (provider === "custom" && !(/^https?:\/\/\S+$/.test(baseUrl) && URL.canParse(baseUrl))) throw new UserError("نشانی سرویس را کامل وارد کن؛ مثلاً https://example.com/v1");
  let key = text(body.key, 500); if (!key) { const saved = await readConnection(); if (saved?.settings.provider === provider && saved.settings.baseUrl === baseUrl) key = saved.key; }
  if (!key && provider !== "custom") throw new UserError("کلید API را وارد کن."); if (/[^\x21-\x7e]/.test(key)) throw new UserError("کلید API نویسهٔ نادرست دارد. دوباره کپی‌اش کن.");
  return { provider, baseUrl, key, model: text(body.model, 200) };
}
export async function saveConnection(body: Record<string, unknown>) {
  const { provider, baseUrl, key, model } = await connectionFrom(body); if (!model) throw new UserError("یک مدل انتخاب کن.");
  const db = serviceClient(); if (!db) throw new UserError("کلید سرور (SUPABASE_SECRET_KEY) تنظیم نشده است.");
  must(await db.from("ai_settings").upsert({ id: true, provider, model, base_url: baseUrl, secret: seal(key), language: body.language === "en" || body.language === "auto" ? body.language : "fa", auto_monthly: body.autoMonthly === true, per_person: count(body.perPerson, 10_000), everyone: count(body.everyone, 1_000_000), updated_at: new Date().toISOString() })); forgetState();
}

/** Unlike the other limits this one closes when it cannot count: every request costs the admin money. */
async function take(key: string, limit: number, seconds: number) { const db = serviceClient(); if (!db) return false; const { data, error } = await db.rpc("finely_take", { p_key: key, p_limit: limit, p_seconds: seconds }); return !error && data === true; }
async function allow(user: string, { perPerson, everyone }: AiSettings) {
  if (!await take(`ai-minute/${user}`, 12, 60)) throw new UserError("پشت سر هم زیاد پرسیدی. یک دقیقه صبر کن.");
  if (!await take(`ai-day/${user}`, perPerson, 86_400)) throw new UserError("سهم امروزت از هوش مصنوعی تمام شد. فردا دوباره می‌توانی بپرسی.");
  if (!await take("ai-day/everyone", everyone, 86_400)) throw new UserError("هوش مصنوعی برای امروز به سقفش رسیده. فردا دوباره امتحان کن.");
}

/** The person's own records, read with their own rights. */
async function recordsOf(db: Db, id: string, now: string) {
  const settings = must(await db.from("user_settings").select("currency_code,calendar_type").eq("user_id", id).maybeSingle()); const calendar: Calendar = settings?.calendar_type === "gregorian" ? "gregorian" : "jalali"; const month = recentMonths(1, calendar, now)[0];
  const data = must(await db.rpc("finely_start", { p_starts: monthStarts(calendar), p_from: monthStart(month, calendar) }, { get: true })) as Start; const divisor = settings?.currency_code === "IRR" ? 1 : 10;
  const units: Units = { label: divisor === 1 ? "ریال" : "تومان", calendar, toInput: (stored) => String(Math.round(Math.abs(stored) / divisor)) };
  return { data, units, book: openBook(data.summary, data.accounts, data.categories, calendar, true) };
}
const months = (book: Book, units: Units, now: string, length: number) => ["Recent months (the last one is still in progress):", ...recentMonths(length, units.calendar, now).map((key) => { const sums = totals(book.months.get(key) ?? []); return `${monthLabel(key, units.calendar)}: income ${plain(sums.income, units)}, expenses ${plain(sums.expense, units)}, surplus ${plain(sums.net, units)}`; })];
const day = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());

type Ask = (system: string, input: string, most: number) => Promise<string>;
/** The only things anybody but the admin can have done. Each one builds its own request from the person's records and gives back nothing but the expected shape. */
const TASKS: Record<string, (ask: Ask, body: Record<string, unknown>, who: { id: string; db: Db }, language: AiSettings["language"]) => Promise<object>> = {
  async guess(ask, body, { db }) {
    const note = label(text(body.note, 200)); const type = body.type === "income" ? "income" : "expense"; if (note.length < 3) return { id: null };
    const list = must(await db.from("categories").select("id,name").eq("category_type", type).is("archived_at", null).order("sort_order").limit(200)) ?? []; if (!list.length) return { id: null };
    const reply = (await ask(PROMPTS.pickCategory, `Categories: ${list.map((item) => label(item.name)).join(", ")}\nNote: "${note}"`, 4_000)).trim().replace(/^["«]|["»]$/g, "");
    return { id: list.find((item) => label(item.name) === reply)?.id ?? null };
  },
  async "quick-add"(ask, body, { id, db }) {
    const said = text(body.text, 200).replace(/\s+/g, " "); if (said.length < 3) throw new UserError("یک جمله بنویس؛ مثلاً «دیروز ۱۲۰ هزار تومن ناهار»."); const now = day();
    const [settings, list] = await Promise.all([db.from("user_settings").select("currency_code").eq("user_id", id).maybeSingle().then(must), db.from("categories").select("id,name,category_type").is("archived_at", null).order("sort_order").limit(400).then(must)]);
    const names = (type: string) => (list ?? []).filter((item) => item.category_type === type).map((item) => label(item.name));
    const found = parseQuickAdd(await ask(PROMPTS.quickAdd(names("expense"), names("income"), settings?.currency_code === "IRR" ? "ریال" : "تومان", now, formatDate(now, "jalali")), said, 4_000), now, said);
    return { ...found, category: list?.find((item) => item.category_type === found.type && label(item.name) === found.category)?.id ?? null };
  },
  async category(ask, body, { id, db }, language) {
    const now = day(); const { book, units } = await recordsOf(db, id, now); const item = book.categories.find((entry) => entry.id === body.id); if (!item) throw new UserError("این دسته پیدا نشد."); const family = familyOf(item.id, book.categories);
    const sum = (key: string, ids: string[]) => plain((book.months.get(key) ?? []).reduce((total, row) => row.transaction_type === item.category_type && ids.includes(row.category_id ?? "") ? total + Number(row.amount) : total, 0), units); const keys = recentMonths(6, units.calendar, now);
    const parts = family.slice(1).map((child) => `- ${label(book.categories.find((entry) => entry.id === child)!.name)}: ${keys.map((key) => sum(key, [child])).join(", ")}`);
    return { text: await ask(PROMPTS.category(language), [`Currency: ${units.label}`, `Category: ${label(item.name)}`, "Monthly totals (the last month is still in progress):", ...keys.map((key) => `${monthLabel(key, units.calendar)}: ${sum(key, family)}`), ...(parts.length ? ["Its subcategories in the same months:", ...parts] : [])].join("\n"), 8_000) };
  },
  async debts(ask, _, { id, db }, language) {
    const now = day(); const { book, units, data } = await recordsOf(db, id, now); const open = (data.installments as Installment[]).map((item) => ({ item, ...progress(item) })).filter((entry) => entry.next).slice(0, 40); if (!open.length) throw new UserError("قسط بازی نداری.");
    const reply = await ask(PROMPTS.debts(language), [`Currency: ${units.label}`, `Today: ${now}`, "Active debts:", ...open.map(({ item, left, paid, next }, index) => `- D${index + 1}: ${plain(item.monthly_amount, units)} per month, ${item.total_installments - paid} payments left, ${plain(left, units)} remaining, next due ${next!.due}`), ...months(book, units, now, 4)].join("\n"), 8_000);
    return { text: putNames(reply, "D", open.map(({ item }) => `«${item.name}»`)) };
  },
  async goals(ask, _, { id, db }, language) {
    const now = day(); const { book, units, data } = await recordsOf(db, id, now); const goals = (data.goals as Goal[]).slice(0, 40);
    const reply = await ask(PROMPTS.goals(language), [`Currency: ${units.label}`, `Today: ${now}`, ...months(book, units, now, 6), ...(goals.length ? ["Current goals:", ...goals.map((goal, index) => `- G${index + 1}: ${plain(savedOf(goal), units)} saved of ${plain(goal.target_amount, units)}${goal.target_date ? `, deadline ${goal.target_date}` : ""}`)] : [])].join("\n"), 8_000);
    return { text: putNames(reply, "G", goals.map((goal) => `«${goal.name}»`)) };
  },
  async budgets(ask, _, { id, db }, language) {
    const { book, units, data } = await recordsOf(db, id, day()); const list = active(book.categories).filter((item) => item.category_type === "expense"); const input = spendingHistory(book, list, data.budgets, units); if (!input) throw new UserError("برای پیشنهاد دادن، حداقل هزینه‌های یک ماه کامل لازم است.");
    const items = parseBudgets(await ask(PROMPTS.budgets(language), input, 8_000)).flatMap(({ name, amount, reason }) => { const item = list.find((entry) => label(entry.name) === name); return item ? [{ id: item.id, amount, reason }] : []; });
    if (!items.length) throw new UserError("این بار پیشنهادی درنیامد. دوباره امتحان کن."); return { items };
  },
};
function spendingHistory({ months: all, categories }: Book, list: Category[], budgets: Budget[], units: Units) {
  const keys = recentMonths(7, units.calendar, day()).slice(0, -1).filter((key) => all.has(key)); const limits = new Map(budgets.map((item) => [item.category_id, item.monthly_limit])); const sums = keys.map((key) => new Map(sumByCategory(all.get(key)!, "expense", categories).map((item) => [item.id, item.amount])));
  const lines = list.filter((item) => sums.some((month) => month.has(item.id))).map((item) => `${label(item.name)}${limits.has(item.id) ? ` (current budget ${plain(Number(limits.get(item.id)), units)})` : ""}: ${sums.map((month) => plain(month.get(item.id) ?? 0, units)).join(", ")}`);
  return lines.length ? [`Currency: ${units.label}`, `Months: ${keys.join(", ")}`, ...lines].join("\n") : "";
}

type Who = NonNullable<Awaited<ReturnType<typeof visitor>>>;
const log = async (user: string, task: string, usage: { input?: number; output?: number }) => { try { await serviceClient()?.rpc("finely_ai_log", { p_user: user, p_task: task, p_input: usage.input ?? 0, p_output: usage.output ?? 0 }); } catch { /* the count must not cost anybody an answer */ } };
export async function runTask(body: Record<string, unknown>, who: Who, signal: AbortSignal): Promise<Response> {
  const task = String(body.task ?? ""); const free = task === "analysis" || task === "chat";
  if (free ? !who.admin : !Object.hasOwn(TASKS, task)) return say(403, { message: "این کار اجازه داده نشده است." });
  const saved = await readConnection(); if (!saved) return say(503, { message: "هوش مصنوعی هنوز وصل نشده است." });
  const connection = { ...saved.settings, key: saved.key }; const { language } = saved.settings; const stop = AbortSignal.any([signal, AbortSignal.timeout(170_000)]);
  if (free) {
    const now = day(); const { book, units, data } = await recordsOf(who.db, who.id, now); const summary = spendingSummary(book, data.budgets, units, now); let messages: ChatMessage[] = [{ role: "user", content: summary }];
    if (task === "chat") { messages = (Array.isArray(body.messages) ? body.messages : []).slice(-20).map((item: ChatMessage) => ({ role: item?.role === "assistant" ? "assistant" as const : "user" as const, content: String(item?.content ?? "").slice(0, 20_000) })); while (messages[0]?.role === "assistant") messages.shift(); if (!messages.length) return say(400, { message: "چیزی نپرسیدی." }); }
    else if (!book.count) return say(400, { message: "هنوز تراکنشی نداری که تحلیل شود." });
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({ async start(controller) {
      const send = (event: object) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch { /* the reader has gone */ } };
      try { const { usage, cut } = await complete(connection, task === "chat" ? PROMPTS.chat(language, summary) : PROMPTS.analysis(language), messages, 16_000, stop, (part) => send({ text: part })); if (cut) send({ text: "\n\n(پاسخ به سقف طول رسید و ناتمام ماند.)" }); await log(who.id, task, usage); send({ done: true }); }
      catch (error) { send({ error: error instanceof UserError ? error.message : "هوش مصنوعی جواب نداد. دوباره امتحان کن." }); }
      try { controller.close(); } catch { /* already closed */ }
    } }), { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
  }
  if (!who.admin) await allow(who.id, saved.settings);
  let failed: unknown;
  const ask: Ask = async (system, input, most) => { try { const { text: reply, usage } = await complete(connection, system, [{ role: "user", content: input }], most, stop); await log(who.id, task, usage); return reply.slice(0, 6_000); } catch (error) { failed = error; throw error; } };
  try { return say(200, await TASKS[task](ask, body, who, language)); }
  catch (error) {
    if (!failed || who.admin) throw error;
    // What went wrong with the service is the admin's business, not the visitor's.
    if (!signal.aborted) await record({ source: "server", code: "AI", message: String((failed as Error).message), path: "/api/ai/ask" }); return say(503, { message: "هوش مصنوعی الان جواب نداد. کمی بعد دوباره امتحان کن." });
  }
}
/** Every answer of these routes that is not a success, in words for a person. */
export async function guarded(work: () => Promise<Response>) {
  try { return await work(); }
  catch (error) { if (error instanceof UserError) return say(400, { message: error.message }); const { code = "", message = "" } = (error ?? {}) as { code?: string; message?: string }; await record({ source: "server", code: code || "AI", message: message || String(error), path: "/api/ai" }); return say(503, { message: "انجام نشد. کمی بعد دوباره امتحان کن." }); }
}
export const NOT_YOURS = () => say(403, { message: "این بخش فقط برای مدیر سایت است." });
