import { signOf } from "@/components/account-card";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { Money } from "@/components/panel";
import { bankOf, lookOf } from "@/lib/banks";
import { titleOf, type Cheque } from "@/lib/cheques";
import type { Account } from "@/lib/finance";
import { dueState } from "@/lib/plans";
import { inWords } from "@/lib/words";

/** What is pressed on a paper once it is settled. `fresh` lets it come down in front of the person who just did it. */
export function Stamp({ text, tone, fresh }: { text: string; tone: "good" | "bad"; fresh?: boolean }) { return <span className={`stamp is-${tone}${fresh ? " is-fresh" : ""}`}>{text}</span>; }

/** A cheque the way it looks in the hand. Pressing it opens it for editing. */
export function ChequePaper({ cheque, account, fresh, onOpen }: { cheque: Cheque; account?: Account; fresh?: boolean; onOpen: () => void }) {
  const { formatDate, toInput, label, hidden } = useCurrency(); const paid = cheque.direction === "paid"; const due = dueState(cheque.due_on); const waits = cheque.status === "open";
  // A cheque the user wrote is from the bank of their own account, when they did not say which.
  const name = cheque.bank || (paid ? account?.name : "") || ""; const bank = name ? bankOf({ name, account_type: "bank" }) : null;
  return <button type="button" className={`cheque${waits ? "" : " is-settled"}`} data-bank={bank ?? undefined} aria-label={`ویرایش ${titleOf(cheque)}`} style={{ "--bank": bank ? lookOf(bank).color : "#5d6b86", ...(bank && { "--sign": signOf(bank) }) } as React.CSSProperties} onClick={onOpen}>
    {bank && <i className="cheque__mark" aria-hidden />}
    <span className="cheque__top"><span className="cheque__bank">{bank ? <i aria-hidden /> : <Icon name="cheque" size={22} />}<b>{name || "چک"}</b></span><span className="cheque__due"><small>سررسید</small><b>{formatDate(cheque.due_on)}</b>{waits && <small className={due.state === "late" ? "is-negative" : due.state === "soon" ? "is-warning" : ""}>{due.text}</small>}</span></span>
    <span className="cheque__line"><small>مبلغ</small><span>{hidden ? "پنهان" : `${inWords(Number(toInput(cheque.amount)))} ${label}`}</span></span>
    <span className="cheque__line"><small>{paid ? "در وجه" : "از طرف"}</small><span>{cheque.party || "—"}</span></span>
    <span className="cheque__foot"><strong><Money amount={cheque.amount} /></strong>{cheque.number && <small>شمارهٔ {cheque.number}</small>}<span className="cheque__signature"><small>امضا</small></span></span>
    {cheque.status === "cleared" && <Stamp text="وصول شد" tone="good" fresh={fresh} />}{cheque.status === "bounced" && <Stamp text="برگشت خورد" tone="bad" fresh={fresh} />}
  </button>;
}
