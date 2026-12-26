"use client";

import { useState, type PointerEvent } from "react";
import { useCurrency } from "@/components/currency-provider";

function ceiling(max: number) {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 10].map((step) => step * power).find((value) => value >= max)!;
}
const digits = new Intl.NumberFormat("fa-IR", { useGrouping: false });

function Axis({ top }: { top: number }) {
  const { formatCompact } = useCurrency();
  return <div className="chart__axis" aria-hidden>{[1, 0.5, 0].map((part) => <span key={part}><i>{part ? formatCompact(top * part) : digits.format(0)}</i></span>)}</div>;
}

export type FlowPoint = { key: string; label: string; title: string; income: number; expense: number };
/** Paired income/expense columns. With `onSelect`, each column doubles as the period picker. */
export function FlowChart({ points, selected, onSelect, caption }: { points: FlowPoint[]; selected?: string; onSelect?: (key: string) => void; caption: string }) {
  const { format, label } = useCurrency(); const [hover, setHover] = useState<number | null>(null);
  const top = ceiling(Math.max(...points.flatMap((point) => [point.income, point.expense])));
  const active = hover === null ? null : points[hover];
  return <figure className="chart">
    <figcaption className="legend"><span><i className="is-income" />درآمد</span><span><i className="is-expense" />هزینه</span></figcaption>
    <div className="chart__plot"><Axis top={top} />
      <div className="chart__columns" onPointerLeave={() => setHover(null)}>{points.map((point, index) => {
        const bars = <><span className="chart__bars"><i className="is-income" style={{ height: `${point.income / top * 100}%` }} /><i className="is-expense" style={{ height: `${point.expense / top * 100}%` }} /></span><small>{point.label}</small></>;
        const shared = { onPointerEnter: () => setHover(index), "aria-label": `${point.title}: درآمد ${format(point.income)}، هزینه ${format(point.expense)} ${label}` };
        return onSelect ? <button type="button" key={point.key} aria-pressed={point.key === selected} onClick={() => onSelect(point.key)} onFocus={() => setHover(index)} onBlur={() => setHover(null)} {...shared}>{bars}</button> : <div role="img" key={point.key} {...shared}>{bars}</div>;
      })}</div>
      {active && <div className="tooltip" style={{ right: `${((hover ?? 0) + 0.5) / points.length * 100}%` }} data-edge={(hover ?? 0) < points.length / 3 ? "start" : (hover ?? 0) > points.length * 2 / 3 ? "end" : undefined}><strong>{active.title}</strong><span><i className="is-income" />{format(active.income)} {label}</span><span><i className="is-expense" />{format(active.expense)} {label}</span></div>}
    </div>
    <details className="chart__table"><summary>نمایش جدول</summary><table><caption>{caption}</caption><thead><tr><th>دوره</th><th>درآمد</th><th>هزینه</th></tr></thead><tbody>{points.map((point) => <tr key={point.key}><td>{point.title}</td><td>{format(point.income)}</td><td>{format(point.expense)}</td></tr>)}</tbody></table></details>
  </figure>;
}

/** Running spend by day, against last month. Time runs right to left, like the rest of the page. */
export function SpendChart({ current, previous, days }: { current: number[]; previous: number[]; days: number }) {
  const { format, label } = useCurrency(); const [day, setDay] = useState<number | null>(null);
  const top = ceiling(Math.max(...current, ...previous));
  const x = (index: number) => 100 - (days > 1 ? index / (days - 1) * 100 : 0); const y = (value: number) => 100 - value / top * 100;
  const line = (values: number[]) => values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("");
  const move = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); setDay(Math.round(Math.min(1, Math.max(0, (box.right - event.clientX) / box.width)) * (days - 1))); };
  const last = current.length - 1;
  return <figure className="chart">
    <figcaption className="legend"><span><i className="is-current" />این ماه</span><span><i className="is-previous" />ماه قبل</span></figcaption>
    <div className="chart__plot"><Axis top={top} />
      <div className="chart__line" role="img" aria-label={`هزینهٔ این ماه تا امروز ${format(current[last] ?? 0)} ${label}، کل ماه قبل ${format(previous.at(-1) ?? 0)} ${label}`} onPointerMove={move} onPointerLeave={() => setDay(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path className="chart__previous" d={line(previous)} />
          <path className="chart__area" d={`${line(current)}L${x(last)} 100L100 100Z`} /><path className="chart__current" d={line(current)} />
          {day !== null && <path className="chart__cross" d={`M${x(day)} 0V100`} />}
        </svg>
        <i className="chart__dot" style={{ left: `${x(last)}%`, top: `${y(current[last] ?? 0)}%` }} />
      </div>
      {day !== null && <div className="tooltip" style={{ right: `${100 - x(day)}%` }} data-edge={day < days / 3 ? "start" : day > days * 2 / 3 ? "end" : undefined}><strong>تا روز {digits.format(day + 1)}</strong>{day <= last && <span><i className="is-current" />{format(current[day])} {label}</span>}{day < previous.length && <span><i className="is-previous" />{format(previous[day])} {label}</span>}</div>}
    </div>
    <div className="chart__days" aria-hidden>{[1, Math.ceil(days / 2), days].map((value) => <small key={value}>{digits.format(value)}</small>)}</div>
  </figure>;
}
