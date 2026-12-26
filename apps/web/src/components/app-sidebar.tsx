"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { Icon, type IconName } from "@/components/icons";
import { currentDeviceId } from "@/components/session-heartbeat";
import { createClient } from "@/lib/supabase/client";

type Item = readonly [string, string, IconName];
const groups: readonly (readonly [string, readonly Item[]])[] = [
  ["روزمره", [["/app", "نمای کلی", "home"], ["/app/transactions", "تراکنش‌ها", "list"], ["/app/accounts", "حساب‌ها", "wallet"], ["/app/categories", "دسته‌بندی‌ها", "tag"]]],
  ["برنامه‌ریزی", [["/app/budgets", "بودجه", "budget"], ["/app/reports", "گزارش‌ها", "chart"], ["/app/goals", "هدف‌ها", "target"], ["/app/installments", "اقساط", "calendar"], ["/app/investments", "سرمایه‌گذاری", "trend"]]],
];
const personal: readonly Item[] = [["/app/profile", "پروفایل", "user"], ["/app/settings", "تنظیمات", "settings"]];
const tabs: readonly Item[] = [groups[0][1][0], groups[0][1][1], groups[1][1][0], groups[1][1][1]];

export function AppSidebar() {
  const pathname = usePathname(); const [open, setOpen] = useState(false);
  const [user, setUser] = useState({ name: "حساب کاربری", avatarUrl: "" });
  useEffect(() => {
    void (async () => {
      const db = createClient(); const { data: { user: authUser } } = await db.auth.getUser(); if (!authUser) return;
      const profile = await db.from("profiles").select("display_name").eq("id", authUser.id).maybeSingle();
      const path = authUser.user_metadata.avatar_path;
      const avatar = typeof path === "string" && path ? await db.storage.from("finely-avatars").createSignedUrl(path, 3600) : null;
      setUser({ name: profile.data?.display_name || String(authUser.user_metadata.display_name || authUser.email?.split("@")[0] || "حساب کاربری"), avatarUrl: avatar?.data?.signedUrl ?? "" });
    })().catch((error) => console.error("[finely]", error));
    const update = (event: Event) => { const detail = (event as CustomEvent<{ displayName?: string; avatarUrl?: string }>).detail; setUser((current) => ({ name: detail.displayName ?? current.name, avatarUrl: detail.avatarUrl ?? current.avatarUrl })); };
    window.addEventListener("finely:profile-updated", update);
    return () => window.removeEventListener("finely:profile-updated", update);
  }, []);

  async function signOut() {
    const db = createClient();
    await db.from("user_sessions").delete().eq("device_id", currentDeviceId());
    await db.auth.signOut({ scope: "local" });
    window.location.replace("/"); // full load, so no cached data outlives the session
  }
  const link = ([href, label, icon]: Item) => {
    const current = href === "/app" ? pathname === href : pathname.startsWith(href);
    return <Link key={href} href={href} aria-current={current ? "page" : undefined} onClick={() => setOpen(false)}><Icon name={icon} />{label}</Link>;
  };
  return <>
    <aside className={`sidebar${open ? " is-open" : ""}`}>
      <div className="sidebar__top"><Link href="/app" onClick={() => setOpen(false)}><BrandLogo /></Link><button type="button" className="icon-button sidebar__close" aria-label="بستن منو" onClick={() => setOpen(false)}><Icon name="close" /></button></div>
      <nav aria-label="پنل مالی">{groups.map(([title, items]) => <div key={title} className="sidebar__group"><h2>{title}</h2>{items.map(link)}</div>)}</nav>
      <div className="sidebar__account">{personal.map(link)}
        <div className="sidebar__user"><span className="avatar">{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.name.slice(0, 1)}</span><strong>{user.name}</strong><button type="button" className="icon-button" aria-label="خروج از حساب" title="خروج از حساب" onClick={() => void signOut()}><Icon name="logout" size={18} /></button></div>
      </div>
    </aside>
    {open && <button type="button" className="sidebar__backdrop" aria-label="بستن منو" onClick={() => setOpen(false)} />}
    <nav className="tabbar" aria-label="ناوبری سریع">{tabs.map(link)}<button type="button" aria-expanded={open} onClick={() => setOpen(true)}><Icon name="menu" />بیشتر</button></nav>
  </>;
}
