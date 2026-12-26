import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const serif = Newsreader({ subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"], variable: "--font-serif", display: "swap" });
const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://iskofinder.vercel.app"),
  title: { default: "IskoFinder: scholarships matched to Filipino students", template: "%s · IskoFinder" },
  description: "IskoFinder reads scholarship announcements from government, school and foundation sources, checks what each requires, and tells you which ones you qualify for.",
  openGraph: { title: "IskoFinder", description: "Scholarships found, checked and matched to your profile.", type: "website", siteName: "IskoFinder", locale: "en_PH" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#f8f7f2", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Lenis adds its classes to <html> before hydration; that mismatch is expected.
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
