"use client";

import Link from "next/link";
import { useState } from "react";
import { TrendChart } from "@/components/charts";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Dialog, Money } from "@/components/panel";
import { GoalDeposit } from "@/components/goal-deposit";
import { Vessel } from "@/components/vessel";
import { Icon } from "@/components/icons";
import { AppButton, Segmented } from "@/components/ui-controls";
import { goalIcon } from "@/lib/category-icon";
import type { Cheque } from "@/lib/cheques";
import { CARDS, DEFAULT_LAYOUT, moveCard, saveLayout, toggleCard, type CardId, type Layout } from "@/lib/dashboard";
import { besides } from "@/lib/daily";
import { dateParts, monthEnd, monthKey, monthLabel, monthName, shiftMonth, today } from "@/lib/dates";
import { balances, swatch, type Book, type Transaction } from "@/lib/finance";
import { expected, runway, usualDay } from "@/lib/forecast";
import { useAction, usePhone } from "@/lib/hooks";
import type { Prices } from "@/lib/investments";
import { netWorthHistory, type Holdings } from "@/lib/networth";
import { netOf, type Person } from "@/lib/people";
import { leftOf, savedOf, type Goal } from "@/lib/plans";
import type { Recurring } from "@/lib/recurring";

const number = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });

/** What the accounts will hold, from what is already known to come in and go out. */
export function ForecastCard({ book, kept, rules, cheques, holdings, rows }: { book: Book; /** Not to be spent, so not counted here either. */ kept: number; rules: Recurring[]; cheques: Cheque[]; holdings: Holdings; rows: Transaction[] }) {
  const { calendar, formatDate } = useCurrency(); const now = today(); const month = monthKey(now, calendar); const [scope, setScope] = useState<"this" | "next">(dateParts(monthEnd(month, calendar), calendar).d - dateParts(now, calendar).d < 3 ? "next" : "this");
  const shown = usePhone() ? 3 : 5; const until = monthEnd(scope === "this" ? month : shiftMonth(month, 1), calendar); const events = expected({ rules, installments: holdings.installments, people: holdings.people, cheques }, until, now); const { days, end, low } = runway(besides(balances(book).total, kept), events, until, now); const daily = usualDay(rows, now); const left = days.length - 1;
  const marks = new Set([0, Math.round(left / 2), left]);
  return <Card title="پیش‌بینی موجودی" aside={<Segmented label="تا کی" value={scope} onChange={setScope} options={[["this", `تا آخر ${monthName(month, calendar)}`], ["next", `تا آخر ${monthName(shiftMonth(month, 1), calendar)}`]]} />}>
    {!events.length ? <p className="hint">قسط، چک، تراکنش تکرارشونده یا طلب تاریخ‌داری تا {formatDate(until)} نداری. با اضافه کردنشان، موجودی روزهای بعد را اینجا می‌بینی.</p> : <>
      <div className="forecast"><p>{formatDate(until)} حدود <b className={end < 0 ? "is-negative" : ""}><Money amount={end} compact /></b> داری{kept > 0 && <>، بدون <Money amount={kept} compact /> که کنار گذاشته‌ای</>}.</p>{daily > 0 && left > 0 && <small>اگر خرج روزمره‌ات هم مثل ماه قبل باشد (روزی <Money amount={daily} compact />)، حدود <Money amount={end - daily * left} compact />.</small>}</div>
      {low.balance < 0 && <p className="message is-warning" role="status">{formatDate(low.date)} موجودی‌ات <Money amount={-low.balance} compact /> کم می‌آید.</p>}
      {left > 0 && <TrendChart stepped caption="موجودی پیش‌بینی‌شده" points={days.map(({ date, balance }, index) => ({ key: date, label: marks.has(index) ? `${number.format(dateParts(date, calendar).d)} ${monthName(monthKey(date, calendar), calendar)}` : "", title: index ? formatDate(date) : "امروز", value: balance }))} />}
      <ul className="events">{events.slice(0, shown).map((event) => <li key={event.key}><Link href={event.href}><span><strong>{event.title}</strong><small className={event.late ? "is-negative" : ""}>{event.late ? "عقب‌افتاده" : event.date === now ? "امروز" : formatDate(event.date)}</small></span><b className={event.amount > 0 ? "is-positive" : ""}><Money amount={Math.abs(event.amount)} sign={event.amount > 0 ? "+" : "−"} compact /></b></Link></li>)}</ul>
      {events.length > shown && <p className="hint">و {number.format(events.length - shown)} مورد دیگر</p>}
    </>}
  </Card>;
}

