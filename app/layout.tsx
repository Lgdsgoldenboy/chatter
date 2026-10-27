import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Geist, Lora } from "next/font/google";
import ThemeProvider from "@/components/theme-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
  title: {
    default: "Chatter — Room for words. Space for thought.",
    template: "%s | Chatter",
  },
  description:
    "Discover thoughtful stories, connect with readers and writers, and share your perspective on Chatter.",
  applicationName: "Chatter",
  openGraph: {
    type: "website",
    siteName: "Chatter",
    title: "Chatter — Room for words. Space for thought.",
    description:
      "Discover thoughtful stories, connect with readers and writers, and share your perspective.",
    images: [
      {
        url: "/api/og",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Chatter — Room for words. Space for thought.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Chatter — Room for words. Space for thought.",
    description: "Discover thoughtful stories from the Chatter community.",
    images: ["/api/og"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${lora.variable} min-h-full antialiased`}
    >
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
