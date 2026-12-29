"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export type Shape = "card" | "list" | "rows" | "filters" | "tiles" | "hero-tiles" | "hero-list" | "columns" | "overview" | "reports" | "chart" | "profile" | "settings";

const bone = (width: number | string, height: number | string = 14, key?: number) => <i key={key} className="bone" style={{ width, height }} />;
const times = (count: number, make: (index: number) => ReactNode) => Array.from({ length: count }, (_, index) => make(index));
const widths = [130, 96, 150, 112, 84];
const rows = (count: number) => times(count, (index) => <div className="row" key={index}><i className="bone bone--badge" /><span className="row__text">{bone(widths[index % 5])}{bone(widths[(index + 2) % 5] + 40, 10)}</span>{bone(72)}</div>);
const list = (count: number, key?: number) => <div className="card card--list" key={key}><div className="card__header">{bone(110, 18)}</div>{rows(count)}</div>;
const plot = (key?: number) => <div className="card" key={key}><div className="card__header">{bone(120, 18)}</div><div className="skeleton__plot">{times(12, (index) => bone("100%", `${[34, 52, 41, 66, 48, 78, 58, 44, 70, 62, 86, 54][index]}%`, index))}</div></div>;
const tiles = (count: number) => <div className="tiles">{times(count, (index) => <div className="card tile" key={index}><span className="tile__head"><i className="bone bone--badge" />{bone(widths[index % 5], 16)}</span>{bone(140, 24)}{bone("100%", 8)}{bone(170, 11)}</div>)}</div>;
const hero = () => <section className="hero-card"><div>{bone(120, 13)}{bone(210, 36)}</div><dl>{bone(128, 64)}</dl></section>;
const daily = () => <section className="hero-card hero-card--daily"><div className="hero__total">{bone(70, 13)}{bone(230, 40)}{bone("100%", 10)}{bone("80%", 13)}</div><div className="hero__today">{bone(150, 13)}{bone(150, 28)}{bone("90%", 12)}</div><div className="hero-card__tools">{times(4, (index) => bone(112, 42, index))}</div><dl>{times(3, (index) => bone(110, 50, index))}</dl></section>;

const shapes: Record<Shape, () => ReactNode> = {
  card: () => <div className="card skeleton__lines">{bone(150, 20)}{bone("80%")}{bone("60%")}{bone("70%")}</div>,
  rows: () => rows(4),
  list: () => <div className="card card--list"><div className="list-summary">{bone(70)}{bone(100)}{bone(100)}</div>{rows(8)}</div>,
  filters: () => <><div className="filters"><i className="bone search" /><i className="bone segmented" />{bone("100%", 46)}{bone("100%", 46)}<div className="filters__more">{bone(104, 16)}{bone(70, 16)}{bone(84, 16)}</div></div>{shapes.list()}</>,
  tiles: () => tiles(3),
  "hero-tiles": () => <>{hero()}{tiles(3)}</>,
  "hero-list": () => <>{hero()}{list(4)}</>,
  columns: () => <div className="columns">{list(7, 0)}{list(3, 1)}</div>,
  overview: () => <>{daily()}<div className="overview"><div className="overview__main">{plot()}{list(4)}</div><div className="overview__side">{list(3)}{list(2)}</div></div></>,
  chart: () => plot(),
  reports: () => <><div className="stats">{times(4, (index) => <div className="card" key={index}><i className="bone bone--badge" />{bone(64, 12)}{bone(96, 22)}{bone(80, 11)}</div>)}</div>{plot()}<div className="columns">{list(4, 0)}{list(2, 1)}</div></>,
  profile: () => <div className="card"><div className="card__header">{bone(110, 18)}</div><div className="profile__identity"><i className="bone bone--avatar" /><div className="skeleton__lines">{bone(110, 16)}{bone(150, 11)}</div>{bone(100, 42)}</div><div className="profile__row"><div className="skeleton__lines">{bone(60, 11)}{bone(80)}</div>{bone(96, 42)}</div></div>,
  settings: () => times(3, (index) => <div className="card skeleton__lines" key={index}>{bone(130, 18)}{bone("90%", index ? 14 : 44)}{bone("55%", index ? 14 : 44)}</div>),
};

/**
 * Stands where the page will be, in its shape, so nothing jumps when the data comes.
 * What takes its place is marked as arrived: it comes up quickly from what was already there, instead of fading in from nothing.
 */
export function Skeleton({ shape = "card" }: { shape?: Shape }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const self = ref.current!; const parent = self.parentElement!;
    // A skeleton that follows another one just goes on.
    return () => { const before = new Set(parent.children); queueMicrotask(() => { if (self.isConnected || document.documentElement.hasAttribute("data-moving")) return; for (const child of parent.children) if (!before.has(child)) child.setAttribute("data-arrived", ""); }); };
  }, []);
  return <div ref={ref} className={`skeleton skeleton--${shape}`} role="status" aria-busy="true" aria-label="در حال دریافت اطلاعات">{shapes[shape]()}</div>;
}
