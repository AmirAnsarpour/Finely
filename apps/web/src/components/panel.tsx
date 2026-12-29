"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { Icon, type IconName } from "@/components/icons";
import { PrivacyToggle } from "@/components/privacy-toggle";
import { useOutbox } from "@/lib/outbox";
import { Skeleton, type Shape } from "@/components/skeleton";
import { AppButton } from "@/components/ui-controls";
import { useCurrency } from "@/components/currency-provider";
import type { Transaction } from "@/lib/finance";
import { GLIDE, isPhone, isStill, useCountUp, usePhone, useSmoothHeight } from "@/lib/hooks";

/** Rounded icon tile in a soft shade of the item's own colour. */
export function Badge({ icon, color, small }: { icon: IconName; color: string; small?: boolean }) {
  return <span className={`badge${small ? " badge--small" : ""}`} style={{ "--badge": color } as React.CSSProperties}><Icon name={icon} size={small ? 16 : 20} /></span>;
}

export function PageHeader({ title, description, pending, children }: { title: string; description?: string; /** The title is not known yet. */ pending?: boolean; children?: ReactNode }) {
  return <header className="page-header"><div><h1>{pending ? <span className="bone bone--text">{title}</span> : title}</h1>{description && <p>{description}</p>}</div><PrivacyToggle className="theme-toggle--mobile" />{children && <div className="page-header__actions">{children}</div>}</header>;
}

export function Card({ title, aside, children, className = "", fold }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string; /** On a phone only its name and this icon show, until it is tapped. */ fold?: IconName }) {
  const phone = usePhone(); const [open, setOpen] = useState(false);
  if (fold && phone) return <section className={`card card--fold ${className}`.trim()}><h2><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Badge small icon={fold} color="var(--accent)" /><span>{title}</span><Icon name="chevron" size={18} /></button></h2>{open && <div>{aside && <div className="card__aside">{aside}</div>}{children}</div>}</section>;
  return <section className={`card ${className}`.trim()}>{title && <header className="card__header"><h2>{title}</h2>{aside && <div className="card__aside">{aside}</div>}</header>}{children}</section>;
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty__icon"><Icon name={icon} size={24} /></span><h3>{title}</h3>{children}</div>;
}

/** Shows a skeleton in the shape of what is coming, and a retry when the first load fails. */
export function Loading({ error, retry, shape }: { error?: string; retry: () => void; shape?: Shape }) {
  if (error) return <Card><EmptyState icon="close" title="داده‌ها بارگذاری نشد"><p>{error}</p><AppButton variant="soft" onClick={retry}>تلاش دوباره</AppButton></EmptyState></Card>;
  return <Skeleton shape={shape} />;
}

