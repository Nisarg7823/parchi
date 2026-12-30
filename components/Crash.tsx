"use client";
import { useEffect } from "react";

/** The only things a browser says about a crash: which of our files, and which line. Never the error's words. */
export function reportCrash(stack?: string, file?: string, line?: number) {
  const m = (stack || "").match(/\/(_next\/static\/[\w./@[\]-]+?)(?:\?[^:\s)]*)?:(\d+)(?::\d+)?\)?(?:\s|$)/);
  const body = { file: m?.[1] ?? (file ? new URL(file, location.href).pathname.replace(/^\//, "") : undefined), line: m ? Number(m[2]) : line };
  try { navigator.sendBeacon?.("/api/report", new Blob([JSON.stringify(body)], { type: "application/json" })) || fetch("/api/report", { method: "POST", body: JSON.stringify(body), keepalive: true }).catch(() => {}); } catch { /* nothing more to do */ }
}
let sent = 0;
export function CrashWatch() {
  useEffect(() => {
    const on = (e: ErrorEvent) => { if (sent++ < 3) reportCrash(e.error?.stack, e.filename, e.lineno); };
    addEventListener("error", on); return () => removeEventListener("error", on);
  }, []);
  return null;
}
