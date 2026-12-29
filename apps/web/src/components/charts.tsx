"use client";

import { useId, useState, type PointerEvent } from "react";
import type { sumByCategory } from "@/lib/finance";
import { CategoryLink } from "@/components/category-link";
import { useCurrency } from "@/components/currency-provider";

function ceiling(max: number) {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 10].map((step) => step * power).find((value) => value >= max)!;
}
const digits = new Intl.NumberFormat("fa-IR", { useGrouping: false });

function Axis({ top }: { top: number }) {
  const { formatCompact } = useCurrency();
  return <div className="chart__axis" aria-hidden>{[1, 0.5, 0].map((part) => <span key={part}><i className="amount">{part ? formatCompact(top * part) : digits.format(0)}</i></span>)}</div>;
}

export type FlowPoint = { key: string; label: string; title: string; income: number; expense: number };
/** Paired income/expense columns. With `onSelect`, each column doubles as the period picker. */
export function FlowChart({ points, selected, onSelect, caption }: { points: FlowPoint[]; selected?: string; onSelect?: (key: string) => void; caption: string }) {
  const { format, spoken, label } = useCurrency(); const [hover, setHover] = useState<number | null>(null);
  const top = ceiling(Math.max(...points.flatMap((point) => [point.income, point.expense])));
  const active = hover === null ? null : points[hover];
  return <figure className="chart">
    <figcaption className="legend"><span><i className="is-income" />درآمد</span><span><i className="is-expense" />هزینه</span></figcaption>
    <div className="chart__plot"><Axis top={top} />
      <div className="chart__columns" onPointerLeave={() => setHover(null)}>{points.map((point, index) => {
        const bars = <><span className="chart__bars"><i className="is-income" style={{ height: `${point.income / top * 100}%` }} /><i className="is-expense" style={{ height: `${point.expense / top * 100}%` }} /></span><small>{point.label}</small></>;
        const shared = { onPointerEnter: () => setHover(index), "aria-label": `${point.title}: درآمد ${spoken(point.income)}، هزینه ${spoken(point.expense)}` };
        return onSelect ? <button type="button" key={point.key} aria-pressed={point.key === selected} onClick={() => onSelect(point.key)} onFocus={() => setHover(index)} onBlur={() => setHover(null)} {...shared}>{bars}</button> : <div role="img" key={point.key} {...shared}>{bars}</div>;
      })}</div>
      {active && <div className="tooltip" style={{ right: `${((hover ?? 0) + 0.5) / points.length * 100}%` }} data-edge={(hover ?? 0) < points.length / 3 ? "start" : (hover ?? 0) > points.length * 2 / 3 ? "end" : undefined}><strong>{active.title}</strong><span><i className="is-income" /><b className="amount">{format(active.income)}</b> {label}</span><span><i className="is-expense" /><b className="amount">{format(active.expense)}</b> {label}</span></div>}
    </div>
    <details className="chart__table"><summary>نمایش جدول</summary><table><caption>{caption}</caption><thead><tr><th>دوره</th><th>درآمد</th><th>هزینه</th></tr></thead><tbody>{points.map((point) => <tr key={point.key}><td>{point.title}</td><td className="amount">{format(point.income)}</td><td className="amount">{format(point.expense)}</td></tr>)}</tbody></table></details>
  </figure>;
}

/** Smooth curve through every point that never overshoots them (monotone cubic). */
function curve(points: [number, number][]) {
  const step = points.slice(1).map((point, index) => point[1] - points[index][1]);
  const slope = points.map((_, index) => { const a = step[index - 1] ?? step[index] ?? 0; const b = step[index] ?? a; return a * b <= 0 ? 0 : 2 * a * b / (a + b); });
  return points.map(([x, y], index) => { if (!index) return `M${x} ${y}`; const [px, py] = points[index - 1]; const third = (x - px) / 3; return `C${px + third} ${py + slope[index - 1] / 3} ${x - third} ${y - slope[index] / 3} ${x} ${y}`; }).join("");
}

