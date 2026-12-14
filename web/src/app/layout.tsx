import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument", display: "swap" });

export const metadata: Metadata = {
  title: { default: "IskolarFinder: scholarships matched to Filipino students", template: "%s · IskolarFinder" },
  description: "IskolarFinder reads scholarship announcements from government, school and foundation sources, checks what each requires, and tells you which ones you qualify for.",
  openGraph: { title: "IskolarFinder", description: "Scholarships found, checked and matched to your profile.", type: "website" },
};

export const viewport: Viewport = { themeColor: "#0b1733", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Lenis adds its classes to <html> before hydration; that mismatch is expected.
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
