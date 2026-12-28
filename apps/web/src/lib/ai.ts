import { complete, type ChatMessage, type Connection, type Provider } from "@/lib/ai-client";
import { type Calendar, monthKey, monthLabel, shiftMonth, today } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { type Book, type Budget, sumByCategory, totals } from "@/lib/finance";
import { createClient } from "@/lib/supabase/client";

export type AiConfig = Connection & { language: "fa" | "en" | "auto"; autoMonthly: boolean };
export type Analysis = { id: string; createdAt: string; month: string; content: string; model: string };
export type UsageEntry = { at: string; purpose: string; model: string; input?: number; output?: number };
type Store = { config: AiConfig | null; analyses: Analysis[]; chat: ChatMessage[]; usage: UsageEntry[] };
const empty: Store = { config: null, analyses: [], chat: [], usage: [] };

// Kept in this browser only and per user, so another person signing in here never sees or spends someone else's key.
async function storageKey(part: keyof Store) {
  const { data: { session } } = await createClient().auth.getSession();
  if (!session) throw new UserError("نشستت منقضی شده است. دوباره وارد شو.");
  return `finely.ai.${session.user.id}.${part}`;
}
async function read<K extends keyof Store>(part: K): Promise<Store[K]> { const raw = localStorage.getItem(await storageKey(part)); return raw ? JSON.parse(raw) as Store[K] : empty[part]; }
export async function writeAi<K extends keyof Store>(part: K, value: Store[K]) {
  const key = await storageKey(part);
  if (value === null) return localStorage.removeItem(key);
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { throw new UserError("حافظهٔ این مرورگر پر است یا اجازهٔ ذخیره نمی‌دهد."); }
}
/** Needs no session, so it also works when signing out because the session is already gone. */
export function forgetAiKeys() { for (const key of Object.keys(localStorage)) if (/^finely\.ai\..+\.config$/.test(key)) localStorage.removeItem(key); }
export const loadAiConfig = () => read("config");
export const loadAi = async (): Promise<Store> => ({ config: await read("config"), analyses: await read("analyses"), chat: await read("chat"), usage: await read("usage") });

export const DEFAULT_MODEL: Partial<Record<Provider, string>> = { anthropic: "claude-opus-5-6" };

/** The one door to the model for every feature: uses the saved connection and logs the token counts. */
export async function askAi(purpose: string, system: string, input: string | ChatMessage[], onText?: (text: string) => void, signal?: AbortSignal) {
  const config = await loadAiConfig(); if (!config) throw new UserError("اول در صفحهٔ «تحلیل هوشمند» یک سرویس وصل کن.");
  const result = await complete(config, system, typeof input === "string" ? [{ role: "user", content: input }] : input, onText, signal);
  const entry: UsageEntry = { at: new Date().toISOString(), purpose, model: config.model, ...result.usage };
  await writeAi("usage", [entry, ...await read("usage")].slice(0, 500)).catch(() => {}); // the log must never cost the user an answer
  return result.cut ? `${result.text}\n\n(پاسخ به سقف طول رسید و ناتمام ماند.)` : result.text;
}

/** Plain Latin digits in the unit the user sees, which models read more reliably than Persian ones. */
export type Units = { label: string; toInput: (stored: number) => string; calendar: Calendar };
export const plain = (amount: number, units: Units) => `${amount < 0 ? "-" : ""}${units.toInput(amount)}`;
export const recentMonths = (count: number, calendar: Calendar) => { const now = monthKey(today(), calendar); return Array.from({ length: count }, (_, index) => shiftMonth(now, index - count + 1)); };

/** Category totals per month and nothing else: no notes, tags, account names or single transactions leave the browser. */
export function spendingSummary({ months, categories }: Book, budgets: Budget[], units: Units) {
  const limits = new Map(budgets.map((item) => [item.category_id, Number(item.monthly_limit)])); const keys = recentMonths(6, units.calendar);
  const lines = [`Currency: ${units.label}`, `The last month listed is still in progress (today is ${today()}).`];
  for (const key of keys) {
    const rows = months.get(key) ?? []; const sums = totals(rows);
    lines.push("", `## ${monthLabel(key, units.calendar)} (${key})`, `Income: ${plain(sums.income, units)} | Expenses: ${plain(sums.expense, units)} | Net: ${plain(sums.net, units)}`);
    for (const type of ["expense", "income"] as const) for (const item of sumByCategory(rows, type, categories)) lines.push(`- ${item.name} [${type}]: ${plain(item.amount, units)}${limits.has(item.id) ? ` (monthly budget: ${plain(limits.get(item.id)!, units)})` : ""}`);
  }
  return lines.join("\n");
}

