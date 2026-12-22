import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toasts } from "@/components/theme";
import { SITE } from "@/lib/client";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "NEX3 AI Command Center",
  description: "Assign tasks and see every employee's progress at a glance.",
  robots: { index: false, follow: false },
};

// GitHub Pages can't send security headers, so these limits travel in the page. Development needs looser ones for live reloading.
const from = (u: string) => (u ? new URL(u).origin : ""), google = SITE.standIn || "https://accounts.google.com";
const policy = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' ${google}/gsi/client`, `style-src 'self' 'unsafe-inline' ${google}/gsi/style`, "img-src 'self' data: blob:", "font-src 'self' data:",
  // Apps Script answers from script.googleusercontent.com.
  `connect-src 'self' ${from(SITE.api)} ${SITE.standIn ? "http://127.0.0.1:*" : SITE.api.startsWith("https://script.google.com/") ? "https://script.googleusercontent.com" : ""} ${google}/gsi/`, `frame-src ${google}/gsi/`, "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");
// The page also hides itself when another site puts it in a frame.
const themeScript = `if(top!==self)document.documentElement.style.display="none";try{document.documentElement.dataset.theme=localStorage.getItem("nex3-theme")==="dark"?"dark":"light"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={inter.variable} suppressHydrationWarning>
      <head>{process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={policy} />}<meta name="referrer" content="strict-origin-when-cross-origin" /><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}<Toasts /></body>
    </html>
  );
}
