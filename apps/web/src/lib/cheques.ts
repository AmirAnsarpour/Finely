import { isMissing, must } from "@/lib/errors";
import { currentUserId, fetchAll } from "@/lib/finance";
import { stableId } from "@/lib/ids";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

/** 'paid' was written by the user, 'received' was given to them. */
export type Cheque = { id: string; direction: "paid" | "received"; amount: number; due_on: string; party: string; bank: string; number: string; account_id: string | null; category_id: string | null; note: string; status: "open" | "cleared" | "bounced"; settled_on: string | null };
/** Marks the transaction of a cleared cheque: it was set aside long before, so it is not part of a day's spending. */
export const CHEQUE_TAG = "چک";
const COLUMNS = "id,direction,amount,due_on,party,bank,number,account_id,category_id,note,status,settled_on";

/** Null when the database does not know cheques yet, so every other page keeps working. */
export const loadCheques = () => fromStart<Cheque[] | null>((shared) => shared.cheques, async () => {
  const db = createClient();
  try { return await fetchAll<Cheque>((from, to) => db.from("cheques").select(COLUMNS, { count: "exact" }).order("due_on").order("id").range(from, to)); }
  catch (error) { if (isMissing(error)) return null; throw error; }
});

export const titleOf = ({ direction, party }: Pick<Cheque, "direction" | "party">) => direction === "paid" ? party ? `چک به ${party}` : "چک تو" : party ? `چک از ${party}` : "چک دریافتی";
/** Still waiting to be paid or cashed. */
export const isOpen = (cheque: Cheque) => cheque.status !== "cleared";

/** Clearing moves the money: it records a transaction, whose id follows from the cheque, so a second press changes nothing. */
export async function clearCheque(cheque: Cheque, date: string, account_id: string, category_id: string | null) {
  const db = createClient(); const user_id = await currentUserId(); const paid = cheque.direction === "paid";
  must(await db.from("transactions").upsert({ id: await stableId(`${cheque.id}/cleared`), user_id, transaction_type: paid ? "expense" : "income", amount: cheque.amount, occurred_on: date, account_id, category_id, note: titleOf(cheque), tags: [CHEQUE_TAG] }, { onConflict: "id" }));
  must(await db.from("cheques").update({ status: "cleared", settled_on: date, account_id, category_id }).eq("id", cheque.id));
}
/** Back to waiting, or bounced. Takes the transaction of a cleared one away again. */
export async function reopenCheque(cheque: Cheque, status: "open" | "bounced") {
  const db = createClient(); must(await db.from("cheques").update({ status, settled_on: null }).eq("id", cheque.id));
  if (cheque.status === "cleared") must(await db.from("transactions").delete().eq("id", await stableId(`${cheque.id}/cleared`)));
}
export async function saveCheque(id: string, values: Omit<Cheque, "id" | "status" | "settled_on">) { must(await createClient().from("cheques").upsert({ id, user_id: await currentUserId(), ...values }, { onConflict: "id" })); }
