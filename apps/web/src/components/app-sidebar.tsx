"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAiState } from "@/components/ai-parts";
import { BrandLogo } from "@/components/brand-logo";
import { useCurrency } from "@/components/currency-provider";
import { Icon, type IconName } from "@/components/icons";
import { Dialog } from "@/components/panel";
import { PrivacyToggle } from "@/components/privacy-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppButton } from "@/components/ui-controls";
import { isOpen, loadCheques } from "@/lib/cheques";
import { monthKey, today } from "@/lib/dates";
import { loadBudgets, perCalendar, readBook } from "@/lib/finance";
import { errorMessage } from "@/lib/errors";
import { useQuery } from "@/lib/hooks";
import { chooseTab, useQuickTab } from "@/lib/quick-tab";
import { showToast } from "@/lib/undo";
import { budgetStates } from "@/lib/insights";
import { openDues, loadPeople } from "@/lib/people";
import { dueState, loadInstallments, progress } from "@/lib/plans";
import { signOutHere } from "@/lib/leave";
import { readOutbox } from "@/lib/outbox";
import { loadRecurring, pendingOf } from "@/lib/recurring";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

type Item = readonly [string, string, IconName];
const groups: readonly (readonly [string, readonly Item[]])[] = [
  ["روزمره", [["/app", "نمای کلی", "home"], ["/app/transactions", "تراکنش‌ها", "list"], ["/app/accounts", "حساب‌ها", "wallet"], ["/app/categories", "دسته‌بندی‌ها", "tag"], ["/app/people", "طلب و بدهی", "debt"], ["/app/spaces", "بودجهٔ مشترک", "people"]]],
  ["برنامه‌ریزی", [["/app/budgets", "بودجه", "budget"], ["/app/reports", "گزارش‌ها", "chart"], ["/app/goals", "هدف‌ها", "target"], ["/app/recurring", "تکرارشونده‌ها", "repeat"], ["/app/installments", "اقساط", "calendar"], ["/app/cheques", "چک‌ها", "cheque"], ["/app/investments", "سرمایه‌گذاری", "trend"], ["/app/insights", "تحلیل هوشمند", "sparkle"]]],
];
const everything = groups.flatMap(([, items]) => items); const fixed = everything.slice(0, 2); const slugOf = ([href]: Item) => href.split("/")[2] ?? "";
/** The button a page has for adding its own things. */
const ownAdd = () => document.querySelector<HTMLButtonElement>(".page-header__actions .button--primary:not(.in-tabbar, :disabled)");
/** Opens the form for a new transaction, on any page (quick-add.tsx). */
const add = () => window.dispatchEvent(new Event("finely:add"));

const loadAlerts = perCalendar(async (calendar) => { const [book, budgets, installments, people, cheques] = await Promise.all([readBook(calendar), loadBudgets(), loadInstallments(), loadPeople(), loadCheques()]); return { book, budgets, installments, people: people ?? [], cheques: cheques ?? [] }; });
const number = new Intl.NumberFormat("fa-IR");
/** How many things on a page want attention: budgets at 80% or more, instalments, cheques and debts overdue or due within a week, and recurring transactions waiting for a yes. */
function useAlerts(): Record<string, number> {
  // Asked for on its own, so the transaction form finds the answer ready and does not grow after it opens.
  const { data: rules } = useQuery(loadRecurring); const { ready, calendar } = useCurrency(); const { data } = useQuery(loadAlerts[calendar]);
  if (!data || !ready) return {};
  return { "/app/budgets": budgetStates(data.book, data.budgets, monthKey(today(), calendar)).filter((item) => item.share >= 80).length, "/app/installments": data.installments.filter((item) => { const { next } = progress(item); return next && dueState(next.due).state !== "later"; }).length, "/app/recurring": pendingOf(rules ?? [], data.book.accounts).length, "/app/cheques": data.cheques.filter((item) => isOpen(item) && dueState(item.due_on).state !== "later").length, "/app/people": data.people.flatMap(openDues).filter((item) => dueState(item.due).state !== "later").length };
}

/** The picture is asked for once per tab and not on every page. */
async function avatarOf(id: string) {
  try { const kept = sessionStorage.getItem("finely.avatar"); if (kept !== null) return kept; } catch { /* asked for again */ }
  const { data, error } = await createClient().from("avatars").select("picture").eq("user_id", id).maybeSingle(); const url = (data?.picture as string | undefined) ?? ""; try { if (!error) sessionStorage.setItem("finely.avatar", url); } catch { /* storage unavailable */ }
  return url;
}

