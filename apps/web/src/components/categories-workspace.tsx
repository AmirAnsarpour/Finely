"use client";

import { FormEvent, useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader } from "@/components/panel";
import { AppAmountInput, AppButton, AppColorPicker, AppIconPicker, AppInput, AppSelect, DeleteButton, Field, Segmented } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { active, currentUserId, loadBudgets, perCalendar, readBook, swatch, treeOf, type Budget, type Category } from "@/lib/finance";
import { categoryIcon, iconFor, PICKABLE } from "@/lib/category-icon";
import { changeWithUndo } from "@/lib/undo";
import { monthKey, today } from "@/lib/dates";
import { useAction, useQuery } from "@/lib/hooks";

const kinds = [["expense", "هزینه"], ["income", "درآمد"]] as const;
const number = new Intl.NumberFormat("fa-IR");
const loadPage = perCalendar(async (calendar) => { const [book, budgets] = await Promise.all([readBook(calendar), loadBudgets()]); return { book, budgets }; });

export function CategoriesWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const [dialog, setDialog] = useState<Category | "new" | { under: Category } | null>(null); const [sorting, setSorting] = useState(false);
  const counts = new Map<string, number>(); const budgets = new Map(data?.budgets.map((item) => [item.category_id, item]));
  for (const row of [...data?.book.months.values() ?? []].flat()) if (row.category_id) counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + row.count);
  const month = new Map<string, number>(); const parents = new Map(data?.book.categories.map((item) => [item.id, item.parent_id])); // what a main category has includes its subcategories
  if (data && ready) for (const row of data.book.months.get(monthKey(today(), calendar)) ?? []) for (const id of [row.category_id, parents.get(row.category_id ?? "")]) if (id) month.set(id, (month.get(id) ?? 0) + Number(row.amount));
  const listOf = (kind: Category["category_type"]) => active(data?.book.categories ?? []).filter((item) => item.category_type === kind);
  return <>
    <PageHeader title="دسته‌بندی‌ها" description="برای اینکه بدانی پول از کجا می‌آید و کجا می‌رود"><AppButton variant="soft" icon={sorting ? "check" : "swap"} disabled={!data || !ready} onClick={() => setSorting(!sorting)}>{sorting ? "تمام" : "مرتب‌سازی"}</AppButton><AppButton icon="plus" disabled={!ready} onClick={() => setDialog("new")}>دستهٔ تازه</AppButton></PageHeader>
    {!data || !ready ? <Loading shape="columns" error={error} retry={reload} /> : <div className="columns">{kinds.map(([kind, title]) => { const items = listOf(kind); return <Card key={kind} title={title} className="card--list">
      {sorting ? <SortableTree items={items} onSaved={reload} /> : treeOf(items).flatMap(({ item, children }) => [item, ...children]).map((item) => { const budget = budgets.get(item.id); return <button type="button" className={`row row--button${item.parent_id && items.some((other) => other.id === item.parent_id) ? " row--child" : ""}`} key={item.id} onClick={() => setDialog(item)}><Badge icon={categoryIcon(item)} color={swatch(item.color)} /><span className="row__text"><strong>{item.name}</strong>{budget && <small>سقف ماهانه: <Money amount={budget.monthly_limit} compact /></small>}</span><span className="row__end">{month.has(item.id) && <b><Money amount={month.get(item.id)!} compact /></b>}<small>{month.has(item.id) ? "این ماه · " : ""}{number.format(counts.get(item.id) ?? 0)} تراکنش</small></span></button>; })}
      {!items.length && <EmptyState icon="tag" title={`دستهٔ ${title} نداری`} />}
    </Card>; })}</div>}
    {dialog && <CategoryDialog key={dialog === "new" ? "new" : "under" in dialog ? `under/${dialog.under.id}` : dialog.id} onOpen={setDialog} under={dialog !== "new" && "under" in dialog ? dialog.under : undefined} all={data?.book.extended ? active(data.book.categories) : null} initial={dialog === "new" || "under" in dialog ? undefined : dialog} budget={dialog === "new" || "under" in dialog ? undefined : budgets.get(dialog.id)} nextOrder={Math.max(-1, ...(data?.book.categories ?? []).map((item) => item.sort_order)) + 1} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

/** Main categories first, then the subcategories of each one among themselves. */
function SortableTree({ items, onSaved }: { items: Category[]; onSaved: () => void }) {
  const tree = treeOf(items); return <><SortableList items={tree.map(({ item }) => item)} onSaved={onSaved} />{tree.filter(({ children }) => children.length > 1).map(({ item, children }) => <div key={item.id}><h3 className="section-label sort-label">زیردسته‌های «{item.name}»</h3><SortableList items={children} onSaved={onSaved} /></div>)}</>;
}

/** Drag with a mouse, or use the arrows on touch and keyboard. The order is saved after every move. */
function SortableList({ items, onSaved }: { items: Category[]; onSaved: () => void }) {
  const [order, setOrder] = useState(items); const [dragged, setDragged] = useState<string | null>(null); const { busy, error, run } = useAction();
  const save = (next: Category[]) => void run(async () => {
    try {
      const db = createClient(); const changed = next.map((item, index) => ({ id: item.id, index, before: item.sort_order })).filter((item) => item.index !== item.before);
      for (const result of await Promise.all(changed.map((item) => db.from("categories").update({ sort_order: item.index }).eq("id", item.id)))) must(result);
      setOrder(next.map((item, sort_order) => ({ ...item, sort_order }))); onSaved();
    } catch (reason) { setOrder(items); throw reason; }
  });
  const moved = (from: number, to: number) => { const next = [...order]; next.splice(to, 0, ...next.splice(from, 1)); return next; };
  const step = (index: number, offset: number) => { const next = moved(index, index + offset); setOrder(next); save(next); };
  return <>{order.map((item, index) => <div className={`row row--sort${dragged === item.id ? " is-dragged" : ""}`} key={item.id} draggable={!busy} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setDragged(item.id); }} onDragOver={(event) => { if (!dragged) return; event.preventDefault(); const from = order.findIndex((entry) => entry.id === dragged); if (from >= 0 && from !== index) setOrder(moved(from, index)); }} onDrop={(event) => event.preventDefault()} onDragEnd={() => { setDragged(null); save(order); }}>
    <Badge icon={categoryIcon(item)} color={swatch(item.color)} /><span className="row__text"><strong>{item.name}</strong></span>
    <button type="button" className="icon-button" aria-label={`بالا بردن ${item.name}`} disabled={busy || !index} onClick={() => step(index, -1)}><Icon name="up" size={17} /></button><button type="button" className="icon-button" aria-label={`پایین بردن ${item.name}`} disabled={busy || index === order.length - 1} onClick={() => step(index, 1)}><Icon name="down" size={17} /></button>
  </div>)}{error && <p className="message is-error" role="alert">{error}</p>}</>;
}

