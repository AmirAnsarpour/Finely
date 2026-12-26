"use client";

import { FormEvent, useState } from "react";
import { Card, Dialog, EmptyState, Loading, PageHeader } from "@/components/panel";
import { AppButton, AppColorPicker, AppInput, DeleteButton, Field, Segmented } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { active, currentUserId, loadLedger, swatch, type Category } from "@/lib/finance";
import { useAction, useQuery } from "@/lib/hooks";

const kinds = [["expense", "هزینه"], ["income", "درآمد"]] as const;
const number = new Intl.NumberFormat("fa-IR");

export function CategoriesWorkspace() {
  const { data, error, reload } = useQuery(loadLedger); const [dialog, setDialog] = useState<Category | "new" | null>(null);
  const counts = new Map<string, number>();
  for (const row of data?.transactions ?? []) if (row.category_id) counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + 1);
  return <>
    <PageHeader title="دسته‌بندی‌ها" description="برای اینکه بدانی پول از کجا می‌آید و کجا می‌رود"><AppButton icon="plus" onClick={() => setDialog("new")}>دستهٔ تازه</AppButton></PageHeader>
    {!data ? <Loading error={error} retry={reload} /> : <div className="columns">{kinds.map(([kind, title]) => { const items = active(data.categories).filter((item) => item.category_type === kind); return <Card key={kind} title={title} className="card--list">
      {items.map((item) => <button type="button" className="row row--button row--slim" key={item.id} onClick={() => setDialog(item)}><i className="dot" style={{ background: swatch(item.color) }} /><span className="row__text"><strong>{item.name}</strong></span><small>{number.format(counts.get(item.id) ?? 0)} تراکنش</small></button>)}
      {!items.length && <EmptyState icon="tag" title={`دستهٔ ${title} نداری`} />}
    </Card>; })}</div>}
    {dialog && <CategoryDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

function CategoryDialog({ initial, onClose, onSaved }: { initial?: Category; onClose: () => void; onSaved: () => void }) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState(initial?.name ?? ""); const [kind, setKind] = useState<Category["category_type"]>(initial?.category_type ?? "expense"); const [color, setColor] = useState(initial ? swatch(initial.color) : "#257de0");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!name.trim()) throw new UserError("برای دسته یک نام بنویس.");
      const values = { name: name.trim(), color }; const table = createClient().from("categories");
      // Creating a name that was removed earlier brings that category back instead of hitting the unique constraint.
      must(initial ? await table.update(values).eq("id", initial.id) : await table.upsert({ user_id: await currentUserId(), category_type: kind, archived_at: null, ...values }, { onConflict: "user_id,name,category_type" }));
      onSaved(); onClose();
    });
  }
  const archive = () => void run(async () => { must(await createClient().from("categories").update({ archived_at: new Date().toISOString() }).eq("id", initial!.id)); onSaved(); onClose(); });
  return <Dialog title={initial ? "ویرایش دسته" : "دستهٔ تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    {!initial && <Segmented label="نوع دسته" value={kind} onChange={setKind} options={kinds} />}
    <Field label="نام" wide><AppInput value={name} maxLength={80} required autoFocus={!initial} onChange={(event) => setName(event.target.value)} /></Field>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton onDelete={archive} disabled={busy} label="حذف دسته" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
