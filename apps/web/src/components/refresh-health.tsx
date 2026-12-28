"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AppButton } from "@/components/ui-controls";

export function RefreshHealth() {
  const router = useRouter(); const [busy, begin] = useTransition();
  useEffect(() => { const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 30_000); return () => clearInterval(timer); }, [router]);
  return <AppButton variant="soft" icon="repeat" disabled={busy} onClick={() => begin(() => router.refresh())}>تازه کن</AppButton>;
}
