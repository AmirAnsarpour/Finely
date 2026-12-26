import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import "./color-picker.css";
import "./panel-loading.css";
import "./profile.css";
import "./page-transition.css";
import "./transactions.css";
import "./dashboard.css";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
});

export const metadata: Metadata = {
  title: "Finely — پولِ خودت را واضح ببین.",
  description: "مدیریت مالی شخصی، آرام و دقیق.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html suppressHydrationWarning lang="fa" dir="rtl"><body suppressHydrationWarning className={vazirmatn.variable}>{children}</body></html>;
}
