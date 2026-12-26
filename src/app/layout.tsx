import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { ServiceWorker } from "@/components/ServiceWorker";
import { LAUNCH_SCREENS } from "@/lib/launch-screens";
import "./globals.css";

const display = localFont({
  src: [
    { path: "../fonts/libre-caslon-condensed-latin-wght-normal.woff2", weight: "400 700", style: "normal" },
  ],
  variable: "--font-display",
  display: "swap",
});
const body = localFont({ src: "../fonts/hanken-grotesk-latin-wght-normal.woff2", weight: "100 900", variable: "--font-text", display: "swap" });

export const metadata: Metadata = {
  title: { default: "PRODEAL", template: "%s | PRODEAL" },
  description: "Premium gear. Insider prices.",
  applicationName: "PRODEAL",
  authors: [{ name: "HaveAnApp", url: "https://haveanapp.com" }],
  robots: { index: false, follow: false, nocache: true },
  appleWebApp: { capable: true, title: "PRODEAL", statusBarStyle: "default", startupImage: LAUNCH_SCREENS },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }], apple: "/apple-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f5f1e8" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is rendered per request: the content security policy's nonce depends on it.
  await connection();
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