export function AppSidebar() {
  const pathname = usePathname(); const [open, setOpen] = useState(false); const alerts = useAlerts(); const [picking, setPicking] = useState(false); const [adding, setAdding] = useState(""); const quick = useQuickTab(); const admin = useAiState()?.admin;
  const [user, setUser] = useState({ name: "حساب کاربری", avatarUrl: "" });
  useEffect(() => {
    void (async () => {
      const db = createClient(); const { data: { session } } = await db.auth.getSession(); if (!session) return; const { user: authUser } = session;
      const name = await fromStart((shared) => shared.name, async () => (await db.from("profiles").select("display_name").eq("id", authUser.id).maybeSingle()).data?.display_name as string | null).catch(() => null);
      setUser((current) => ({ ...current, name: name || String(authUser.user_metadata.display_name || authUser.email?.split("@")[0] || "حساب کاربری") }));
      const avatarUrl = await avatarOf(authUser.id); if (avatarUrl) setUser((current) => ({ ...current, avatarUrl }));
    })().catch((error) => console.error("[finely]", error));
    const update = (event: Event) => { const detail = (event as CustomEvent<{ displayName?: string; avatarUrl?: string }>).detail; try { if (detail.avatarUrl) sessionStorage.setItem("finely.avatar", detail.avatarUrl); } catch { /* asked for again */ } setUser((current) => ({ name: detail.displayName ?? current.name, avatarUrl: detail.avatarUrl ?? current.avatarUrl })); };
    window.addEventListener("finely:profile-updated", update);
    return () => window.removeEventListener("finely:profile-updated", update);
  }, []);

  async function signOut() {
    const waiting = readOutbox().length;
    if (waiting && !confirm(`${number.format(waiting)} مورد هنوز فرستاده نشده و با خروج پاک می‌شود. خارج می‌شوی؟`)) return;
    await signOutHere();
  }
  const link = ([href, label, icon]: Item) => {
    const current = href === "/app" ? pathname === href : pathname.startsWith(href);
    return <Link key={href} href={href} aria-current={current ? "page" : undefined} onClick={() => setOpen(false)}><Icon name={icon} />{label}{alerts[href] > 0 && <i className="count" title="نیاز به توجه">{number.format(alerts[href])}</i>}</Link>;
  };
  const account = <div className="sidebar__user"><Link href="/app/settings" aria-current={pathname.startsWith("/app/settings") ? "page" : undefined} onClick={() => setOpen(false)}><span className="avatar">{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.name.slice(0, 1)}</span><span><strong>{user.name}</strong><small>حساب و تنظیمات</small></span></Link>{open && <ThemeToggle />}<button type="button" className="icon-button" aria-label="خروج از حساب" title="خروج از حساب" onClick={() => void signOut()}><Icon name="logout" size={18} /></button></div>;
  const visible = ([href]: Item) => href !== "/app/insights" || admin; const shown = everything.filter(visible); const tabs = [...fixed, shown.find((item) => slugOf(item) === quick) ?? shown.find((item) => slugOf(item) === "budgets")!];
  const close = () => { setOpen(false); setPicking(false); };
  const choose = (item: Item) => { setPicking(false); void chooseTab(slugOf(item)).catch((error) => showToast({ text: errorMessage(error) })); };
  const elsewhere = !tabs.some(([href]) => href === "/app" ? pathname === href : pathname.startsWith(href)); const waiting = shown.some((item) => !tabs.includes(item) && alerts[item[0]] > 0);
  return <>
    <aside className="sidebar">
      <div className="sidebar__top"><Link href="/app"><BrandLogo /></Link><div><PrivacyToggle /><ThemeToggle /></div></div>
      <nav aria-label="پنل مالی">{groups.map(([title, items]) => <div key={title} className="sidebar__group"><h2>{title}</h2>{items.filter(visible).map(link)}</div>)}</nav>
      <div className="sidebar__account">{account}</div>
    </aside>
    <nav className="tabbar" aria-label="ناوبری سریع">{tabs.slice(0, 2).map(link)}<button type="button" className="tabbar__add" aria-label="ثبت تراکنش" onClick={() => { const own = ownAdd()?.textContent; if (own) setAdding(own); else add(); }}><Icon name="plus" size={26} /></button>{link(tabs[2])}<button type="button" aria-expanded={open} aria-current={elsewhere ? "page" : undefined} onClick={() => setOpen(true)}><Icon name="menu" />بیشتر{waiting && <i className="count count--dot" title="نیاز به توجه" />}</button></nav>
    {open && <Dialog title={picking ? "کدام جلوی دستت باشد؟" : "بیشتر"} className="dialog--menu" onClose={close}>
      {picking ? <p className="hint">هر کدام را بزنی، کنار دکمهٔ + در نوار پایین می‌نشیند.</p> : account}
      {groups.map(([title, items]) => <nav key={title} className="menu-grid" aria-label={title}><h3>{title}</h3>{items.filter((item) => visible(item) && !(picking ? fixed : tabs).includes(item)).map((item) => picking ? <button type="button" key={item[0]} aria-pressed={item === tabs[2]} onClick={() => choose(item)}><Icon name={item[2]} />{item[1]}</button> : link(item))}</nav>)}
      <AppButton type="button" variant="soft" icon={picking ? "previous" : "layout"} onClick={() => setPicking(!picking)}>{picking ? "برگشت" : `عوض کردن «${tabs[2][1]}» در نوار پایین`}</AppButton></Dialog>}
    {adding && <Dialog title="چه چیزی ثبت کنم؟" onClose={() => setAdding("")}><div className="choices"><button type="button" onClick={() => { setAdding(""); ownAdd()?.click(); }}><Icon name={(shown.find(([href]) => href !== "/app" && pathname.startsWith(href)) ?? fixed[0])[2]} size={24} />{adding}</button><button type="button" onClick={() => { setAdding(""); add(); }}><Icon name="list" size={24} />ثبت تراکنش</button></div></Dialog>}
  </>;
}
