import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Vazirmatn } from "next/font/google";
import { themeScript } from "@/lib/theme";
import { AppLook } from "@/components/app-look";
import "./tailwind.css";
import "./globals.css";
import "./paper.css";

const vazirmatn = Vazirmatn({ subsets: ["arabic", "latin"], variable: "--font-vazirmatn" });

export const metadata: Metadata = { title: "Finely — امروز چقدر می‌توانی خرج کنی؟", description: "قسط و بدهی کنار می‌رود و پولت تا روز حقوق تقسیم می‌شود. هر روز یک عدد." };

// The page goes under the notch and the home bar, and leaves room for them itself.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f2f5fb" }, { media: "(prefers-color-scheme: dark)", color: "#0d1016" }] };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html suppressHydrationWarning data-scroll-behavior="smooth" lang="fa" dir="rtl" className={vazirmatn.variable}><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head><body suppressHydrationWarning>{children}<Suspense><AppLook /></Suspense></body></html>;
}
