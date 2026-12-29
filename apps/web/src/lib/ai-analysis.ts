import { loadAiState, readAi, streamAi, writeAi } from "@/lib/ai";
import { monthKey, today, type Calendar } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { loadBook } from "@/lib/finance";
import { dataChanged } from "@/lib/hooks";

export async function runAnalysis(calendar: Calendar, onlyIfMissing = false, onText?: (text: string) => void) {
  const [{ on, admin, settings }, analyses] = await Promise.all([loadAiState(), readAi("analyses")]); const month = `${calendar}/${monthKey(today(), calendar)}`;
  if (!on || !admin || !settings || (onlyIfMissing && analyses.some((item) => item.month === month))) return;
  if (!(await loadBook[calendar]()).count) { if (onlyIfMissing) return; throw new UserError("هنوز تراکنشی نداری که تحلیل شود."); }
  const content = await streamAi("analysis", [], onText);
  await writeAi("analyses", [{ id: crypto.randomUUID(), createdAt: new Date().toISOString(), month, content, model: settings.model }, ...await readAi("analyses")].slice(0, 60));
  dataChanged();
}
