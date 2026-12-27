import type { Metadata, Viewport } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { OWN_REPO } from "../lib/source.ts";
import { BEFORE_DRAWING } from "../lib/time-of-day.ts";
import "./globals.css";

// Overpass is drawn after the lettering on US road signs, which is what the labels in the city are.
// Next.js downloads the fonts while building and serves them itself, so visitors never contact Google.
const overpass = Overpass({ subsets: ["latin"], variable: "--font-sign", display: "swap" });
const overpassMono = Overpass_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

export const metadata: Metadata = {
  title: { default: "RepoPolis", template: "%s | RepoPolis" },
  description: "Turn any codebase into a 3D city you can walk through, ask questions about and share.",
  // Other sites need the full address of our pictures. Vercel tells us what it is.
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  // The start page shows the city of this project itself.
  openGraph: { siteName: "RepoPolis", type: "website", images: [{ url: `/picture/${OWN_REPO}`, width: 1200, height: 630, alt: "A codebase drawn as a city at night" }] },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#d9eaea" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1a2a" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script adds an attribute that the server doesn't know about, which React would warn about.
    <html lang="en" className={`${overpass.variable} ${overpassMono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: BEFORE_DRAWING }} /></head>
      <body>{children}</body>
    </html>
  );
}
