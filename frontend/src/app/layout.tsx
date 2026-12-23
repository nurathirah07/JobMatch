import type { Metadata } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import { WakingNotice } from "@/components/WakingNotice";
import { AuthProvider } from "@/lib/auth";

import "./globals.css";

const overpass = Overpass({
  variable: "--font-overpass",
  subsets: ["latin"],
});

// Only diff blocks (missing skills, suggested rewrites) use the mono face, so it is not preloaded.
const overpassMono = Overpass_Mono({
  variable: "--font-overpass-mono",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "JobMatch",
  description: "Score your resume against a job description and track every application.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${overpass.variable} ${overpassMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <AuthProvider>{children}</AuthProvider>
        <WakingNotice />
      </body>
    </html>
  );
}
