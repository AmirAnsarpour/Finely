"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { createClient } from "@/lib/supabase/client";

const navItems = [["/app", "نمای کلی"], ["/app/transactions", "تراکنش‌ها"], ["/app/accounts", "حساب‌ها"], ["/app/categories", "دسته‌بندی‌ها"], ["/app/budgets", "بودجه"], ["/app/reports", "گزارش‌ها"], ["/app/goals", "هدف‌ها"], ["/app/installments", "اقساط"], ["/app/investments", "سرمایه‌گذاری"]] as const;
function isCurrent(pathname: string, href: string) { return href === "/app" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`); }

export function AppSidebar() {
  const pathname = usePathname(); const router = useRouter(); const supabase = useMemo(() => createClient(), []);
  const [menuOpen, setMenuOpen] = useState(false); const [accountOpen, setAccountOpen] = useState(false); const [user, setUser] = useState({ name: "حساب کاربری", avatarUrl: "" });
  const closeMenu = () => { setMenuOpen(false); setAccountOpen(false); };
  const currentLabel = [...navItems, ["/app/profile", "پروفایل"] as const, ["/app/settings", "تنظیمات"] as const].find(([href]) => isCurrent(pathname, href))?.[1] ?? "پنل مالی";
  useEffect(() => { void (async () => { const { data: { user: authUser } } = await supabase.auth.getUser(); if (!authUser) return; const profile = await supabase.from("profiles").select("display_name").eq("id", authUser.id).maybeSingle(); const path = typeof authUser.user_metadata.avatar_path === "string" ? authUser.user_metadata.avatar_path : ""; const avatar = path ? await supabase.storage.from("finely-avatars").createSignedUrl(path, 3600) : null; setUser({ name: profile.data?.display_name || String(authUser.user_metadata.display_name || authUser.email?.split("@")[0] || "حساب کاربری"), avatarUrl: avatar?.data?.signedUrl ?? "" }); })(); }, [supabase]);
  useEffect(() => { const update = (event: Event) => { const detail = (event as CustomEvent<{ displayName?: string; avatarUrl?: string }>).detail; setUser((current) => ({ name: detail.displayName ?? current.name, avatarUrl: detail.avatarUrl ?? current.avatarUrl })); }; window.addEventListener("finely:profile-updated", update); return () => window.removeEventListener("finely:profile-updated", update); }, []);
  async function signOut() { await supabase.auth.signOut(); router.replace("/"); }
  function navigate() { closeMenu(); }
  return <aside className={`app-sidebar${menuOpen ? " is-menu-open" : ""}`}><div className="app-sidebar__mobile-bar"><Link href="/" className="wordmark"><BrandLogo /></Link><strong>{currentLabel}</strong><button type="button" className="app-sidebar__menu-button" aria-label={menuOpen ? "بستن منو" : "باز کردن منو"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><span /><span /><span /></button></div><Link href="/" className="wordmark app-sidebar__desktop-wordmark"><BrandLogo /></Link>{menuOpen && <button type="button" className="app-sidebar__backdrop" aria-label="بستن منو" onClick={closeMenu} />}<div className="app-sidebar__drawer"><nav aria-label="پنل مالی">{navItems.map(([href, label]) => <Link href={href} key={href} onClick={navigate} className={isCurrent(pathname, href) ? "is-current" : undefined} aria-current={isCurrent(pathname, href) ? "page" : undefined}>{label}</Link>)}</nav><div className="app-sidebar__account"><button type="button" className="app-sidebar__account-trigger" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}><span className="profile-avatar app-sidebar__avatar">{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.name.slice(0, 1)}</span><strong>{user.name}</strong><i aria-hidden>⌃</i></button>{accountOpen && <div className="app-sidebar__account-menu"><Link href="/app/profile" onClick={navigate}>پروفایل</Link><Link href="/app/settings" onClick={navigate}>تنظیمات</Link><button type="button" onClick={() => void signOut()}>خارج شدن</button></div>}</div></div></aside>;
}
