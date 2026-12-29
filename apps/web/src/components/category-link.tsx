"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { NO_FILTERS, type Filters } from "@/lib/finance";

/** Goes to the transactions behind a sum. Without a category there is nothing to filter by, so it stays plain text. */
export function CategoryLink({ filters, className, children }: { filters: Partial<Filters>; className?: string; children: ReactNode }) {
  if (!filters.category || filters.category === "rest") return <span className={className}>{children}</span>;
  return <Link className={className} href="/app/transactions" onClick={() => { try { sessionStorage.setItem("finely.filters", JSON.stringify({ ...NO_FILTERS, ...filters })); } catch { /* storage unavailable: the list opens without the filter */ } }}>{children}</Link>;
}
