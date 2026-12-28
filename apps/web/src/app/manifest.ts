import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Finely", short_name: "Finely", description: "حساب‌ها، هزینه‌ها، بودجه و هدف‌هایت در یک جا.", lang: "fa", dir: "rtl",
    id: "/app", start_url: "/app", display: "standalone", background_color: "#f2f5fb", theme_color: "#1f6fe5",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    // Sharing a bank message to Finely fills the form. public/sw.js catches it on the phone.
    share_target: { action: "/app/share", method: "post", enctype: "multipart/form-data", params: { title: "title", text: "text" } },
    shortcuts: [{ name: "ثبت تراکنش", url: "/app?new=1", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] }],
  };
}
