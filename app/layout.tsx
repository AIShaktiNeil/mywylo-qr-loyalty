import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MyWylo | Digital Loyalty",
  description: "Scan. Collect stamps. Unlock rewards.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "MyWylo" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
