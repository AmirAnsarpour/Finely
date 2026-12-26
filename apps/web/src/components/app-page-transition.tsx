"use client";

import { usePathname } from "next/navigation";

export function AppPageTransition({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  return <div className="app-page-transition" key={pathname}>{children}</div>;
}
