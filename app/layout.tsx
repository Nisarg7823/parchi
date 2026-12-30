import "@fontsource-variable/noto-sans/index.css"; import "@fontsource-variable/noto-sans-devanagari/index.css"; import "@fontsource-variable/noto-sans-gujarati/index.css";
import "@fontsource-variable/noto-sans-tamil/index.css"; import "@fontsource-variable/noto-sans-telugu/index.css"; import "@fontsource-variable/noto-sans-bengali/index.css"; import "@fontsource-variable/noto-sans-kannada/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { CrashWatch } from "@/components/Crash";
import { Offline } from "@/components/Offline";
export const metadata: Metadata = { title: "Parchi: OPD scribe", description: "Record the visit. Check the slip. Print it." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body><CrashWatch /><Offline />{children}</body></html>; }
