import { askAi, loadAi, PROMPTS, spendingSummary, writeAi, type Units } from "@/lib/ai";
import { monthKey, today } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { loadBook, loadBudgets } from "@/lib/finance";
import { dataChanged } from "@/lib/hooks";

export async function runAnalysis(units: Units, onlyIfMissing = false, onText?: (text: string) => void) {
  const { config, analyses } = await loadAi(); const month = `${units.calendar}/${monthKey(today(), units.calendar)}`;
  if (!config || (onlyIfMissing && analyses.some((item) => item.month === month))) return;
  const [book, budgets] = await Promise.all([loadBook[units.calendar](), loadBudgets()]);
  if (!book.count) { if (onlyIfMissing) return; throw new UserError("هنوز تراکنشی نداری که تحلیل شود."); }
  const content = await askAi("analysis", PROMPTS.analysis(config), spendingSummary(book, budgets, units), onText);
  await writeAi("analyses", [{ id: crypto.randomUUID(), createdAt: new Date().toISOString(), month, content, model: config.model }, ...(await loadAi()).analyses].slice(0, 60));
  dataChanged();
}
