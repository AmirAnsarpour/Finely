import { AppSidebar } from "@/components/app-sidebar";
import { SessionHeartbeat } from "@/components/session-heartbeat";
import { AppPageTransition } from "@/components/app-page-transition";
import { CurrencyProvider } from "@/components/currency-provider";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="app-shell">
    <AppSidebar />
    <main className="app-content"><SessionHeartbeat /><CurrencyProvider><AppPageTransition>{children}</AppPageTransition></CurrencyProvider></main>
  </div>;
}