/** Where this month's money went: the five largest categories, the rest folded together. */
export function SpendDonut({ items, from }: { items: Omit<ReturnType<typeof sumByCategory>[number], "parts">[]; /** First day of the month, for the list behind each category. */ from: string }) {
  const { formatCompact, label } = useCurrency(); const [active, setActive] = useState<string | null>(null);
  const rest = items.slice(5); const sum = (list: typeof items, key: "amount" | "share") => list.reduce((total, item) => total + item[key], 0);
  const parts = rest.length > 1 ? [...items.slice(0, 5), { id: "rest", name: "بقیهٔ دسته‌ها", icon: "tag" as const, color: "#c2cad8", amount: sum(rest, "amount"), share: sum(rest, "share") }] : items;
  const chosen = parts.find((part) => part.id === active);
  const gap = parts.length > 1 ? 1 : 0;
  return <figure className="donut" onPointerLeave={() => setActive(null)}>
    <div className="donut__plot"><svg viewBox="0 0 120 120" aria-hidden>{parts.map((part, index) => <circle key={part.id} cx="60" cy="60" r="50" pathLength="100" stroke={part.color} strokeDasharray={`${Math.max(.4, part.share - gap)} 100`} strokeDashoffset={-sum(parts.slice(0, index), "share")} className={active && active !== part.id ? "is-dim" : undefined} onPointerEnter={() => setActive(part.id)} />)}</svg>
      <div><small>{chosen?.name ?? "کل هزینه"}</small><strong className="amount">{formatCompact(chosen?.amount ?? sum(items, "amount"))}</strong><small>{label}</small></div></div>
    <ul>{parts.map((part) => <li key={part.id} onPointerEnter={() => setActive(part.id)}><CategoryLink filters={{ type: "expense", category: part.id, from }}><i className="dot" style={{ background: part.color }} /><span>{part.name}</span><b className="amount">{formatCompact(part.amount)}</b><small>{digits.format(Math.round(part.share))}٪</small></CategoryLink></li>)}</ul>
  </figure>;
}

