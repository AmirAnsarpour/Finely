import { isMissing } from "@/lib/errors";
import { fetchAll } from "@/lib/finance";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

export type Entry = { id: string; direction: "gave" | "got"; amount: number; occurred_on: string; due_on: string | null; account_id: string | null; note: string; created_at: string };
export type Person = { id: string; name: string; note: string; color: string; person_entries: Entry[] };
/** Null when the database does not have these tables yet, so every other page keeps working. */
export const loadPeople = () => fromStart<Person[] | null>((shared) => shared.people, async () => {
  const db = createClient();
  try { return await fetchAll<Person>((from, to) => db.from("people").select("id,name,note,color,person_entries(id,direction,amount,occurred_on,due_on,account_id,note,created_at)", { count: "exact" }).order("name").order("id").range(from, to)); }
  catch (error) { if (isMissing(error)) return null; throw error; }
});
const signed = (entry: Entry) => entry.direction === "gave" ? Number(entry.amount) : -Number(entry.amount);
/** Positive: they owe the user. Negative: the user owes them. */
export const netOf = (person: Person, until = "9999") => person.person_entries.reduce((sum, entry) => entry.occurred_on <= until ? sum + signed(entry) : sum, 0);
export const netOfAll = (people: Person[], until?: string) => people.reduce((sum, person) => sum + netOf(person, until), 0);
/** Entries with a date to settle by, as far as they are still open. What was paid back counts against the oldest first. */
export function openDues(person: Person) {
  const net = netOf(person); const direction = net > 0 ? "gave" : "got"; const entries = person.person_entries.filter((entry) => entry.direction === direction).sort((a, b) => a.occurred_on.localeCompare(b.occurred_on) || a.created_at.localeCompare(b.created_at));
  let settled = entries.reduce((sum, entry) => sum + Number(entry.amount), 0) - Math.abs(net);
  return entries.flatMap((entry) => { const covered = Math.min(settled, Number(entry.amount)); settled -= covered; const left = Number(entry.amount) - covered; return left > 0 && entry.due_on ? [{ person, due: entry.due_on, amount: net > 0 ? left : -left }] : []; });
}
