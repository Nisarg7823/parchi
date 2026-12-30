"use client";
import { useEffect, useState } from "react";
import { isWorking } from "@/lib/busy";

/** Registers the service worker, says what still works with no internet, and offers a new version only at a quiet moment. */
export function Offline() {
  const [off, setOff] = useState(false), [fresh, setFresh] = useState<ServiceWorker | null>(null), [calm, setCalm] = useState(true);
  useEffect(() => {
    setOff(!navigator.onLine);
    const on = () => setOff(false), out = () => setOff(true);
    addEventListener("online", on); addEventListener("offline", out);
    const tick = setInterval(() => setCalm(!isWorking()), 1000);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD || "dev"}`).then((reg) => {
        const seen = () => { if (reg.waiting && navigator.serviceWorker.controller) setFresh(reg.waiting); };
        seen();
        reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", seen));
        setInterval(() => reg.update().catch(() => {}), 30 * 60_000);
      }).catch(() => {});
      // Reload only for an update the person asked for ("Refresh"). The very first install takes over quietly: reloading then would wipe what is being typed.
      const hadWorker = !!navigator.serviceWorker.controller; let reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadWorker && !reloading) { reloading = true; location.reload(); } });
    }
    return () => { removeEventListener("online", on); removeEventListener("offline", out); clearInterval(tick); };
  }, []);
  return (
    <>
      {off && <div className="banner noprint" role="status">No internet. Write by hand and print as usual. Recordings are kept and turned into words when you&apos;re back.</div>}
      {fresh && calm && <div className="banner noprint" role="status"><span>New version ready.</span> <button className="link" onClick={() => fresh.postMessage("skip")}>Refresh</button></div>}
    </>
  );
}