const language = (config: AiConfig) => config.language === "fa" ? "Respond in Persian (Farsi), in a friendly informal tone." : config.language === "en" ? "Respond in English." : "Respond in the language of the category names.";
const FORMAT = `Use only this Markdown subset: "## " headings, "- " bullets, "**bold**", and blank lines between paragraphs. No tables, code blocks, links or numbered lists.`;
const prompt = (config: AiConfig, ...parts: string[]) => [...parts, "Ground every statement in the numbers given and quote them. Be brief.", language(config), FORMAT].join("\n");
export const PROMPTS = {
  analysis: (config: AiConfig) => prompt(config, "You are a personal finance analyst helping someone understand their own spending. You receive six months of totals per category.", "Say what is driving increases and in which categories, which categories are heading the wrong way, and give specific suggestions for spending better. A few short sections."),
  chat: (config: AiConfig, data: string) => prompt(config, "You are a personal finance assistant talking with someone about their own finances. This is their data, category totals per month only:", "", data, "", "If this data cannot answer a question, say so instead of guessing."),
  category: (config: AiConfig) => prompt(config, "You are a personal finance analyst. You receive one expense category's monthly totals.", "Describe its trend, point out unusual months, and give one or two practical suggestions for this category."),
  debts: (config: AiConfig) => prompt(config, "You are a personal finance analyst specialising in paying off debt. You receive someone's active instalment debts and recent income and expenses. Interest rates are unknown.", "Recommend an order for paying them off early if there is money left over, with one line of reasoning per debt, and name the general strategy you used."),
  goals: (config: AiConfig) => prompt(config, "You are a personal finance analyst. You receive someone's recent monthly income, expenses and surplus, and their current savings goals.", "Suggest two or three realistic goals, each with a target amount and a deadline that the average surplus can support, and check whether the current goals are on track."),
  budgets: (config: AiConfig) => ["You are a personal finance analyst. For each expense category you receive its spending in recent complete months, oldest first.", "Suggest a realistic monthly budget for each: a little headroom over normal months, following a clear trend rather than a blind average.", "Reply with exactly one line per category and nothing else, in this format:", "CategoryName|Amount|OneShortReason", "Copy the category name verbatim. Amount is digits only, in the same currency.", language(config)].join("\n"),
  pickCategory: "You categorise personal finance transactions. Given a list of category names and a short note, reply with exactly one name copied verbatim from the list and nothing else. If none fits, reply with exactly: NONE",
  quickAdd: (expense: string[], income: string[], units: Units, jalali: string) => ["You turn a short description of a transaction, usually in Persian, into structured fields.", `Today is ${today()} (${jalali} in the Persian calendar).`, "Reply with exactly one line and nothing else, in this format:", "TYPE|CATEGORY|AMOUNT|DATE|NOTE", "- TYPE: expense or income", `- CATEGORY: one name copied verbatim. Expense: ${expense.join(", ") || "(none)"}. Income: ${income.join(", ") || "(none)"}`, `- AMOUNT: digits only, in ${units.label}. "هزار" is a thousand and "میلیون" or "تومن" follow normal Iranian usage. Convert if another of rial or toman is named (1 toman = 10 rial).`, "- DATE: YYYY-MM-DD in the Gregorian calendar, resolved from words such as دیروز; today if none is given; never in the future", "- NOTE: a short clean description in the user's language, or - if there is nothing beyond the category"].join("\n"),
};

export function parseQuickAdd(reply: string, now: string) {
  const parts = (reply.trim().split("\n").find((line) => line.split("|").length === 5) ?? "").split("|").map((part) => part.trim());
  const amount = Number(parts[2]?.replace(/[,٬\s]/g, ""));
  if (parts.length !== 5 || !(amount > 0)) throw new UserError("از این جمله مبلغ یا موضوعی پیدا نشد. مثلاً بنویس «دیروز ۱۲۰ هزار تومن ناهار».");
  return { type: parts[0].toLowerCase() === "income" ? "income" as const : "expense" as const, category: parts[1], amount: String(Math.round(amount)), date: /^\d{4}-\d{2}-\d{2}$/.test(parts[3]) && !Number.isNaN(Date.parse(parts[3])) && parts[3] <= now ? parts[3] : now, note: parts[4] === "-" ? "" : parts[4].slice(0, 1000) };
}
export function parseBudgets(reply: string) {
  return reply.split("\n").map((line) => line.split("|").map((part) => part.trim())).filter((parts) => parts.length >= 3 && Number(parts[1].replace(/[,٬\s]/g, "")) > 0).map(([name, amount, ...reason]) => ({ name: name.replace(/^[-*]\s*/, ""), amount: String(Math.round(Number(amount.replace(/[,٬\s]/g, "")))), reason: reason.join("|") }));
}