export function NetWorthCard({ book, holdings, prices }: { book: Book; holdings: Holdings; prices: Prices }) {
  const { calendar } = useCurrency(); const points = netWorthHistory(book, holdings, prices); if (points.length < 2) return <Card title="روند دارایی خالص"><p className="hint">از ماه بعد، تغییر دارایی‌ات را اینجا ماه‌به‌ماه می‌بینی.</p></Card>;
  const change = points[points.length - 1].total - points[points.length - 2].total; const step = Math.ceil(points.length / 6);
  return <Card title="روند دارایی خالص" aside={<span>این ماه <b className={change < 0 ? "is-negative" : "is-positive"}><Money amount={Math.abs(change)} sign={change < 0 ? "−" : "+"} compact /></b></span>}>
    <TrendChart caption="دارایی خالص در پایان هر ماه" points={points.map(({ key, total }, index) => ({ key, label: (points.length - 1 - index) % step ? "" : monthName(key, calendar), title: index === points.length - 1 ? "امروز" : `آخر ${monthLabel(key, calendar)}`, value: total }))} />
    {holdings.investments.length > 0 && <p className="hint">سرمایه‌گذاری‌ها در همهٔ ماه‌ها با قیمت امروز حساب شده‌اند، چون قیمت‌های گذشته را نداریم.</p>}
  </Card>;
}

export function PeopleCard({ people }: { people: Person[] | null }) {
  const open = (people ?? []).map((person) => ({ person, net: netOf(person) })).filter(({ net }) => net).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)); if (!open.length) return null;
  return <Card title="طلب و بدهی" aside={<Link href="/app/people">همه</Link>} className="card--list">{open.slice(0, 4).map(({ person, net }) => <div className="row row--slim" key={person.id}><Badge small icon="user" color={swatch(person.color)} /><span className="row__text"><strong>{person.name}</strong><small>{net > 0 ? "به تو بدهکار است" : "به او بدهکاری"}</small></span><b className={net > 0 ? "is-positive" : ""}><Money amount={Math.abs(net)} compact /></b></div>)}</Card>;
}

export function GoalsCard({ goals, onSaved }: { goals: Goal[]; onSaved: () => void }) {
  const [openId, setOpen] = useState<string | null>(null); const open = goals.find((goal) => goal.id === openId);
  const shown = [...goals].sort((a, b) => Number(leftOf(a) === 0) - Number(leftOf(b) === 0)).slice(0, 4);
  return <Card title="هدف‌ها" aside={<Link href="/app/goals">همه</Link>} className="card--list">{shown.map((goal) => { const share = savedOf(goal) / goal.target_amount * 100; const left = leftOf(goal); return <button type="button" className="row row--button" key={goal.id} onClick={() => setOpen(goal.id)}><Vessel size="small" value={share} color={swatch(goal.color)} icon={goalIcon(goal)} /><span className="row__text"><strong>{goal.name}</strong><small>{left ? <><Money amount={left} compact /> مانده</> : "کامل شد"}</small></span><b>{number.format(Math.floor(share))}٪</b></button>; })}{!goals.length && <p className="hint">هنوز هدفی نداری.</p>}
    {open && <GoalDeposit key={open.id} goal={open} onClose={() => setOpen(null)} onSaved={onSaved} />}</Card>;
}

/** Arrows instead of only dragging, so it works the same with a finger, a mouse and a keyboard. Every step is saved at once. */
export function LayoutDialog({ layout, onChange, onClose }: { layout: Layout; onChange: (layout: Layout) => void; onClose: () => void }) {
  const { error, run } = useAction(); const change = (next: Layout, saved: Layout | null = next) => { onChange(next); void run(() => saveLayout(saved)); };
  const row = (id: CardId, first: boolean, last: boolean) => <li key={id}><span>{CARDS[id]}</span><button type="button" className="icon-button" aria-label={`بالاتر بردن ${CARDS[id]}`} disabled={first} onClick={() => change(moveCard(layout, id, -1))}><Icon name="up" size={17} /></button><button type="button" className="icon-button" aria-label={`پایین‌تر بردن ${CARDS[id]}`} disabled={last} onClick={() => change(moveCard(layout, id, 1))}><Icon name="down" size={17} /></button><button type="button" className="icon-button" aria-label={`پنهان کردن ${CARDS[id]}`} onClick={() => change(toggleCard(layout, id))}><Icon name="eye" size={17} /></button></li>;
  return <Dialog title="چیدمان نمای کلی" onClose={onClose}>
    <h3 className="section-label">ستون اصلی</h3><ul className="arrange">{layout.main.map((id, index) => row(id, !index, false))}</ul>
    <h3 className="section-label">ستون کناری</h3><ul className="arrange">{layout.side.map((id, index) => row(id, false, index === layout.side.length - 1))}</ul>
    {layout.hidden.length > 0 && <><h3 className="section-label">پنهان</h3><ul className="arrange is-hidden">{layout.hidden.map((id) => <li key={id}><span>{CARDS[id]}</span><button type="button" className="icon-button" aria-label={`نشان دادن ${CARDS[id]}`} onClick={() => change(toggleCard(layout, id))}><Icon name="eyeOff" size={17} /></button></li>)}</ul></>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton type="button" variant="ghost" onClick={() => change(DEFAULT_LAYOUT, null)}>برگشت به حالت اول</AppButton><AppButton type="button" onClick={onClose}>تمام</AppButton></footer>
  </Dialog>;
}
