import { must } from "@/lib/errors";
import { fetchAll } from "@/lib/finance";
import { dataChanged } from "@/lib/changes";
import { createClient } from "@/lib/supabase/client";

export type Toast = { text: string; undo?: () => Promise<void> };
export const showToast = (toast: Toast) => window.dispatchEvent(new CustomEvent("finely:toast", { detail: toast }));

/** Ids travel in the address of a request, which has a limited length. */
export const inChunks = <T,>(items: T[], size = 100) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
type Row = Record<string, unknown> & { id: string };
/** Rows that go away with the deleted one, or, with `relink`, only lose their link to it. */
type Child = { table: string; column: string; relink?: boolean };

/** Deletes rows and offers to put them back exactly as they were, with the same ids. */
export async function removeWithUndo(text: string, table: string, ids: string[], children: Child[] = []) {
  const db = createClient(); const rows: Row[] = [];
  const kept = await Promise.all(children.map(async (child) => ({ ...child, rows: (await Promise.all(inChunks(ids).map((chunk) => fetchAll<Row>((from, to) => db.from(child.table).select("*", { count: "exact" }).in(child.column, chunk).order("id").range(from, to))))).flat() })));
  for (const chunk of inChunks(ids)) rows.push(...must(await db.from(table).delete().in("id", chunk).select("*")) as Row[]);
  dataChanged();
  if (rows.length) showToast({ text, undo: async () => {
    for (const chunk of inChunks(rows, 500)) must(await db.from(table).insert(chunk));
    for (const child of kept) {
      if (!child.relink) { for (const chunk of inChunks(child.rows, 500)) must(await db.from(child.table).insert(chunk)); continue; }
      for (const parent of rows) for (const chunk of inChunks(child.rows.filter((row) => row[child.column] === parent.id))) must(await db.from(child.table).update({ [child.column]: parent.id }).in("id", chunk.map((row) => row.id)));
    }
    dataChanged();
  } });
}

/** Changes one or two columns of many rows, and remembers what they were. */
export async function changeWithUndo<T extends { id: string }>(text: string, table: string, rows: T[], values: Partial<T>) {
  const db = createClient(); const columns = Object.keys(values) as (keyof T)[];
  const write = async (items: T[], next: Partial<T>) => { for (const chunk of inChunks(items)) must(await db.from(table).update(next as never).in("id", chunk.map((row) => row.id))); };
  await write(rows, values); dataChanged();
  const groups = new Map<string, T[]>(); for (const row of rows) { const key = JSON.stringify(columns.map((column) => row[column])); groups.set(key, [...groups.get(key) ?? [], row]); }
  showToast({ text, undo: async () => { for (const group of groups.values()) await write(group, Object.fromEntries(columns.map((column) => [column, group[0][column]])) as Partial<T>); dataChanged(); } });
}
