"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AppAmountInput, AppButton, AppInput, AppSelect } from "@/components/ui-controls";
import { PanelSkeleton } from "@/components/panel-skeleton";
import { RowDialog } from "@/components/row-dialog";
import { useCurrency } from "@/components/currency-provider";

type Item = { id: string; name: string; account_type?: string; category_type?: string; opening_balance?: number };
const PAGE_SIZE = 20;

export function CollectionManager({ kind }: { kind: "accounts" | "categories" }) {
  const { label: currencyLabel, toStorage, format } = useCurrency();
  const supabase = useMemo(() => createClient(), []); const isAccount = kind === "accounts";
  const [items, setItems] = useState<Item[]>([]); const [hasMore, setHasMore] = useState(false); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [status, setStatus] = useState(""); const [selected, setSelected] = useState<Item | null>(null);
  const [name, setName] = useState(""); const [variant, setVariant] = useState(isAccount ? "bank" : "expense"); const [opening, setOpening] = useState("");
  const variants = isAccount ? [["bank", "بانک"], ["cash", "نقدی"], ["wallet", "کیف پول"], ["credit", "اعتباری"]] : [["expense", "هزینه"], ["income", "درآمد"]];
  async function load(offset = 0, append = false) {
    setLoading(!append);
    const query = isAccount ? supabase.from("accounts").select("id,name,account_type,opening_balance").is("archived_at", null).order("created_at") : supabase.from("categories").select("id,name,category_type").is("archived_at", null).order("sort_order").order("name");
    const result = await query.range(offset, offset + PAGE_SIZE);
    if (result.error) setStatus(result.error.message); else { const page = result.data as Item[]; setItems((old) => append ? [...old, ...page.slice(0, PAGE_SIZE)] : page.slice(0, PAGE_SIZE)); setHasMore(page.length > PAGE_SIZE); }
    setLoading(false);
  }
  useEffect(() => { void load(); }, [kind]);
  async function create(event: FormEvent) { event.preventDefault(); if (!name.trim()) return; setSaving(true); const { data: { user } } = await supabase.auth.getUser(); if (!user) { setStatus("ابتدا وارد شو."); setSaving(false); return; } const result = isAccount ? await supabase.from("accounts").insert({ user_id: user.id, name: name.trim(), account_type: variant, opening_balance: toStorage(Number(opening || 0)) }) : await supabase.from("categories").insert({ user_id: user.id, name: name.trim(), category_type: variant }); setSaving(false); if (result.error) return setStatus(result.error.message); setName(""); setOpening(""); await load(); }
  async function saveSelected(event: FormEvent) { event.preventDefault(); if (!selected || !name.trim()) return; setSaving(true); const values = isAccount ? { name: name.trim(), account_type: variant, opening_balance: toStorage(Number(opening || 0)) } : { name: name.trim(), category_type: variant }; const result = await supabase.from(kind).update(values).eq("id", selected.id); setSaving(false); if (result.error) return setStatus(result.error.message); setSelected(null); await load(); }
  async function removeSelected() { if (!selected || !confirm(`«${selected.name}» از فهرست حذف شود؟`)) return; setSaving(true); const result = await supabase.from(kind).update({ archived_at: new Date().toISOString() }).eq("id", selected.id); setSaving(false); if (result.error) return setStatus(result.error.message); setSelected(null); await load(); }
  function edit(item: Item) { setSelected(item); setName(item.name); setVariant(item.account_type ?? item.category_type ?? variant); setOpening(item.opening_balance ? String(item.opening_balance / (currencyLabel === "تومان" ? 10 : 1)) : ""); }
  const fields = <><label>نام<AppInput value={name} onChange={(event) => setName(event.target.value)} required /></label><label>{isAccount ? "نوع حساب" : "نوع دسته"}<AppSelect value={variant} onValueChange={setVariant} options={variants.map(([value, label]) => ({ value, label }))} /></label>{isAccount && <label>ماندهٔ اولیه ({currencyLabel})<AppAmountInput value={opening} onValueChange={setOpening} /></label>}</>;
  if (loading && !items.length) return <PanelSkeleton />;
  return <><form className="transaction-form panel-section" onSubmit={create}>{fields}<AppButton className="transaction-form__submit" disabled={saving}>{saving ? "در حال ثبت…" : isAccount ? "افزودن حساب" : "افزودن دسته"}</AppButton>{status && <p className="form-message">{status}</p>}</form><section className="transaction-list panel-section"><div className="transaction-list__heading"><p className="eyebrow">YOUR COLLECTION</p><span>{items.length} مورد</span></div>{!items.length && <p className="transaction-list__empty">هنوز موردی اضافه نشده است.</p>}{items.map((item) => <article className="transaction-row transaction-row--interactive" tabIndex={0} role="button" key={item.id} onClick={() => edit(item)} onKeyDown={(event) => { if (event.key === "Enter") edit(item); }}><div><strong>{item.name}</strong><span>{item.account_type ?? item.category_type}{isAccount && item.opening_balance ? ` · ماندهٔ اولیه ${format(item.opening_balance)} ${currencyLabel}` : ""}</span></div><span>ویرایش</span></article>)}{hasMore && <button type="button" className="load-more" onClick={() => void load(items.length, true)}>بارگذاری بیشتر</button>}</section>{selected && <RowDialog title={`ویرایش ${isAccount ? "حساب" : "دسته"}`} onClose={() => setSelected(null)}><form className="row-dialog__form" onSubmit={saveSelected}>{fields}<AppButton disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیره تغییرات"}</AppButton><button className="row-dialog__danger" type="button" disabled={saving} onClick={() => void removeSelected()}>حذف</button></form></RowDialog>}</>;
}
