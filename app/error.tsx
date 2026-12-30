"use client";
import { useEffect } from "react";
import { reportCrash } from "@/components/Crash";

export default function Oops({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { reportCrash(error.stack); }, [error]);
  return <main className="signin"><h1 className="mark">Parchi</h1><div className="card"><h2>Something went wrong</h2><p>Your work is kept on this device. Press the button to reload the screen. If it happens again, you can still write the slip by hand and print it.</p><button className="go" onClick={reset}>Reload the screen</button></div></main>;
}
