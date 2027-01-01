import { addJalaliMonths, today } from "@/lib/dates";
import { fetchAll } from "@/lib/finance";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

export type Goal = { id: string; name: string; target_amount: number; target_date: string | null; note: string; color: string; icon: string | null; goal_contributions: { id: string; amount: number; occurred_on: string }[] };
export const loadGoals = () => fromStart((shared) => shared.goals, () => { const db = createClient(); return fetchAll<Goal>((from, to) => db.from("goals").select("id,name,target_amount,target_date,note,color,icon,goal_contributions(id,amount,occurred_on)", { count: "exact" }).is("archived_at", null).order("created_at", { ascending: false }).order("id").range(from, to)); });
export const savedOf = (goal: Goal) => goal.goal_contributions.reduce((sum, item) => sum + Number(item.amount), 0);
/** What is still missing; nothing once the goal is full. */
export const leftOf = (goal: Goal) => Math.max(0, Number(goal.target_amount) - savedOf(goal));

type Payment = { installment_number: number; paid_on: string | null };
export type Installment = { id: string; name: string; creditor: string | null; monthly_amount: number; total_installments: number; start_on: string; color: string; note: string; installment_payments: Payment[] };
export const loadInstallments = () => fromStart((shared) => shared.installments, () => { const db = createClient(); return fetchAll<Installment>((from, to) => db.from("installments").select("id,name,creditor,monthly_amount,total_installments,start_on,color,note,installment_payments(installment_number,paid_on)", { count: "exact" }).order("start_on").order("id").range(from, to)); });

/** The schedule is derived from the start date; the payments table only records what was actually paid. */
export const dueDate = (item: Installment, number: number) => addJalaliMonths(item.start_on, number - 1);
export function progress(item: Installment) {
  const paid = item.installment_payments.filter((payment) => payment.paid_on).map((payment) => payment.installment_number);
  let next = 1; while (paid.includes(next)) next++;
  return { paid: paid.length, last: Math.max(0, ...paid), left: Math.max(0, item.total_installments - paid.length) * Number(item.monthly_amount), next: next <= item.total_installments ? { number: next, due: dueDate(item, next) } : null };
}
export const daysUntil = (date: string, from = today()) => Math.round((Date.parse(date) - Date.parse(from)) / 86_400_000);
const number = new Intl.NumberFormat("fa-IR");
/** "late" is past due, "soon" is within a week. */
export function dueState(date: string, from?: string) {
  const days = daysUntil(date, from);
  return { days, state: days < 0 ? "late" as const : days <= 7 ? "soon" as const : "later" as const, text: days < 0 ? `${number.format(-days)} روز عقب‌افتاده` : days === 0 ? "امروز" : days === 1 ? "فردا" : `${number.format(days)} روز دیگر` };
}
