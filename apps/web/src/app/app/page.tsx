import Link from "next/link";
import { FinanceOverview } from "@/components/finance-overview";

export default function DashboardPage() {
  return <section className="panel-page">
    <header className="panel-header"><div><p className="eyebrow">YOUR FINANCIAL OVERVIEW</p><h1>نمای کلی</h1><p>مانده و تراکنش‌های اخیرت، بر پایهٔ داده‌های واقعی حسابت.</p></div><Link className="button" href="/app/transactions">ثبت تراکنش</Link></header>
    <FinanceOverview />
  </section>;
}
