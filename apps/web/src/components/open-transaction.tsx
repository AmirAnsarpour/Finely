"use client";

import { useMemo, useState } from "react";
import { CardSign, faceOf } from "@/components/account-card";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { Dialog, Money } from "@/components/panel";
import { TransactionDialog } from "@/components/transaction-dialog";
import { AppButton } from "@/components/ui-controls";
import { categoryIcon } from "@/lib/category-icon";
import { byId, loadSplit, NO_CATEGORY, swatch, TRANSACTION_TYPES, type Book, type Transaction } from "@/lib/finance";
import { useQuery } from "@/lib/hooks";
import { waitingOf } from "@/lib/outbox";

/** A transaction that was pressed in a list: what it was first, and the form from there. One that was not sent yet is still being written, so it opens in the form. */
export function OpenTransaction({ book, row, onClose, onSaved }: { book: Book; row: Transaction; onClose: () => void; onSaved: () => void }) {
  const [editing, setEditing] = useState(() => Boolean(waitingOf(row.id)));
  return editing ? <TransactionDialog book={book} initial={row} onClose={onClose} onSaved={onSaved} /> : <Details book={book} row={row} onEdit={() => setEditing(true)} onClose={onClose} />;
}

/** The card that paid, with the amount on it, and below it what the money was for. */
function Details({ book, row, onEdit, onClose }: { book: Book; row: Transaction; onEdit: () => void; onClose: () => void }) {
  const { formatDate } = useCurrency(); const load = useMemo(() => async () => row.split_id ? await loadSplit(row.split_id) : [row], [row]); const { data } = useQuery(load); const parts = data?.length ? data : [row]; const split = parts.length > 1;
  const accounts = byId(book.accounts); const categories = byId(book.categories); const account = accounts.get(row.account_id ?? ""); const to = accounts.get(row.to_account_id ?? ""); const transfer = row.transaction_type === "transfer"; const tags = [...new Set(parts.flatMap((part) => part.tags))];
  return <Dialog title={TRANSACTION_TYPES[row.transaction_type]} className="dialog--details" onClose={onClose}>
    <div className="details" tabIndex={-1} data-autofocus>
      <div className="bank-card details__card" {...(account ? faceOf(account) : { style: { "--bank": "#4b5b7c", "--ink-sign": "#fff" } as React.CSSProperties })}>
        {account && <CardSign account={account} large />}<span className="bank-card__head">{account && <CardSign account={account} />}<strong>{account?.name ?? "بدون حساب"}</strong><small>{formatDate(row.occurred_on)}</small></span>
        <div>{row.note && <p>{row.note}</p>}<b className="details__amount"><Money amount={parts.reduce((sum, part) => sum + Number(part.amount), 0)} /></b></div>
      </div>
      {transfer && to && <><span className="details__arrow" aria-label="به"><Icon name="down" size={18} /></span><div className="bank-card details__to" {...faceOf(to)}><span className="bank-card__head"><CardSign account={to} /><strong>{to.name}</strong></span></div></>}
      {!transfer && <ul>{parts.map((part) => { const category = categories.get(part.category_id ?? ""); const main = categories.get(category?.parent_id ?? ""); return <li key={part.id}><i style={{ "--tint": category ? swatch(category.color) : "var(--muted)" } as React.CSSProperties}><Icon name={categoryIcon(category)} size={19} /></i><span><strong>{category?.name ?? NO_CATEGORY}</strong>{main && <small>{main.name}</small>}</span>{split && <b><Money amount={part.amount} /></b>}</li>; })}</ul>}
      {tags.length > 0 && <p className="details__tags">{tags.map((tag) => <span className="chip" key={tag}>{tag}</span>)}</p>}
    </div>
    <footer className="form__footer"><AppButton type="button" variant="soft" onClick={onEdit}>ویرایش</AppButton></footer>
  </Dialog>;
}
