import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const vazirmatn = Vazirmatn({ subsets: ["arabic", "latin"], variable: "--font-vazirmatn" });

export const metadata: Metadata = { title: "Finely — پولت را واضح ببین", description: "حساب‌ها، هزینه‌ها، بودجه و هدف‌هایت در یک جای آرام و دقیق." };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html suppressHydrationWarning lang="fa" dir="rtl" className={vazirmatn.variable}><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head><body suppressHydrationWarning>{children}</body></html>;
}