/** React removes a closed dialog at once, whoever closed it. A lifeless copy stays behind for a moment and fades. */
function fadeOut(dialog: HTMLDialogElement) {
  // Going to another page fades the window away with the old page already.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.hasAttribute("data-moving")) return;
  const box = dialog.getBoundingClientRect(); const ghost = document.createElement("div"); const copy = document.createElement("div"); const scroll = dialog.scrollTop;
  ghost.className = "dialog-ghost"; ghost.inert = true; ghost.ariaHidden = "true"; copy.className = dialog.className; copy.append(...[...dialog.childNodes].map((node) => node.cloneNode(true))); ghost.append(copy);
  Object.assign(copy.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px` });
  // Still in the page after this commit means it was not really closed (React's development double run).
  queueMicrotask(() => { if (dialog.isConnected) return; document.body.append(ghost); copy.scrollTop = scroll; setTimeout(() => ghost.remove(), 220); });
}

/** The back gesture of a phone closes an open list first, and the window only the next time. */
function closeMenu() { if (!document.querySelector(".select__list, .calendar")) return false; window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); return true; }

/** Native modal dialog: focus trapping, Escape and inert background come from the browser. */
export function Dialog({ title, onClose, children, className = "" }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null); const known = useSmoothHeight(ref);
  useLayoutEffect(() => {
    const dialog = ref.current!; if (!dialog.open) dialog.showModal();
    // showModal() moves focus to the close button, so the field that asked for it is focused afterwards.
    // Without such a field a phone gets no focus ring on the close button: the window itself takes the focus.
    (dialog.querySelector<HTMLElement>("[data-autofocus]") ?? (isPhone() ? dialog : null))?.focus({ preventScroll: true });
    return () => { fadeOut(dialog); dialog.close(); };
  }, []);
  // Android makes the page shorter for the keyboard. An iPhone lays the keyboard over it and may also push the page up, so the window is fitted into the part that is really in sight.
  useEffect(() => {
    const view = window.visualViewport; const dialog = ref.current!; if (!view) return;
    let leaving = 0; let pushed = false; const place = window.scrollY; const page = location.pathname;
    /** Safari leaves the page where it pushed it, and the title bar out of sight until the next scroll. It goes back to where the person had it. */
    const back = () => { if (pushed && !writing() && location.pathname === page && Math.abs(window.scrollY - place) > 1) window.scrollTo({ top: place, behavior: "instant" }); };
    /** The keyboard is gone, so the window goes down to its own place, and not in one jump. */
    const settle = () => {
      if (!dialog.style.getPropertyValue("--room")) return; const from = { height: `${dialog.offsetHeight}px`, marginBottom: getComputedStyle(dialog).marginBottom };
      for (const name of ["--room", "--lift"]) dialog.style.removeProperty(name); dialog.removeAttribute("data-tight"); document.documentElement.removeAttribute("data-pushed"); known.current = dialog.offsetHeight;
      if (!isStill()) dialog.animate([{ ...from, maxHeight: "none" }, { height: `${known.current}px`, marginBottom: "0px", maxHeight: "none" }], { ...GLIDE, id: "settle" });
    };
    const writing = () => document.activeElement?.matches("input, textarea") ?? false;
    // Safari only tells when the keyboard has finished closing. The window starts when the field is left, together with it. The tap that did this comes first: were the button to move away before its click, the tap would be lost.
    const leave = (event: FocusEvent) => { if ((event.relatedTarget as Element | null)?.matches("input, textarea") || !dialog.style.getPropertyValue("--room")) return; leaving = performance.now() + 450; setTimeout(() => { if (!writing()) settle(); }); setTimeout(fit, 470); };
    /** The field being written in stays above the button that is fixed to the bottom of the window. Safari only keeps it above the keyboard. */
    const reveal = () => {
      const field = document.activeElement; const footer = dialog.querySelector(".form__footer"); if (!writing() || !footer || !dialog.contains(field) || footer.contains(field) || !dialog.style.getPropertyValue("--room")) return;
      const under = field!.getBoundingClientRect().bottom + 12 - footer.getBoundingClientRect().top; if (under > 0) dialog.scrollBy({ top: under, behavior: isStill() ? "auto" : "smooth" });
    };
    let later = 0; const revealSoon = () => { clearTimeout(later); later = window.setTimeout(reveal, 80); };
    const fit = () => {
      if (performance.now() < leaving && !writing()) return;
      // Measured on the window itself. With its bar folded away Safari lays things out taller than the height it reports, and the button would end up under that bar.
      const whole = dialog.offsetTop + dialog.offsetHeight + (parseFloat(getComputedStyle(dialog).marginBottom) || 0); const keyboard = isPhone() && view.scale < 1.01 && whole - view.height > 100;
      for (const [name, size] of [["--room", view.height], ["--lift", Math.max(0, whole - view.height - view.offsetTop)]] as const) if (keyboard) dialog.style.setProperty(name, `${Math.round(size)}px`); if (!keyboard) settle();
      // With a small phone and an open keyboard there is room for the amount and little else, so the rest moves closer.
      dialog.toggleAttribute("data-tight", isPhone() && view.scale < 1.01 && view.height < 400);
      // For a field low in the window Safari pushes the page up. Nothing fixed is drawn below the end of the screen then, so the page itself takes the colour of the window there.
      if (keyboard && view.offsetTop > 1) pushed = true; if (!keyboard) back();
      document.documentElement.toggleAttribute("data-pushed", keyboard && view.offsetTop > 1);
      if (keyboard) revealSoon();
    };
    fit(); dialog.addEventListener("focusout", leave); dialog.addEventListener("focusin", revealSoon); view.addEventListener("resize", fit); view.addEventListener("scroll", fit); return () => { clearTimeout(later); if (pushed) for (const wait of [0, 500]) setTimeout(back, wait); document.documentElement.removeAttribute("data-pushed"); dialog.removeEventListener("focusout", leave); dialog.removeEventListener("focusin", revealSoon); view.removeEventListener("resize", fit); view.removeEventListener("scroll", fit); };
  }, [known]);
  // On a phone the window comes up from the bottom, and a pull on its top puts it back there.
  const pull = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" || !isPhone() || (event.target as HTMLElement).closest("button, a")) return;
    const dialog = ref.current!; const head = event.currentTarget; const start = event.clientY; let moved = 0; head.setPointerCapture(event.pointerId);
    const move = (next: globalThis.PointerEvent) => { moved = Math.max(0, next.clientY - start); dialog.style.translate = `0 ${moved}px`; };
    const end = (last: globalThis.PointerEvent) => { head.removeEventListener("pointermove", move); head.removeEventListener("pointerup", end); head.removeEventListener("pointercancel", end); dialog.style.translate = ""; if (last.type === "pointerup" && moved > 90) onClose(); };
    head.addEventListener("pointermove", move); head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
  };
  return <dialog ref={ref} tabIndex={-1} className={`dialog ${className}`.trim()} aria-label={title} onCancel={(event) => { event.preventDefault(); if (!event.cancelable || !closeMenu()) onClose(); }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog__panel"><header onPointerDown={pull}><h2>{title}</h2><button type="button" className="icon-button" aria-label="بستن" onClick={onClose}><Icon name="close" /></button></header>{children}</div>
  </dialog>;
}

export function Money({ amount, sign, compact }: { amount: number; sign?: "+" | "−" | ""; compact?: boolean }) {
  const { format, formatCompact, label, hidden } = useCurrency();
  const mark = sign ?? (amount < 0 ? "−" : "");
  return <span className={`money${hidden ? " is-hidden" : ""}`} {...(hidden ? { role: "img", "aria-label": "مبلغ پنهان" } : {})} data-long={(!compact && Math.abs(amount) >= 1e13) || undefined} title={compact && !hidden ? `${mark}${format(Math.abs(amount))} ${label}` : undefined}><bdi aria-hidden={hidden || undefined} dir={compact ? undefined : "ltr"}>{mark}{compact ? formatCompact(Math.abs(amount)) : format(Math.abs(amount))}</bdi> <small>{label}</small></span>;
}

/** A headline amount that counts up. Assistive technology gets the final number straight away. */
export function CountUp({ amount }: { amount: number }) {
  const shown = useCountUp(amount);
  return <><span aria-hidden data-long={Math.abs(amount) >= 1e13 || undefined}><Money amount={shown} /></span><span className="sr-only"><Money amount={amount} /></span></>;
}

const flow = { income: ["+", "is-positive"], expense: ["−", ""], transfer: ["", "is-muted"] } as const;
export function TransactionRow({ row, title, detail, color, icon, onClick, selected }: { row: Transaction; title: string; detail: string; color: string; icon: IconName; onClick?: () => void; /** Set while rows are being picked. */ selected?: boolean }) {
  const [sign, tone] = flow[row.transaction_type]; const waiting = useOutbox().find((item) => item.rows.some((held) => held.id === row.id));
  const content = <>{selected !== undefined && <span className="tick" aria-hidden>{selected && <Icon name="check" size={14} />}</span>}<Badge icon={icon} color={color} /><span className="row__text"><strong>{title}</strong><small>{waiting && <b className={waiting.refused ? "is-negative" : "is-warning"}>{waiting.refused ? "فرستاده نشد · " : "در صف ارسال · "}</b>}{detail}</small></span>{row.tags.length > 0 && <span className="row__tags">{row.tags.slice(0, 2).map((tag) => <i className="chip" key={tag}>{tag}</i>)}</span>}<b className={tone}><Money amount={row.amount} sign={sign} /></b></>;
  return onClick ? <button type="button" className="row row--button" aria-pressed={selected} onClick={onClick}>{content}</button> : <div className="row">{content}</div>;
}

/** Progress as a ring around an icon. */
export function Ring({ value, color, icon }: { value: number; color: string; icon: IconName }) {
  const share = Math.max(0, Math.min(100, value));
  return <span className="goal-ring" style={{ "--badge": color } as React.CSSProperties}><svg viewBox="0 0 60 60" aria-hidden><circle cx="30" cy="30" r="26" />{share > 0 && <circle className="goal-ring__value" cx="30" cy="30" r="26" pathLength="100" strokeDasharray={`${share} 100`} />}</svg><Icon name={icon} size={22} /></span>;
}

export function Progress({ value, color, over }: { value: number; color?: string; over?: boolean }) {
  return <div className={`progress${over ? " is-over" : ""}`}><span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: over ? undefined : color }} /></div>;
}

export type Insight = { icon: IconName; tone: "good" | "warn" | "bad" | "info"; text: ReactNode };
export function Insights({ items }: { items: Insight[] }) {
  return <ul className="insights">{items.map((item, index) => <li key={index} className={`is-${item.tone}`}><Icon name={item.icon} size={18} /><span>{item.text}</span></li>)}</ul>;
}
