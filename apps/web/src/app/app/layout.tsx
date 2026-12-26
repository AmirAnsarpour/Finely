import { AppSidebar } from "@/components/app-sidebar";
import { SessionHeartbeat } from "@/components/session-heartbeat";
import { CurrencyProvider } from "@/components/currency-provider";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="shell"><AppSidebar /><SessionHeartbeat /><main className="content"><CurrencyProvider>{children}</CurrencyProvider></main></div>;
}
