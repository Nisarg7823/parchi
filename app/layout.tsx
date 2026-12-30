import "@fontsource-variable/anek-latin/index.css"; import "@fontsource-variable/anek-devanagari/index.css"; import "@fontsource-variable/anek-gujarati/index.css";
import "@fontsource-variable/anek-tamil/index.css"; import "@fontsource-variable/anek-telugu/index.css"; import "@fontsource-variable/anek-bangla/index.css"; import "@fontsource-variable/anek-kannada/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = { title: "Parchi: OPD scribe", description: "Record the visit. Check the slip. Print it." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
