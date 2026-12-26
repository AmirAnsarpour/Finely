"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { AppButton } from "@/components/ui-controls";
import { useCurrency } from "@/components/currency-provider";
import type { Transaction } from "@/lib/finance";

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <header className="page-header"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="page-header__actions">{children}</div>}</header>;
}

export function Card({ title, aside, children, className = "" }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`.trim()}>{title && <header className="card__header"><h2>{title}</h2>{aside && <div className="card__aside">{aside}</div>}</header>}{children}</section>;
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty__icon"><Icon name={icon} size={24} /></span><h3>{title}</h3>{children}</div>;
}

/** Shows a skeleton while loading and a retry when the first load fails. */
export function Loading({ error, retry }: { error?: string; retry: () => void }) {
  if (error) return <Card><EmptyState icon="close" title="داده‌ها بارگذاری نشد"><p>{error}</p><AppButton variant="soft" onClick={retry}>تلاش دوباره</AppButton></EmptyState></Card>;
  return <div className="card skeleton" aria-busy="true" aria-label="در حال دریافت اطلاعات"><span /><span /><span /><span /></div>;
}

/** Native modal dialog: focus trapping, Escape and inert background come from the browser. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; if (dialog && !dialog.open) dialog.showModal();
    // showModal() moves focus to the close button, so the field that asked for it is focused afterwards.
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="dialog" aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog__panel"><header><h2>{title}</h2><button type="button" className="icon-button" aria-label="بستن" onClick={onClose}><Icon name="close" /></button></header>{children}</div>
  </dialog>;
}

export function Money({ amount, sign, compact }: { amount: number; sign?: "+" | "−" | ""; compact?: boolean }) {
  const { format, formatCompact, label } = useCurrency();
  const mark = sign ?? (amount < 0 ? "−" : "");
  return <span className="money" title={compact ? `${mark}${format(Math.abs(amount))} ${label}` : undefined}><bdi dir={compact ? undefined : "ltr"}>{mark}{compact ? formatCompact(Math.abs(amount)) : format(Math.abs(amount))}</bdi> <small>{label}</small></span>;
}

const flow = { income: ["down", "+", "is-positive"], expense: ["up", "−", ""], transfer: ["swap", "", "is-muted"] } as const;
export function TransactionRow({ row, title, detail, color, onClick }: { row: Transaction; title: string; detail: string; color: string; onClick?: () => void }) {
  const [icon, sign, tone] = flow[row.transaction_type];
  const content = <><span className="badge" style={{ "--badge": color } as React.CSSProperties}><Icon name={icon} size={18} /></span><span className="row__text"><strong>{title}</strong><small>{detail}</small></span><b className={tone}><Money amount={row.amount} sign={sign} /></b></>;
  return onClick ? <button type="button" className="row row--button" onClick={onClick}>{content}</button> : <div className="row">{content}</div>;
}

export function Progress({ value, color, over }: { value: number; color?: string; over?: boolean }) {
  return <div className={`progress${over ? " is-over" : ""}`}><span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: over ? undefined : color }} /></div>;
}