function CategoryDialog({ all, initial, under: given, budget, nextOrder, onOpen, onClose, onSaved }: { /** The main category a new one is made for. */ under?: Category; onOpen: (next: Category | { under: Category }) => void; /** Null when the database does not know subcategories. */ all: Category[] | null; initial?: Category; budget?: Budget; nextOrder: number; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [name, setName] = useState(initial?.name ?? ""); const [kind, setKind] = useState<Category["category_type"]>(initial?.category_type ?? given?.category_type ?? "expense"); const [color, setColor] = useState(initial || given ? swatch((initial ?? given)!.color) : "#257de0");
  // Until one is picked, the icon keeps following the name.
  const [picked, setPicked] = useState(initial?.icon ? categoryIcon(initial) : null); const icon = picked ?? iconFor(name);
  const [limit, setLimit] = useState(budget ? toInput(budget.monthly_limit) : ""); const [rollover, setRollover] = useState(budget?.rollover ?? false);
  const children = (all ?? []).filter((item) => initial && item.parent_id === initial.id); const mains = (all ?? []).filter((item) => item.category_type === kind && !item.parent_id && item.id !== initial?.id);
  const [parent, setParent] = useState(initial?.parent_id ?? given?.id ?? "none"); const under = mains.find((item) => item.id === parent)?.id ?? null;
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!name.trim()) throw new UserError("برای دسته یک نام بنویس.");
      const db = createClient(); const user_id = await currentUserId(); const values = { name: name.trim(), color, icon: picked, ...(all && !children.length ? { parent_id: under } : {}) };
      // Creating a name that was removed earlier brings that category back instead of hitting the unique constraint.
      const { id } = must(initial ? await db.from("categories").update(values).eq("id", initial.id).select("id").single() : await db.from("categories").upsert({ user_id, category_type: kind, archived_at: null, sort_order: nextOrder, ...values }, { onConflict: "user_id,name,category_type" }).select("id").single())!;
      const monthly_limit = limit ? toStorage(limit, budget?.monthly_limit) : 0;
      if (kind === "expense" && monthly_limit) must(await db.from("budgets").upsert({ user_id, category_id: id, monthly_limit, rollover }, { onConflict: "user_id,category_id" }));
      else if (budget) must(await db.from("budgets").delete().eq("id", budget.id));
      onSaved(); onClose();
    });
  }
  const archive = () => void run(async () => { await changeWithUndo(children.length ? "دسته و زیردسته‌هایش حذف شد." : "دسته حذف شد.", "categories", [initial!, ...children].map(({ id }) => ({ id, archived_at: null as string | null })), { archived_at: new Date().toISOString() }); onClose(); });
  return <Dialog title={initial ? "ویرایش دسته" : "دستهٔ تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <div className="preview field--wide"><Badge icon={icon} color={color} /><strong>{name.trim() || "نام دسته"}</strong></div>
    {!initial && <Segmented label="نوع دسته" value={kind} onChange={setKind} options={kinds} />}
    <Field label="نام" wide><AppInput value={name} maxLength={80} required autoFocus={!initial} onChange={(event) => setName(event.target.value)} /></Field>
    {all && initial && !initial.parent_id && <div className="field field--wide"><span>زیردسته‌ها</span><div className="presets">{children.map((item) => <button type="button" className="chip" key={item.id} onClick={() => onOpen(item)}>{item.name}</button>)}<button type="button" className="chip" onClick={() => onOpen({ under: initial })}><Icon name="plus" size={14} />زیردستهٔ تازه</button></div></div>}
    {all && (!children.length && mains.length > 0 && <Field label="زیردستهٔ" wide><AppSelect value={under ?? "none"} onValueChange={(id) => { setParent(id); const main = mains.find((item) => item.id === id); if (main && !initial) setColor(swatch(main.color)); }} options={[{ value: "none", label: "هیچ‌کدام؛ خودش دستهٔ اصلی است" }, ...mains.map((item) => ({ value: item.id, label: item.name }))]} /></Field>)}
    <div className="field field--wide"><span>آیکون</span><AppIconPicker value={icon} onValueChange={setPicked} options={PICKABLE} color={color} /></div>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {kind === "expense" && <><Field label={`بودجهٔ ماهانه (${label}، اختیاری)`} wide><AppAmountInput value={limit} onValueChange={setLimit} placeholder="بدون سقف" /></Field>
      {limit && <label className="check"><input type="checkbox" checked={rollover} onChange={(event) => setRollover(event.target.checked)} />باقی‌ماندهٔ هر ماه به ماه بعد اضافه شود</label>}</>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={archive} disabled={busy} label="حذف دسته" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
