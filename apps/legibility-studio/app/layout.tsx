import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { AppLayout } from "@/components/layout/AppLayout";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Agentic Legibility Stack — Legibility Studio",
  description:
    "Service designer authoring tool for defining how government services work for AI agents.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} min-h-screen bg-studio-body`}>
        <AppLayout>{children}</AppLayout>
        {process.env.NODE_ENV === "production" && (
          <Script
            src="https://scripts.withcabin.com/hello.js"
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  );
}