/** Running spend by day, against last month. Time runs right to left, like the rest of the page. */
export function SpendChart({ current, previous, days }: { current: number[]; previous: number[]; days: number }) {
  const { format, spoken, label } = useCurrency(); const [day, setDay] = useState<number | null>(null); const fade = useId();
  const top = ceiling(Math.max(...current, ...previous));
  const x = (index: number) => 100 - (days > 1 ? index / (days - 1) * 100 : 0); const y = (value: number) => 100 - value / top * 100;
  const line = (values: number[]) => curve(values.map((value, index) => [x(index), y(value)]));
  const move = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); setDay(Math.round(Math.min(1, Math.max(0, (box.right - event.clientX) / box.width)) * (days - 1))); };
  const last = current.length - 1;
  return <figure className="chart">
    <figcaption className="legend"><span><i className="is-current" />این ماه</span><span><i className="is-previous" />ماه قبل</span></figcaption>
    <div className="chart__plot"><Axis top={top} />
      <div className="chart__line" role="img" aria-label={`هزینهٔ این ماه تا امروز ${spoken(current[last] ?? 0)}، کل ماه قبل ${spoken(previous.at(-1) ?? 0)}`} onPointerMove={move} onPointerLeave={() => setDay(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".32" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
          <path className="chart__previous" d={line(previous)} />
          <path className="chart__area" style={{ fill: `url(#${fade})` }} d={`${line(current)}L${x(last)} 100L100 100Z`} /><path className="chart__current" d={line(current)} />
          {day !== null && <path className="chart__cross" d={`M${x(day)} 0V100`} />}
        </svg>
        <i className="chart__dot" style={{ left: `${x(last)}%`, top: `${y(current[last] ?? 0)}%` }} />
      </div>
      {day !== null && <div className="tooltip" style={{ right: `${100 - x(day)}%` }} data-edge={day < days / 3 ? "start" : day > days * 2 / 3 ? "end" : undefined}><strong>تا روز {digits.format(day + 1)}</strong>{day <= last && <span><i className="is-current" /><b className="amount">{format(current[day])}</b> {label}</span>}{day < previous.length && <span><i className="is-previous" /><b className="amount">{format(previous[day])}</b> {label}</span>}</div>}
    </div>
    <div className="chart__days" aria-hidden>{[1, Math.ceil(days / 2), days].map((value) => <small key={value}>{digits.format(value)}</small>)}</div>
  </figure>;
}

export type TrendPoint = { key: string; label: string; title: string; value: number };
/** One amount over time. The axis goes below zero when the amount does, and the zero line then stands out. */
export function TrendChart({ points, caption, stepped }: { points: TrendPoint[]; caption: string; /** The amount stays put between changes, as a balance does. */ stepped?: boolean }) {
  const { format, formatCompact, spoken, label } = useCurrency(); const [at, setAt] = useState<number | null>(null); const fade = useId(); const values = points.map((point) => point.value); const last = points.length - 1;
  const top = Math.max(0, ...values) ? ceiling(Math.max(...values)) : 0; const bottom = Math.min(0, ...values) ? -ceiling(-Math.min(...values)) : 0; const span = top - bottom || 1;
  const x = (index: number) => 100 - (last ? index / last * 100 : 0); const y = (value: number) => (top - value) / span * 100;
  const line = stepped ? points.map((point, index) => index ? `H${x(index)}V${y(point.value)}` : `M${x(0)} ${y(point.value)}`).join("") : curve(points.map((point, index) => [x(index), y(point.value)])); const zero = y(0);
  const move = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); setAt(Math.round(Math.min(1, Math.max(0, (box.right - event.clientX) / box.width)) * last)); };
  const signed = (value: number, text: (value: number) => string) => `${value < 0 ? "−" : ""}${text(Math.abs(value))}`; const ticks = bottom ? top ? [top, 0, bottom] : [0, bottom] : [top, top / 2, 0]; const active = at === null ? null : points[at];
  return <figure className="chart">
    <div className="chart__plot chart__plot--short"><div className="chart__axis" aria-hidden>{ticks.map((tick) => <span key={tick} style={{ top: `${y(tick)}%`, bottom: "auto" }} className={tick === 0 ? "is-zero" : undefined}><i dir="rtl" className="amount"><bdi dir="ltr">{tick < 0 ? "−" : ""}</bdi>{tick ? formatCompact(Math.abs(tick)) : digits.format(0)}</i></span>)}</div>
      <div className="chart__line" role="img" aria-label={`${caption}: ${points[0].title} ${signed(values[0], spoken)}، ${points[last].title} ${signed(values[last], spoken)}`} onPointerMove={move} onPointerLeave={() => setAt(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".28" /><stop offset="1" stopColor="var(--accent)" stopOpacity=".03" /></linearGradient></defs>
          <path className="chart__area" style={{ fill: `url(#${fade})` }} d={`${line}L${x(last)} ${zero}L100 ${zero}Z`} /><path className="chart__current" d={line} />{at !== null && <path className="chart__cross" d={`M${x(at)} 0V100`} />}
        </svg>
        <i className="chart__dot" style={{ left: `${x(at ?? last)}%`, top: `${y(values[at ?? last])}%` }} />
      </div>
      {active && <div className="tooltip" style={{ right: `${100 - x(at!)}%` }} data-edge={at! < points.length / 3 ? "start" : at! > points.length * 2 / 3 ? "end" : undefined}><strong>{active.title}</strong><span><i className="is-current" /><bdi dir="ltr" className="amount">{signed(active.value, format)}</bdi> {label}</span></div>}
    </div>
    <div className="chart__days" aria-hidden>{points.filter((point) => point.label).map((point) => <small key={point.key}>{point.label}</small>)}</div>
    <details className="chart__table"><summary>نمایش جدول</summary><table><caption>{caption}</caption><tbody>{points.map((point) => <tr key={point.key}><td>{point.title}</td><td><bdi dir="ltr" className="amount">{signed(point.value, format)}</bdi></td></tr>)}</tbody></table></details>
  </figure>;
}
