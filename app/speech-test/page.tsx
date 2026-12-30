import { notFound } from "next/navigation";
import { SpeechTest } from "@/components/SpeechTest";
export const metadata = { title: "Parchi: speech test" };
/** Only with `npm run dev`. The live app answers "not found". */
export default function Page() { if (process.env.NODE_ENV === "production") notFound(); return <SpeechTest />; }
