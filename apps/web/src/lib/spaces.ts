import { monthEnd, monthKey, monthStart, today, type Calendar } from "@/lib/dates";
import { isMissing, must } from "@/lib/errors";
import { perCalendar } from "@/lib/finance";
import { createClient } from "@/lib/supabase/client";

export type Member = { id: string; name: string; owner: boolean; me: boolean; left: boolean; /** Positive: the others owe them. */ net: number; paid: number };
export type Space = { id: string; name: string; color: string; monthly_limit: number | null; spent: number; members: Member[] };
export type SpaceExpense = { id: string; kind: "expense" | "settlement"; paid_by: string; split: string[]; amount: number; occurred_on: string; note: string; created_by: string | null };

/** Null when the database does not have shared spaces yet. */
export const loadSpaces = perCalendar(async (calendar: Calendar): Promise<Space[] | null> => {
  const month = monthKey(today(), calendar); const result = await createClient().rpc("finely_spaces", { p_from: monthStart(month, calendar), p_to: monthEnd(month, calendar) }, { get: true });
  return isMissing(result.error) ? null : must(result) as Space[];
});
export async function loadExpenses(space: string, limit: number) {
  const result = await createClient().from("space_expenses").select("id,kind,paid_by,split,amount,occurred_on,note,created_by", { count: "exact" }).eq("space_id", space).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).order("id").range(0, limit - 1);
  return { rows: (must(result) ?? []) as SpaceExpense[], count: result.count ?? 0 };
}

/** Few payments that bring everyone to zero: the one who owes most pays the one who is owed most, until nothing is left. */
export function settlements(members: Pick<Member, "id" | "net">[]) {
  const open = members.map(({ id, net }) => ({ id, net: Number(net) })).filter(({ net }) => net); const payments: { from: string; to: string; amount: number }[] = [];
  while (open.length > 1) {
    open.sort((a, b) => a.net - b.net); const from = open[0]; const to = open[open.length - 1]; const amount = Math.min(-from.net, to.net); if (amount <= 0) break;
    payments.push({ from: from.id, to: to.id, amount }); from.net += amount; to.net -= amount;
    for (const item of [from, to]) if (!item.net) open.splice(open.indexOf(item), 1);
  }
  return payments;
}
