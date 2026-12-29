import { type Calendar, monthKey, monthLabel, shiftMonth, today } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { type Book, type Budget, sumByCategory, totals } from "@/lib/finance";
import { createClient } from "@/lib/supabase/client";

// The admin connects one AI service for the whole site. This browser only names a task; the server writes the request, holds the key and counts (lib/ai-server.ts).
export type Provider = "anthropic" | "openai" | "google" | "custom";
export const PROVIDERS: Record<Provider, string> = { anthropic: "Anthropic (Claude)", openai: "OpenAI", google: "Google (Gemini)", custom: "سازگار با OpenAI" };
export const DEFAULT_MODEL: Partial<Record<Provider, string>> = { anthropic: "claude-opus-5-6" };
export type Connection = { provider: Provider; key: string; model: string; baseUrl: string };
export type AiSettings = Omit<Connection, "key"> & { language: "fa" | "en" | "auto"; autoMonthly: boolean; /** Requests a day. */ perPerson: number; everyone: number };
export type UsageRow = { task: string; count: number; people: number; input: number; output: number };
export type AiState = { on: boolean; admin: boolean; /** Nobody is named as admin yet; this is the visitor's own id. */ unclaimed?: string; settings?: AiSettings; usage?: UsageRow[] };
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Analysis = { id: string; createdAt: string; month: string; content: string; model: string };

async function call(path: string, init?: RequestInit) {
  let response: Response; try { response = await fetch(`/api/ai${path}`, { ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined }); } catch (error) { if (init?.signal?.aborted) throw error; throw new TypeError("Failed to fetch"); }
  if (response.ok) return response;
  const { message } = await response.json().catch(() => ({})) as { message?: string }; throw new UserError(message ?? "هوش مصنوعی الان جواب نداد. کمی بعد دوباره امتحان کن.");
}
let state: Promise<AiState> | null = null;
/** Asked once per opened page. Without an answer everything works, only without these helpers. */
export function loadAiState() {
  state ??= call("").then(async (response) => { const answer = await response.json() as AiState; if (!answer.admin || answer.on) forgetAiKeys(); return answer; }).catch(() => { state = null; return { on: false, admin: false }; });
  return state;
}
export async function saveAi(settings: AiSettings, key: string) { await call("", { method: "PUT", body: JSON.stringify({ ...settings, key }) }); state = null; }
export async function removeAi() { await call("", { method: "DELETE" }); state = null; }
export const listAiModels = async (connection: Connection) => (await (await call("/models", { method: "POST", body: JSON.stringify(connection) })).json() as { models: string[] }).models;

export type QuickAdd = { type: "income" | "expense"; category: string | null; amount: string; date: string; note: string };
type Answers = { guess: { id: string | null }; "quick-add": QuickAdd; budgets: { items: { id: string; amount: string; reason: string }[] }; category: { text: string }; debts: { text: string }; goals: { text: string } };
export const askAi = async <T extends keyof Answers>(task: T, input: Record<string, string> = {}, signal?: AbortSignal) => await (await call("/ask", { method: "POST", body: JSON.stringify({ task, ...input }), signal })).json() as Answers[T];
/** The two free-form tasks, for the admin only. `onText` receives everything written so far. */
export async function streamAi(task: "analysis" | "chat", messages: ChatMessage[], onText?: (text: string) => void, signal?: AbortSignal) {
  const response = await call("/ask", { method: "POST", body: JSON.stringify({ task, messages }), signal }); const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader(); let buffer = ""; let text = ""; let done = false;
  for (;;) {
    const part = await reader.read(); if (part.done) break; const lines = (buffer + part.value).split("\n"); buffer = lines.pop()!;
    for (const line of lines) if (line.startsWith("data:")) { const event = JSON.parse(line.slice(5)) as { text?: string; error?: string; done?: boolean }; if (event.error) throw new UserError(event.error); if (event.done) done = true; if (event.text) { text += event.text; onText?.(text); } }
  }
  if (!done) throw new UserError("ارتباط وسط پاسخ قطع شد. دوباره امتحان کن."); return text;
}

// The admin's own analyses and chat stay in this browser.
type Store = { analyses: Analysis[]; chat: ChatMessage[] };
async function storageKey(part: string) {
  const { data: { session } } = await createClient().auth.getSession();
  if (!session) throw new UserError("نشستت منقضی شده است. دوباره وارد شو.");
  return `finely.ai.${session.user.id}.${part}`;
}
export async function readAi<K extends keyof Store>(part: K): Promise<Store[K]> { const raw = localStorage.getItem(await storageKey(part)); return raw ? JSON.parse(raw) as Store[K] : []; }
export async function writeAi<K extends keyof Store>(part: K, value: Store[K]) { const key = await storageKey(part); try { localStorage.setItem(key, JSON.stringify(value)); } catch { throw new UserError("حافظهٔ این مرورگر پر است یا اجازهٔ ذخیره نمی‌دهد."); } }
/** Until December 2026 everybody kept a key of their own here. The admin's is offered once more when connecting. */
export async function oldConnection() { try { return JSON.parse(localStorage.getItem(await storageKey("config")) ?? "null") as (Connection & Partial<AiSettings>) | null; } catch { return null; } }
export function forgetAiKeys() { try { for (const key of Object.keys(localStorage)) if (/^finely\.ai\..+\.(config|usage)$/.test(key)) localStorage.removeItem(key); } catch { /* storage unavailable */ } }

/** Plain Latin digits in the unit the user sees, which models read more reliably than Persian ones. */
export type Units = { label: string; toInput: (stored: number) => string; calendar: Calendar };
export const plain = (amount: number, units: Units) => `${amount < 0 ? "-" : ""}${units.toInput(amount)}`;
export const recentMonths = (count: number, calendar: Calendar, now = today()) => { const month = monthKey(now, calendar); return Array.from({ length: count }, (_, index) => shiftMonth(month, index - count + 1)); };

/** Category totals per month and nothing else: no notes, tags, account names or single transactions. The page shows the same text the server sends. */
export function spendingSummary({ months, categories }: Pick<Book, "months" | "categories">, budgets: Budget[], units: Units, now = today()) {
  const limits = new Map(budgets.map((item) => [item.category_id, Number(item.monthly_limit)])); const keys = recentMonths(6, units.calendar, now);
  const lines = [`Currency: ${units.label}`, `The last month listed is still in progress (today is ${now}).`];
  for (const key of keys) {
    const rows = months.get(key) ?? []; const sums = totals(rows);
    lines.push("", `## ${monthLabel(key, units.calendar)} (${key})`, `Income: ${plain(sums.income, units)} | Expenses: ${plain(sums.expense, units)} | Net: ${plain(sums.net, units)}`);
    for (const type of ["expense", "income"] as const) for (const item of sumByCategory(rows, type, categories)) { lines.push(`- ${item.name} [${type}]: ${plain(item.amount, units)}${limits.has(item.id) ? ` (monthly budget: ${plain(limits.get(item.id)!, units)})` : ""}`); for (const part of item.parts) lines.push(`  - ${part.name}: ${plain(part.amount, units)}`); }
  }
  return lines.join("\n");
}
