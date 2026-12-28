"use client";

import { useEffect, useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Money } from "@/components/panel";
import { TransactionDialog } from "@/components/transaction-dialog";
import { AppButton } from "@/components/ui-controls";
import { byId, type Book } from "@/lib/finance";
import { dataChanged, useAction } from "@/lib/hooks";
import { settleArrival, type Arrival } from "@/lib/inbox";
import { accountFor } from "@/lib/sms";
import { showToast } from "@/lib/undo";

const digits = (text: string) => text.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
let seen = 0;
/** What the user's phone sent from bank messages. Nothing counts until they say so. */
export function InboxCard({ book, items }: { book: Book; items: Arrival[] }) {
  const { formatDate } = useCurrency(); const { busy, error, run } = useAction(); const [open, setOpen] = useState<Arrival | null>(null); const accounts = byId(book.accounts);
  // Messages arrive while the page sits in the background, so coming back to it asks again.
  useEffect(() => { const look = () => { if (document.visibilityState === "hidden") seen = Date.now(); else if (seen && Date.now() - seen > 60_000) dataChanged(); }; document.addEventListener("visibilitychange", look); return () => document.removeEventListener("visibilitychange", look); }, []);
  const refuse = (item: Arrival) => void run(async () => { await settleArrival(item.id); dataChanged(); showToast({ text: "کنار گذاشته شد.", undo: async () => { await settleArrival(item.id, true); dataChanged(); } }); });
  if (!items.length && !open) return null;
  return <Card title="از پیامک‌ها رسیده" className="card--list">
    {error && <p className="message is-error" role="alert">{error}</p>}
    {items.map((item) => { const income = item.transaction_type === "income"; const name = income ? "واریز" : "برداشت"; const account = accounts.get(accountFor(item.account) ?? "")?.name; return <div className="row row--pending" key={item.id}><Badge icon={income ? "down" : "up"} color={income ? "var(--positive)" : "var(--expense)"} /><span className="row__text"><strong>{name}</strong><small>{[formatDate(item.occurred_on), account ?? (item.account && `حساب …${digits(item.account)}`)].filter(Boolean).join(" · ")}</small></span><b className={income ? "is-positive" : ""}><Money amount={item.amount} /></b><span className="row__actions"><AppButton variant="soft" disabled={busy} aria-label={`ثبت ${name}`} onClick={() => setOpen(item)}>ثبت</AppButton><AppButton variant="ghost" disabled={busy} aria-label={`رد کردن ${name}`} onClick={() => refuse(item)}>رد کن</AppButton></span></div>; })}
    {/* While others wait, the balance of one message says nothing about what is missing here. */}
    {open && <TransactionDialog key={open.id} book={book} arrival={{ ...open, balance: items.length > 1 ? null : open.balance }} onClose={() => setOpen(null)} onSaved={dataChanged} />}
  </Card>;
}
