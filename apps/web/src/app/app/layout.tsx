import { AppLock } from "@/components/app-lock";
import { AppSidebar } from "@/components/app-sidebar";
import { PageMoves } from "@/components/page-moves";
import { SessionHeartbeat } from "@/components/session-heartbeat";
import { BusyBanner } from "@/components/busy-banner";
import { OutboxBanner } from "@/components/outbox-banner";
import { QuickAdd } from "@/components/quick-add";
import { Toasts } from "@/components/toast";
import { CurrencyProvider } from "@/components/currency-provider";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="shell"><CurrencyProvider><PageMoves /><AppSidebar /><SessionHeartbeat /><main className="content"><BusyBanner /><OutboxBanner />{children}</main><QuickAdd /><Toasts /><AppLock /></CurrencyProvider></div>;
}
